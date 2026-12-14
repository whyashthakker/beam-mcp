import { McpServer } from "@modelcontextprotocol/server";
import { DashboardError } from "./dashboard.js";
import { REMOTE_TOOLS, annotationsFor, toText } from "./tools.js";

/** One MCP server per request, bound to that request's bearer token. */
export function createRemoteServer(token: string, scopes: string[] = []): McpServer {
  const canWrite = scopes.includes("mcp:write");
  const server = new McpServer(
    { name: "agentbeam", version: "0.3.0" },
    {
      instructions:
        "AgentBeam governs AI coding agents in the person's workspace. Start with agentbeam_briefing for 'what needs attention'. " +
        "Whenever you mention a risk finding, session, approval or policy, include its url so they can open it in the AgentBeam dashboard. " +
        "Audit logs are not available through you: if asked, use agentbeam_audit_log and give them the link. " +
        "For anything without a tool (members, devices, usage, billing...), use agentbeam_dashboard_link. " +
        "Never make a change without showing the preview first and getting a clear yes.",
    },
  );
  for (const tool of REMOTE_TOOLS) {
    if (tool.access === "write" && !canWrite) continue; // read-only connections never even see write tools
    server.registerTool(
      tool.name,
      { title: tool.title, description: tool.description, inputSchema: tool.inputSchema, annotations: { title: tool.title, ...annotationsFor(tool.access) } },
      async (input: unknown) => {
        try {
          return { content: [{ type: "text" as const, text: toText(await tool.run(token, input)) }] };
        } catch (error) {
          const message = error instanceof DashboardError ? error.message : "Something went wrong reading from AgentBeam.";
          if (!(error instanceof DashboardError)) console.error(`[${tool.name}]`, error instanceof Error ? error.message : error);
          return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
      },
    );
  }
  return server;
}
