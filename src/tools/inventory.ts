import { runBeamCli } from "../lib/beam-cli.js";
import type { ToolModule } from "./types.js";

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] };
}

export const listRules: ToolModule = {
  name: "beam_list_rules",
  config: {
    title: "List Beam's detection rules",
    description:
      "List every active Beam detection rule, grouped by category: built-in rules, any custom rules loaded from " +
      "~/.beam/rules.json, and cross-event sequence rules. Use this to know what patterns Beam actually looks " +
      "for before relying on a scan result. Read-only, runs entirely locally.",
  },
  handler: async () => text((await runBeamCli(["rule", "list"])).stdout),
};

export const listSupportedAgents: ToolModule = {
  name: "beam_list_supported_agents",
  config: {
    title: "List agents Beam can hook into",
    description:
      "List the coding agents Beam knows how to capture activity from (e.g. claude-code, codex, cursor), whether " +
      "each one's hook config is installable, and whether its hook payload shape has been verified against that " +
      "agent's own docs. Read-only, runs entirely locally.",
  },
  handler: async () => text((await runBeamCli(["agent", "list"])).stdout),
};
