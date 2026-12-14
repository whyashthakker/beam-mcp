#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdout is the MCP wire protocol on this transport -- all logging must go to stderr.
  console.error("AgentBeam MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error starting agentbeam-mcp:", error);
  process.exit(1);
});
