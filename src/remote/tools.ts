import { z } from "zod";
import { DASHBOARD_URL, MAX_RESPONSE_CHARS } from "./config.js";
import { dashboardGet, dashboardPost } from "./dashboard.js";

export type RemoteTool = {
  name: string;
  title: string;
  description: string;
  /** Token access this tool needs. 'write' tools are hidden from read-only connections. */
  access: "read" | "write";
  inputSchema: z.ZodType;
  run: (token: string, input: any) => Promise<unknown>;
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
// Changes shared workspace state, so hosts should ask the person before running these.
const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
export const annotationsFor = (access: "read" | "write") => (access === "write" ? WRITES : READ_ONLY);

const severity = z.enum(["critical", "high", "medium"]);

const confirm = z
  .boolean()
  .optional()
  .describe("Leave this out first to get a preview and change nothing. Set true only after the user has seen the preview and agreed.");
const member = z.string().max(200).optional().describe("Apply to one person (email or id) instead of the whole workspace");
const WRITE_NOTE =
  " This changes the workspace. ALWAYS call it first WITHOUT confirm to get a preview, show the user what will change, " +
  "and only call again with confirm: true after they clearly agree. Needs a read-and-write connection, an Owner/Admin role, " +
  "and AI changes switched on for the workspace.";

const LINK_NOTE = " Results include a url for each item: give it to the person so they can open it in the dashboard.";

/** Dashboard pages that exist (app/dashboard/*), for agentbeam_dashboard_link. */
const DASHBOARD_PAGES = [
  "activity", "agents", "approvals", "audit", "billing", "browsers", "device-alerts", "integrations", "library",
  "mcp", "mdm", "members", "monitoring", "people-usage", "policies", "risks", "sessions", "skills", "usage", "workspace",
] as const;

export const REMOTE_TOOLS: RemoteTool[] = [
  {
    name: "agentbeam_whoami",
    title: "Who am I in AgentBeam",
    description:
      "Show the signed-in AgentBeam user, their workspace, their role, and the permissions that role has. " +
      "Call this first when unsure what the user is allowed to see or change.",
    access: "read",
    inputSchema: z.object({}),
    run: (token) => dashboardGet(token, "me"),
  },
  {
    name: "agentbeam_get_policy",
    title: "Check a policy",
    description:
      "Read the policy that governs AI agents: mode (observe/advisory/enforce), blocked tools, disabled agents, " +
      "blocked command patterns and structured rules. By default returns the signed-in user's own effective policy " +
      "(workspace policy merged with any personal override). scope='org' returns the workspace default. " +
      "'member' (an email or id) returns one person's effective policy. Org and member views need a policy-manager role.",
    access: "read",
    inputSchema: z.object({
      scope: z.enum(["me", "org"]).optional().describe("'me' (default) or 'org' for the workspace default"),
      member: z.string().max(200).optional().describe("Email or user id of a workspace member"),
    }),
    run: (token, input) => dashboardGet(token, "policy", { scope: input.scope, member: input.member }),
  },
  {
    name: "agentbeam_list_risks",
    title: "List risk findings",
    description:
      "List risk findings AgentBeam flagged from AI agent activity, newest first: severity, agent, who and which device, " +
      "the rule that fired, and whether it has been reviewed. Use agentbeam_get_risk for the full explanation. " +
      "Needs a role that can read activity.",
    access: "read",
    inputSchema: z.object({
      status: z.enum(["open", "reviewed"]).optional().describe("Default 'open'"),
      severity: severity.optional(),
      agent: z.string().max(64).optional().describe("Agent id, e.g. claude-code"),
      days: z.number().int().min(1).max(90).optional().describe("Look back this many days. Default 30"),
      limit: z.number().int().min(1).max(100).optional().describe("Default 25"),
    }),
    run: (token, input) => dashboardGet(token, "risks", input),
  },
  {
    name: "agentbeam_get_risk",
    title: "Explain a risk finding",
    description:
      "Get one risk finding in full: what the agent did in plain English, why it matters, why it got this severity, " +
      "what policy decided, what to do next, a safer alternative, and any past review decisions. " +
      "Use this to help a person understand a finding and decide how to mark it. Does not change anything.",
    access: "read",
    inputSchema: z.object({ id: z.string().min(1).max(60).describe("Risk id from agentbeam_list_risks") }),
    run: (token, input) => dashboardGet(token, `risks/${encodeURIComponent(input.id)}`),
  },
  {
    name: "agentbeam_list_sessions",
    title: "List agent sessions",
    description:
      "List recent AI agent sessions (last 30 days) with title, agent, person, project, how many actions, how many " +
      "were flagged, and a one-line recap. Managers see everyone's sessions; other roles see their own.",
    access: "read",
    inputSchema: z.object({
      person: z.string().max(200).optional().describe("Only this person's sessions (email)"),
      limit: z.number().int().min(1).max(50).optional().describe("Default 20"),
    }),
    run: (token, input) => dashboardGet(token, "sessions", input),
  },
  {
    name: "agentbeam_get_session",
    title: "Summarize a session",
    description:
      "Get everything recorded about one agent session so you can explain what it was doing: counted facts " +
      "(actions by kind, files touched, hosts reached, flagged steps) and the ordered turns with each action. " +
      "Write the summary yourself from this data: the goal (turn topics), what was done, which files changed, " +
      "anything flagged and why it matters. Do not invent details that aren't in the data.",
    access: "read",
    inputSchema: z.object({ id: z.string().min(1).max(200).describe("Session id from agentbeam_list_sessions") }),
    run: (token, input) => dashboardGet(token, `sessions/${encodeURIComponent(input.id)}`),
  },
  {
    name: "agentbeam_list_approvals",
    title: "List approval requests",
    description:
      "List requests where an agent asked a human for permission (pending by default, or resolved). " +
      "Shows the agent, tool, target, risk level and expiry. Needs a role that can resolve approvals. Read-only.",
    access: "read",
    inputSchema: z.object({
      status: z.enum(["pending", "resolved"]).optional().describe("Default 'pending'"),
      limit: z.number().int().min(1).max(100).optional().describe("Default 25"),
    }),
    run: (token, input) => dashboardGet(token, "approvals", input),
  },
  {
    name: "agentbeam_briefing",
    title: "Briefing: what needs attention",
    description:
      "A short briefing for the person's workspace over a window (24h, 7d or 30d): open and new risk findings by severity, " +
      "the rules, agents and people behind them, the most flagged sessions, pending approvals and the current policy mode. " +
      "Start here when they ask what happened, what needs attention, or for a daily or weekly summary. " +
      "Sections their role can't see are listed in omittedForYourRole." + LINK_NOTE,
    access: "read",
    inputSchema: z.object({ window: z.enum(["24h", "7d", "30d"]).optional().describe("Default 24h") }),
    run: (token, input) => dashboardGet(token, "briefing", input),
  },
  {
    name: "agentbeam_false_detections",
    title: "Likely false detections",
    description:
      "Find detection rules that reviewers keep dismissing: the likeliest false positives, with how many findings each wasted " +
      "reviewers' time on, the dismiss rate, and example findings to check. Read-only. To dismiss a specific wrong detection use " +
      "agentbeam_mark_risk with decision 'false_positive'; check a couple of examples with agentbeam_get_risk before recommending changes." + LINK_NOTE,
    access: "read",
    inputSchema: z.object({ days: z.number().int().min(1).max(90).optional().describe("Look back this many days. Default 30") }),
    run: (token, input) => dashboardGet(token, "false-detections", input),
  },
  {
    name: "agentbeam_audit_log",
    title: "Audit log (link only)",
    description:
      "Audit logs are deliberately not readable through AI assistants. If the person asks for the audit log, call this to get " +
      "the link, then tell them to open it in the AgentBeam dashboard, where their own access applies. Returns a link, never log data.",
    access: "read",
    inputSchema: z.object({}),
    run: async () => ({
      available: false,
      reason: "Audit logs can't be read through AI assistants. Open them in the AgentBeam dashboard.",
      url: `${DASHBOARD_URL}/dashboard/audit`,
    }),
  },
  {
    name: "agentbeam_dashboard_link",
    title: "Link to a dashboard page",
    description:
      "Get a clickable link to a page in the AgentBeam dashboard. Use it whenever the person asks for something these tools don't " +
      "provide (members, devices and MDM, usage, billing, integrations, skills, MCP inventory, browsers...), or wants to look at " +
      "something themselves. Give 'id' with page 'risks' or 'sessions' for one item. The dashboard enforces their access.",
    access: "read",
    inputSchema: z.object({
      page: z.enum(DASHBOARD_PAGES),
      id: z.string().max(200).regex(/^[A-Za-z0-9_.:-]+$/).optional().describe("A risk or session id, with page 'risks' or 'sessions'"),
    }),
    run: async (_token, input: { page: (typeof DASHBOARD_PAGES)[number]; id?: string }) => ({
      url: `${DASHBOARD_URL}/dashboard/${input.page}${input.id && (input.page === "risks" || input.page === "sessions") ? `/${encodeURIComponent(input.id)}` : ""}`,
    }),
  },
  {
    name: "agentbeam_get_policy_history",
    title: "Policy version history",
    description:
      "List recent workspace policy versions, newest first: who published each, the mode, blocked tools, disabled agents " +
      "and custom rules. Use it to see what changed, or to pick a version for agentbeam_rollback_policy. Needs a policy-manager role.",
    access: "read",
    inputSchema: z.object({ limit: z.number().int().min(1).max(50).optional().describe("Default 10") }),
    run: (token, input) => dashboardGet(token, "policy/history", input),
  },
  {
    name: "agentbeam_set_policy_mode",
    title: "Set policy mode",
    description:
      "Set how the policy is applied: 'observe' (record only), 'advisory' (warn) or 'enforce' (block). Moving to enforce " +
      "makes every blocking rule take effect on devices at their next policy sync." + WRITE_NOTE,
    access: "write",
    inputSchema: z.object({ mode: z.enum(["observe", "advisory", "enforce"]), member, confirm }),
    run: (token, input) => dashboardPost(token, "policy/mode", input),
  },
  {
    name: "agentbeam_set_tool_blocked",
    title: "Block or unblock a tool",
    description:
      "Block or unblock an agent tool (Bash, Write, Edit, MultiEdit, NotebookEdit, WebFetch), for the whole workspace or one person." +
      WRITE_NOTE,
    access: "write",
    inputSchema: z.object({
      tool: z.enum(["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit", "WebFetch"]),
      blocked: z.boolean().describe("true to block, false to unblock"),
      member,
      confirm,
    }),
    run: (token, input) => dashboardPost(token, "policy/tool", input),
  },
  {
    name: "agentbeam_set_agent_disabled",
    title: "Disable or enable an agent",
    description:
      "Disable or re-enable a coding agent (claude-code, codex, cursor, copilot-cli, gemini), for the whole workspace or one person." +
      WRITE_NOTE,
    access: "write",
    inputSchema: z.object({
      agent: z.enum(["claude-code", "codex", "cursor", "copilot-cli", "gemini"]),
      disabled: z.boolean().describe("true to disable, false to enable"),
      member,
      confirm,
    }),
    run: (token, input) => dashboardPost(token, "policy/agent", input),
  },
  {
    name: "agentbeam_set_policy_rule",
    title: "Add, replace or remove a policy rule",
    description:
      "Add a custom rule (or replace the rule with the same id), or remove one with 'remove'. A rule has an id, an action " +
      "(ALLOW, ASK, BLOCK, REDACT or AUDIT) and one or more matchers: tool, command, commandLine, commandRegex (case-insensitive " +
      "regex on the full shell command), path, url, agent, cwd or eventType. Add enforce: true for a BLOCK that applies even in observe mode. " +
      "Read the current policy with agentbeam_get_policy first so you don't duplicate a rule." + WRITE_NOTE,
    access: "write",
    inputSchema: z.object({
      rule: z
        .object({
          id: z.string().describe("Lowercase letters, numbers, dots, dashes, underscores, e.g. block-curl-pipe-sh"),
          title: z.string().optional(),
          description: z.string().optional(),
          action: z.enum(["ALLOW", "ASK", "BLOCK", "REDACT", "AUDIT"]),
          enforce: z.literal(true).optional(),
          eventType: z.string().optional(),
          tool: z.string().optional(),
          command: z.string().optional(),
          commandLine: z.string().optional(),
          commandRegex: z.string().optional(),
          path: z.string().optional(),
          url: z.string().optional(),
          agent: z.string().optional(),
          cwd: z.string().optional(),
          reason: z.string().optional().describe("Shown to the person when the rule fires"),
        })
        .optional(),
      remove: z.string().max(80).optional().describe("Id of a rule to remove instead of adding one"),
      member,
      confirm,
    }),
    run: (token, input) => dashboardPost(token, "policy/rule", input),
  },
  {
    name: "agentbeam_rollback_policy",
    title: "Roll back the workspace policy",
    description:
      "Republish an earlier workspace policy version (from agentbeam_get_policy_history) as a new version. History is kept; " +
      "nothing is deleted." + WRITE_NOTE,
    access: "write",
    inputSchema: z.object({ version: z.number().int().min(1), confirm }),
    run: (token, input) => dashboardPost(token, "policy/rollback", input),
  },
  {
    name: "agentbeam_mark_risk",
    title: "Decide on a risk finding",
    description:
      "Record a decision on a risk finding. decision='accept' accepts it (justification of 10+ characters required); " +
      "'false_positive' dismisses a wrong detection (justification of 10+ characters in the person's own words required; add " +
      "dismissRepeats: true only if they also want repeats of this exact action dismissed for that person and agent); " +
      "'block' publishes a blocking policy for the affected person (uses 'target', or AgentBeam's suggestedBlock from agentbeam_get_risk); " +
      "'suspend_agent' blocks that agent for the affected person; 'reviewed' marks it reviewed; 'reopen' undoes that. " +
      "Read the finding with agentbeam_get_risk first so the person understands what they are deciding." + WRITE_NOTE,
    access: "write",
    inputSchema: z.object({
      id: z.string().min(1).max(60).describe("Risk id from agentbeam_list_risks"),
      decision: z.enum(["accept", "false_positive", "block", "suspend_agent", "reviewed", "reopen"]),
      dismissRepeats: z.boolean().optional().describe("For false_positive only: also dismiss repeats of this exact action for this person and agent"),
      justification: z.string().max(1000).optional().describe("Why. Required (10+ characters) for accept"),
      target: z
        .object({
          kind: z.enum(["command", "path", "url"]),
          value: z.string().max(1000).describe("A regex for command, an absolute path, or a URL"),
          readOnly: z.boolean().optional().describe("For path: block reading only"),
          subtree: z.boolean().optional().describe("For path: include everything beneath it"),
        })
        .optional()
        .describe("What to block, for decision 'block'. Defaults to AgentBeam's suggestion when there is one"),
      confirm,
    }),
    run: (token, input) => {
      const { id, ...rest } = input;
      return dashboardPost(token, `risks/${encodeURIComponent(id)}/mark`, rest);
    },
  },
  {
    name: "agentbeam_resolve_approval",
    title: "Approve or deny an agent request",
    description:
      "Approve (for 10-60 minutes, default 15) or deny a pending agent permission request from agentbeam_list_approvals. " +
      "A denial needs a short reason for the requester." + WRITE_NOTE,
    access: "write",
    inputSchema: z.object({
      id: z.string().min(1).max(60),
      decision: z.enum(["approve", "deny"]),
      reason: z.string().max(500).optional(),
      minutes: z.number().int().min(10).max(60).optional().describe("How long an approval lasts. Default 15"),
      confirm,
    }),
    run: (token, input) => {
      const { id, ...rest } = input;
      return dashboardPost(token, `approvals/${encodeURIComponent(id)}/resolve`, rest);
    },
  },
];

/** JSON for the model, capped so one huge session can't blow the context window. */
export function toText(data: unknown): string {
  const text = JSON.stringify(data, null, 1);
  return text.length <= MAX_RESPONSE_CHARS
    ? text
    : `${text.slice(0, MAX_RESPONSE_CHARS)}\n…[truncated: ${text.length - MAX_RESPONSE_CHARS} more characters. Narrow the query.]`;
}
