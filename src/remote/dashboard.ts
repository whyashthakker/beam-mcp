import { DASHBOARD_URL, REQUEST_TIMEOUT_MS } from "./config.js";

/** A dashboard answer that should reach the model as a normal tool error, not crash the request. */
export class DashboardError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined>;

async function request(token: string, method: "GET" | "POST", path: string, query: Query, body?: unknown) {
  const url = new URL(`${DASHBOARD_URL}/api/mcp/v1/${path}`);
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "User-Agent": "agentbeam-mcp/0.3.0",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = (error as Error)?.name === "AbortError";
    throw new DashboardError(timedOut ? "The AgentBeam dashboard timed out." : "Could not reach the AgentBeam dashboard.", 502);
  } finally {
    clearTimeout(timer);
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!response.ok) {
    if (response.status === 401) throw new DashboardError("Your AgentBeam sign-in expired. Reconnect the app.", 401);
    // The dashboard writes user-facing sentences ("Only Owners and Admins can...", "switched off for this
    // workspace"). Pass them through so Claude can tell the person exactly why.
    const sentence = data.message ?? data.error;
    if ([403, 404, 413, 422].includes(response.status))
      throw new DashboardError(sentence && sentence.includes(" ") ? sentence : response.status === 404 ? "Not found." : "Your workspace role can't do this.", response.status);
    if (response.status === 400 && sentence) throw new DashboardError(sentence, 400);
    if (response.status === 429) throw new DashboardError("Too many requests. Try again in a minute.", 429);
    throw new DashboardError(`The AgentBeam dashboard returned ${response.status}.`, 502);
  }
  return data;
}

/**
 * Calls the dashboard's /api/mcp/v1 API as the signed-in user by forwarding their own OAuth token.
 * The dashboard re-checks the token, the user's role, the token's read/write scope and the workspace's
 * AI-changes switch on every call, so this server can never see or do more than that user could.
 */
export const dashboardGet = (token: string, path: string, query: Query = {}) => request(token, "GET", path, query);
export const dashboardPost = (token: string, path: string, body: Record<string, unknown>) => request(token, "POST", path, {}, body);
