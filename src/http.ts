#!/usr/bin/env node
/**
 * Remote AgentBeam MCP server (streamable HTTP + OAuth), for Claude on the web, ChatGPT and other hosted clients.
 *
 * Auth: the AgentBeam dashboard is the OAuth authorization server. This server only advertises it (RFC 9728),
 * answers unauthenticated calls with 401 + WWW-Authenticate so clients start the flow, and forwards each
 * request's bearer token to the dashboard, which is the one place that validates it and applies the
 * user's role. Tokens are never logged or stored.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { DASHBOARD_URL, MCP_RESOURCE_URL, MCP_SERVER_URL, SCOPES } from "./remote/config.js";
import { dashboardGet, DashboardError } from "./remote/dashboard.js";
import { createRemoteServer } from "./remote/server.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 1_000_000;
const METADATA_URL = `${MCP_SERVER_URL}/.well-known/oauth-protected-resource`;
const allowedHosts = (process.env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Accept",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...headers });
  res.end(JSON.stringify(body));
}

const unauthorized = (res: ServerResponse, description: string) =>
  send(res, 401, { error: "invalid_token", error_description: description }, {
    "WWW-Authenticate": `Bearer realm="agentbeam", resource_metadata="${METADATA_URL}"`,
  });

const handler = createMcpHandler((ctx) => createRemoteServer(ctx.authInfo?.token ?? "", ctx.authInfo?.scopes ?? []));

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Body too large"), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function handleMcp(req: IncomingMessage, res: ServerResponse) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return unauthorized(res, "Missing bearer token.");

  // The dashboard is authoritative: 200 means the token is live and its user still belongs to a workspace.
  let scopes: string[] = [];
  try {
    const me = (await dashboardGet(token, "me")) as { scope?: string };
    scopes = (me.scope ?? "").split(/\s+/).filter(Boolean);
  } catch (error) {
    if (error instanceof DashboardError && error.status === 401) return unauthorized(res, "Invalid or expired token.");
    return send(res, 502, { error: "server_error", error_description: "Could not verify your sign-in." });
  }

  const body = req.method === "POST" ? await readBody(req) : undefined;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  const request = new Request(new URL(req.url ?? "/mcp", MCP_SERVER_URL), {
    method: req.method,
    headers,
    ...(body ? { body: new Uint8Array(body) } : {}),
  });

  const response = await handler.fetch(request, {
    authInfo: { token, clientId: "agentbeam-mcp", scopes, expiresAt: Math.floor(Date.now() / 1000) + 300 },
  });
  const out: Record<string, string> = { ...CORS };
  response.headers.forEach((value, key) => (out[key] = value));
  res.writeHead(response.status, out);
  if (!response.body) return res.end();
  Readable.fromWeb(response.body as never).pipe(res);
}

const server = createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  const host = (req.headers.host ?? "").split(":")[0]!.toLowerCase();
  // Health first and outside the host guard: platform health checks (Railway sends Host: healthcheck.railway.app)
  // never use the public domain, and this endpoint reveals nothing.
  if (path === "/health") return send(res, 200, { ok: true, service: "agentbeam-mcp", version: "0.3.0" });
  // DNS-rebinding guard, same idea as the SDK's host validation.
  if (allowedHosts.length && !allowedHosts.includes(host)) return send(res, 403, { error: "forbidden_host" });
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    return res.end();
  }
  if (req.method === "GET" && (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp"))
    return send(res, 200, {
      resource: MCP_RESOURCE_URL,
      authorization_servers: [DASHBOARD_URL],
      scopes_supported: SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: "AgentBeam",
    }, { "Cache-Control": "public, max-age=300" });
  if (path === "/mcp" || path === "/") {
    handleMcp(req, res).catch((error: { status?: number; message?: string }) => {
      console.error("MCP request failed:", error?.message ?? error);
      if (!res.headersSent) send(res, error?.status === 413 ? 413 : 500, { error: "server_error" });
      else res.end();
    });
    return;
  }
  send(res, 404, { error: "not_found" });
});

server.listen(PORT, HOST, () => {
  console.error(`agentbeam-mcp (remote) listening on ${HOST}:${PORT}`);
  console.error(`  MCP endpoint:     ${MCP_RESOURCE_URL}`);
  console.error(`  OAuth issuer:     ${DASHBOARD_URL}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
