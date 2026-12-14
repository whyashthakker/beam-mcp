const trim = (value: string) => value.replace(/\/+$/, "");

/** Where the OAuth authorization server and the data API live (the AgentBeam dashboard). */
export const DASHBOARD_URL = trim(process.env.BEAM_DASHBOARD_URL || "http://localhost:3001");
/** Public URL of this server, used in the OAuth discovery documents. */
export const MCP_SERVER_URL = trim(process.env.MCP_SERVER_URL || `http://localhost:${process.env.PORT || 3000}`);
export const MCP_RESOURCE_URL = `${MCP_SERVER_URL}/mcp`;
export const SCOPES = ["mcp:read", "mcp:write"];
export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RESPONSE_CHARS = 60_000;
