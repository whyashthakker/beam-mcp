import { collectorGet, CollectorUnreachableError } from "../lib/collector.js";
import type { ToolModule } from "./types.js";

export const collectorStatus: ToolModule = {
  name: "agentbeam_collector_status",
  config: {
    title: "Check the local AgentBeam collector's status",
    description:
      "Check whether AgentBeam's local collector is running (it only ever binds to 127.0.0.1) and return its health " +
      "summary: mode, event count, retention limit. Does not start, stop, or configure anything. Uses the same " +
      "local credentials as the `beam` CLI itself — this tool never generates, stores, or exposes them.",
  },
  handler: async () => {
    try {
      const health = await collectorGet("/health");
      return { content: [{ type: "text" as const, text: JSON.stringify(health, null, 2) }] };
    } catch (error) {
      if (error instanceof CollectorUnreachableError) {
        return { content: [{ type: "text" as const, text: error.message }] };
      }
      throw error;
    }
  },
};
