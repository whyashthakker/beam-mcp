import type { z } from "zod";

// Minimal shape shared by every tool module in src/tools/*, so src/server.ts can register
// them in a loop instead of repeating `server.registerTool(...)` per tool.
export interface ToolModule {
  name: string;
  config: {
    title: string;
    description: string;
    inputSchema?: z.ZodType;
  };
  handler: (input: any) => Promise<{ content: { type: "text"; text: string }[] }>;
}
