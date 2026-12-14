import { McpServer } from "@modelcontextprotocol/server";
import { scanContent, scanPath } from "./tools/scan.js";
import { listRules, listSupportedAgents } from "./tools/inventory.js";
import { collectorStatus } from "./tools/collector.js";
import type { ToolModule } from "./tools/types.js";

const TOOLS: ToolModule[] = [scanContent, scanPath, listRules, listSupportedAgents, collectorStatus];

export function createServer(): McpServer {
  const server = new McpServer({ name: "agentbeam-mcp", version: "0.1.0" });

  for (const tool of TOOLS) {
    server.registerTool(tool.name, tool.config, async (input) => {
      try {
        return await tool.handler(input);
      } catch (error) {
        // Every tool here is read-only/offline, so a failure is always safe to report back
        // as a normal tool error rather than crashing the server.
        return {
          isError: true,
          content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
        };
      }
    });
  }

  return server;
}
