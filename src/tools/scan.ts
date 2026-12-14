import { z } from "zod";
import { runBeamCli } from "../lib/beam-cli.js";
import { withTempFile } from "../lib/temp-file.js";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { ToolModule } from "./types.js";

const kindSchema = z
  .enum(["skill", "mcp"])
  .default("skill")
  .describe("What the content is: an agent skill/instruction file, or an MCP server config (checks version pinning too)");

async function scanArgs(filePath: string, kind: "skill" | "mcp"): Promise<string[]> {
  const args = ["scan", filePath];
  if (kind === "mcp") args.push("--mcp");
  return args;
}

function toResult(stdout: string) {
  // `beam scan` prints pretty JSON on success; pass it through unparsed so a shape change
  // in beam-cli doesn't need a matching change here, but validate it *is* JSON first.
  JSON.parse(stdout);
  return { content: [{ type: "text" as const, text: stdout }] };
}

export const scanContent: ToolModule = {
  name: "agentbeam_scan_content",
  config: {
    title: "Scan text for risky agent instructions",
    description:
      "Run AgentBeam's offline heuristic risk scanner over inline text — an agent skill/instruction file or an MCP " +
      "server config (JSON). Runs entirely locally: nothing is sent over the network, and the collector does not " +
      "need to be running. Returns a list of findings (severity, title, explanation, matched evidence).",
    inputSchema: z.object({
      content: z.string().max(2_000_000).describe("The raw text to scan"),
      kind: kindSchema,
    }),
  },
  handler: async ({ content, kind }: { content: string; kind: "skill" | "mcp" }) => {
    return withTempFile(content, kind === "mcp" ? ".json" : ".md", async (path) => {
      const { stdout } = await runBeamCli(await scanArgs(path, kind));
      return toResult(stdout);
    });
  },
};

export const scanPath: ToolModule = {
  name: "agentbeam_scan_path",
  config: {
    title: "Scan a local file for risky agent instructions",
    description:
      "Run AgentBeam's offline heuristic risk scanner over a file already on disk — an agent skill/instruction file " +
      "or an MCP server config. Read-only: the file is never modified. Runs entirely locally.",
    inputSchema: z.object({
      path: z.string().describe("Absolute or relative path to the file to scan"),
      kind: kindSchema,
    }),
  },
  handler: async ({ path, kind }: { path: string; kind: "skill" | "mcp" }) => {
    const resolved = resolve(path);
    const info = await stat(resolved).catch(() => null);
    if (!info || !info.isFile()) throw new Error(`No such file: ${resolved}`);
    const { stdout } = await runBeamCli(await scanArgs(resolved, kind));
    return toResult(stdout);
  },
};
