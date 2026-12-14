import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Talks to AgentBeam's local collector — the same loopback-only HTTP process `beam start` runs.
 * There is no remote/cloud call here and there is no separate auth layer for *this* MCP
 * server: it reuses the collector's own pairing token exactly the way the `beam` CLI does,
 * and refuses to talk to anything but 127.0.0.1/localhost. See README's Security section.
 */

function getBeamHome(): string {
  return process.env.BEAM_HOME ? join(process.env.BEAM_HOME) : join(homedir(), ".beam");
}

function getCollectorUrl(): URL {
  const url = new URL(process.env.BEAM_COLLECTOR_URL || "http://127.0.0.1:4319");
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("BEAM_COLLECTOR_URL must point at an HTTP loopback address.");
  }
  return url;
}

async function readToken(): Promise<string> {
  if (process.env.BEAM_TOKEN) return process.env.BEAM_TOKEN;
  const tokenPath = join(getBeamHome(), "data", "token");
  try {
    return (await readFile(tokenPath, "utf8")).trim();
  } catch {
    throw new Error(`No pairing token at ${tokenPath}. Start the collector first: beam start.`);
  }
}

export class CollectorUnreachableError extends Error {
  constructor(cause: unknown) {
    super("AgentBeam collector is not reachable at " + getCollectorUrl().origin + ". Start it with: beam start.");
    this.cause = cause;
  }
}

export async function collectorGet(path: string): Promise<unknown> {
  const url = getCollectorUrl();
  const token = await readToken();
  let response: Response;
  try {
    response = await fetch(`${url.origin}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    throw new CollectorUnreachableError(error);
  }
  if (!response.ok) throw new Error(`Collector rejected request (${response.status}): ${await response.text()}`);
  return response.json();
}
