# agentbeam-mcp

An [MCP](https://modelcontextprotocol.io) server that exposes AgentBeam's local, offline risk-scanning to any MCP-compatible host (Claude Desktop, Claude Code, and others), powered by the open-source [Beam CLI](https://github.com/whyashthakker/beam-cli).

AgentBeam observes AI agent activity and heuristically flags risky patterns (secrets, destructive commands, exfiltration, unpinned MCP dependencies, etc.) — it never executes, blocks, or approves anything. This server is a thin, read-only wrapper around the [`beam` CLI](https://github.com/whyashthakker/beam-cli): it doesn't reimplement the CLI's detection logic, and it doesn't add any capability the CLI doesn't already have.

## Prerequisites

- [Beam CLI](https://github.com/whyashthakker/beam-cli) installed and on `PATH` (`npm install -g beam`).
- Node.js >= 20.17.

## Install & run

```bash
npm install
npm run build
```

Point your MCP host at the built binary over **stdio** (the only transport this server supports today):

```json
{
  "mcpServers": {
    "agentbeam": {
      "command": "node",
      "args": ["/absolute/path/to/agentbeam-mcp/dist/index.js"]
    }
  }
}
```

Or, once published: `npx agentbeam-mcp`.

## Status

We're still building out the MCP layer for AgentBeam. This first slice is intentionally narrow — local, read-only tools. A hosted version will be available at **mcp.agentbeam.com**.

## Tools

All tools are read-only. None of them start, stop, configure, or send data anywhere beyond your own machine (and your own already-running AgentBeam collector, for the one tool that talks to it).

**Read tools** (any connection)

| Tool | What it does |
|---|---|
| `agentbeam_whoami` | Signed-in user, workspace, role and permissions. |
| `agentbeam_briefing` | "What needs attention": open and new risks by severity, top rules, agents and people, most flagged sessions, pending approvals, policy mode. Window 24h, 7d or 30d. |
| `agentbeam_false_detections` | Rules reviewers keep dismissing, with dismiss rate and example findings: the likeliest false positives. |
| `agentbeam_dashboard_link` | A clickable link to any dashboard page, for things without a tool (members, devices, usage, billing...). |
| `agentbeam_audit_log` | **Link only.** Audit logs are not readable through assistants; this returns the dashboard link. |
| `agentbeam_get_policy` | Effective policy for you, a member, or the workspace default. |
| `agentbeam_get_policy_history` | Recent workspace policy versions and who published them. |
| `agentbeam_list_risks` / `agentbeam_get_risk` | Risk findings, and one finding explained in plain English. |
| `agentbeam_list_sessions` / `agentbeam_get_session` | Agent sessions, and the facts needed to summarize one. |
| `agentbeam_list_approvals` | Pending or resolved agent permission requests. |

**Write tools** (only on a Read-and-write connection)

| Tool | What it does |
|---|---|
| `agentbeam_set_policy_mode` | observe / advisory / enforce. |
| `agentbeam_set_tool_blocked`, `agentbeam_set_agent_disabled` | Block a tool or disable an agent, workspace-wide or for one person. |
| `agentbeam_set_policy_rule` | Add, replace or remove a custom rule. |
| `agentbeam_rollback_policy` | Republish an earlier policy version as a new one. |
| `agentbeam_mark_risk` | Accept a risk, mark it a false positive (optionally dismissing repeats), block it with a policy, suspend the agent, or mark it reviewed or reopen it. |
| `agentbeam_resolve_approval` | Approve (10-60 min) or deny an agent request. |

Every write is a preview first: the tool changes nothing until it is called again with `confirm: true`. A write
goes through only if **all** of these hold, each checked by the dashboard on every call:

1. the connection was approved with **Read and write** (token scope `mcp:write`);
2. the person is a workspace **Owner or Admin**, and still has the underlying permission;
3. an Owner has switched on **AI assistant changes** in Dashboard → Workspace (off by default, and the emergency off switch);
4. it is within the write rate limit.

Applied changes are recorded in the audit log as made through an AI assistant, naming the app.
Read results include a `url` for each item so the person can click through to it in the dashboard.
The local scanning tools above are stdio-only and are not exposed remotely.

## Security

Security is a core design constraint of this server, not an afterthought — it runs locally, exposes read-only tools only, and takes a conservative approach to anything touching your machine or the AgentBeam collector. See [SECURITY.md](./SECURITY.md) to report a concern.

## Development

```bash
npm run dev        # run src/index.ts directly with tsx
npm run typecheck
```

## License

AGPL-3.0-only — see [LICENSE](./LICENSE). Same license as [beam-cli](https://github.com/whyashthakker/beam-cli), for the same reason: this stays free and open, including for anyone who modifies it and offers it as a hosted service.

## Related

- [beam-cli](https://github.com/whyashthakker/beam-cli) — the CLI and SDK this server wraps. Open source.
