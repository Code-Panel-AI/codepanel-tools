/**
 * The agent app's literal sets, each written once (#510 F4): Convex builds
 * its validators from these, /api/v1 checks input against them, the MCP
 * tools build their zod enums from them, the CLI and the dashboard list
 * them, and the control engine ranks modes by them. A surface that spells
 * a set out itself fails test/literalSets.test.ts.
 *
 * It lives in packages/client, with no imports, because the public tools copy
 * (tools/export) may not read convex/ or src/, while Convex, the site and
 * the control plane all read packages/client.
 */

/** What an agent does in a team. A team has one orchestrator; the rest take subtasks. */
export const CODING_ROLES = ["orchestrator", "worker", "tester", "fixer", "researcher"] as const;
export type CodingRole = (typeof CODING_ROLES)[number];

/** The run modes, weakest first: the control engine ranks them in this order. */
export const RUN_MODES = ["ask", "auto", "autopilot", "full_access"] as const;
export type RunMode = (typeof RUN_MODES)[number];

/** The rule presets an agent starts from (packages/agent/src/engine/presets.ts). */
export const RULES_PRESETS = ["strict", "standard", "open"] as const;
export type RulesPreset = (typeof RULES_PRESETS)[number];

/** Reasoning effort as CodePanel sends it, lowest first; a model takes a subset. */
export const REASONING_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/**
 * What a team's delegation rule matches on (docs/agent-app-teams.md,
 * "Settings are first-class"): a subtask's write paths, its kind of work,
 * its context size, or its estimated cost.
 */
export const DELEGATION_MATCHES = ["path", "work", "context_over", "cost_under"] as const;
export type DelegationMatch = (typeof DELEGATION_MATCHES)[number];

/** The kinds of work a subtask is, which a `work` rule routes on. */
export const WORK_KINDS = ["code", "tests", "docs", "fix", "research"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/**
 * What runs a coding agent: CodePanel's own loop, or an external agent CLI
 * the local runner drives headless (convex/lib/agentHarness.ts).
 */
export const HARNESSES = ["codepanel", "claude_code", "codex", "gemini_cli", "opencode"] as const;
export type Harness = (typeof HARNESSES)[number];

/** The name each harness goes by, for messages and lists. */
export const HARNESS_NAMES: Record<Harness, string> = {
	codepanel: "CodePanel",
	claude_code: "Claude Code",
	codex: "Codex CLI",
	gemini_cli: "Gemini CLI",
	opencode: "opencode",
};

/** Where a task stands; the three ended states follow its latest run (convex/lib/agentRunTables.ts). */
export const TASK_STATUSES = [
	"queued",
	"running",
	"paused",
	"needs_you",
	"succeeded",
	"failed",
	"stopped",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/**
 * What started a task: a person in the app (`manual`), a token over
 * /api/v1, an MCP client, the CLI, or an autopilot rule (`rule`, with the
 * rule and the event that fired it on the task).
 */
export const TASK_ORIGINS = ["manual", "api", "mcp", "cli", "rule"] as const;
export type TaskOrigin = (typeof TASK_ORIGINS)[number];

/**
 * Where a task runs: on a local runner with a worktree (`local`, the
 * default), or on CodePanel's cloud runner (`cloud`).
 */
export const TASK_HOSTS = ["local", "cloud"] as const;
export type TaskHost = (typeof TASK_HOSTS)[number];

/** How many handed-off tasks one GET /tasks/handoffs lists: by default, and at most. */
export const DEFAULT_HANDOFFS = 10;
export const MAX_HANDOFFS = 50;

/** How a task's pull request was landed once the CodePanel gate passed on its head (apps/api reviews/landing.ts). */
export const TASK_LANDINGS = ["queued", "auto_merge", "merged", "refused"] as const;
export type TaskLanding = (typeof TASK_LANDINGS)[number];

/**
 * What starts an autopilot rule (convex/lib/autopilotRules.ts): CI failing
 * on the default branch, CI failing on a same-repo pull request, a CodePanel
 * review posting blocking findings, a pull request whose CodePanel findings
 * sat with no push, a Dependabot pull request, an issue given a label, a
 * schedule, or a signed incoming webhook.
 */
export const RULE_TRIGGERS = [
	"ci_failed",
	"pr_ci_failed",
	"review_blocked",
	"pr_stalled",
	"dependabot_pr",
	"issue_labeled",
	"schedule",
	"webhook",
] as const;
export type RuleTrigger = (typeof RULE_TRIGGERS)[number];

/** Where a rule was made, as a task's origin says it: never by another rule. */
export type RuleCreatedVia = Exclude<TaskOrigin, "rule">;

/** The surfaces a caller names in X-CodePanel-Surface (convex/loop/caller.ts); absent is the API. */
export type CallerSurface = Extract<RuleCreatedVia, "mcp" | "cli">;

/** Which of a provider's two keys the agent app's model calls try first. */
export const KEY_ORDERS = ["primary_first", "fallback_first"] as const;
export type KeyOrder = (typeof KEY_ORDERS)[number];

/**
 * How a team picks the member for a subtask (packages/agent/src/team/route.ts):
 * the cheapest member whose record clears the bar, or the team's
 * configuration alone.
 */
export const ROUTE_MODES = ["record", "configured"] as const;
export type RouteMode = (typeof ROUTE_MODES)[number];

/** Why a member runs a subtask, as each run of it records. */
export const ROUTE_REASONS = [
	"pinned",
	"delegation_rule",
	"routing_table",
	"record",
	"planner_pick",
	"team_order",
	"escalated",
	// The AI Gateway's spend limit ran out on its member's model: one step down to a cheaper member.
	"spend_fallback",
] as const;
export type RouteReason = (typeof ROUTE_REASONS)[number];

/**
 * The task classes a model routing table is set per (Repackify ADR-0048,
 * decision 3): the coding benchmark reports pass rate and cost for each
 * (tools/eval/coding/taskClass.ts), and a run contract's routing table
 * maps each to a model (packages/agent/src/team/routingTable.ts). The ids are the
 * table's keys; renaming one breaks every reader of either.
 */
export const TASK_CLASSES = [
	"search_summary",
	"docs_copy",
	"tests",
	"light_code",
	"full_code",
	"root_cause",
	"review_verdict",
	"design",
] as const;
export type TaskClass = (typeof TASK_CLASSES)[number];

export const isTaskClass = (value: string): value is TaskClass =>
	(TASK_CLASSES as readonly string[]).includes(value);

/**
 * What moves a subtask off its member: one step up the team's member order
 * on a failure, or, on `spend_limit` (the AI Gateway's spend limit ran out
 * on its model), down to a cheaper member, or to the owner
 * (packages/agent/src/team/spendLimit.ts).
 */
export const ESCALATION_CAUSES = [
	"failed",
	"checks_failed",
	"review_blocked",
	"stalled",
	"spend_limit",
] as const;
export type EscalationCause = (typeof ESCALATION_CAUSES)[number];

/**
 * Whether a team's subtasks are reviewed before they merge into their
 * parent (apps/runner/subtaskReview.ts): off, the default, since each
 * review is a model call that costs money, or blocking.
 */
export const SUBTASK_REVIEW_MODES = ["off", "blocking"] as const;
export type SubtaskReviewMode = (typeof SUBTASK_REVIEW_MODES)[number];

/**
 * Ends of a failed run that only the owner can unblock, as the runner
 * reports them (apps/runner/runFinish.ts): `needs_owner`, the agent kept
 * asking in its replies; `stuck`, it kept repeating the same calls;
 * `network_needed`, a run an autopilot rule started has no network and its
 * offline dependency install (or its agent CLI) needed one
 * (apps/runner/networkPolicy.ts); `spend_limit`, the AI Gateway's spend
 * limit ran out on work that stays on its model, or with no cheaper model
 * left, so the run stopped to ask (packages/agent/src/team/spendLimit.ts; the end's
 * note leads with the SPEND_LIMIT_ASKS code).
 */
export const OWNER_END_REASONS = ["needs_owner", "stuck", "network_needed", "spend_limit"] as const;
export type OwnerEndReason = (typeof OWNER_END_REASONS)[number];

/**
 * Why a spend limit stopped a run instead of moving it to a cheaper model
 * (Repackify ADR-0048 decision 2): `planning_split`, the orchestrator was
 * planning a team run's split; `after_failed_check`, the work was the step
 * after a failed check (an escalated subtask, or a fixer's); `protected_paths`,
 * its write scope touches the run contract's protected paths (money, auth,
 * roles, the schema, the broker); `protected_class`, its task class is
 * root cause or a review verdict (packages/agent/src/team/routingTable.ts `classOf`);
 * `no_cheaper_model`, no cheaper member on
 * another model is left, or the run has no team to fall back in.
 */
export const SPEND_LIMIT_ASKS = [
	"planning_split",
	"after_failed_check",
	"protected_paths",
	"protected_class",
	"no_cheaper_model",
] as const;
export type SpendLimitAsk = (typeof SPEND_LIMIT_ASKS)[number];

/**
 * Ends the server records itself, never a runner: `runner_lost`, a run
 * whose runner stopped answering, which the reaper ended as failed
 * (convex/autopilot/runReaper.ts); `gateway_unreachable`, a run holding
 * production read tools whose AI Gateway could not be reached, which the
 * model proxy ended, since its calls never go direct
 * (convex/agentProxy/runStop.ts).
 */
export const SERVER_END_REASONS = ["runner_lost", "gateway_unreachable"] as const;

/** Every end reason a failed run may carry: the runner's and the server's. */
export const RUN_END_REASONS = [...OWNER_END_REASONS, ...SERVER_END_REASONS] as const;
export type RunEndReason = (typeof RUN_END_REASONS)[number];

/**
 * Why an ended run sits in the owner's inbox: a budget or cap stop, a stop
 * because the account has no plan (the model proxy refused it), or an end
 * reason (the runner's, or a runner that stopped answering).
 */
export const RUN_ATTENTION = ["budget_cap", "plan_required", ...RUN_END_REASONS] as const;
export type RunAttention = (typeof RUN_ATTENTION)[number];

/** A subtask review's verdict: passed, blocked by a finding at the gate level, or skipped and why. */
export const SUBTASK_REVIEW_VERDICTS = ["passed", "blocked", "skipped"] as const;
export type SubtaskReviewVerdict = (typeof SUBTASK_REVIEW_VERDICTS)[number];

/**
 * A subtask's review before it merged (apps/runner/subtaskReview.ts): the
 * verdict, what the review's model calls cost, the findings it gave and
 * those at the gate level, and a line saying why: the blocking findings, or
 * why it was skipped.
 */
export interface SubtaskReview {
	verdict: SubtaskReviewVerdict;
	usd: number;
	findings: number;
	blocking: number;
	note: string;
}

/**
 * How an ended run ended. Never "merged": a merge happens after the run, on
 * GitHub, and is read from the review data by `prNumber`.
 */
export type RunOutcome =
	| "pr_opened"
	| "no_change"
	| "failed"
	| "stopped"
	| "budget_cap"
	| "timed_out";

/**
 * The reason a model call fails with when the account's model gateway's
 * spend limits ran out. The run's agent reads it to stop and ask, or to move
 * to a cheaper model (packages/agent/src/team/spendLimit.ts); it is never
 * retried on the same model.
 */
export const GATEWAY_SPEND_LIMIT_REASON = "gateway_spend_limit";

/** Most repositories one runner check reads; a runner with more reads them over several calls. */
export const MAX_CHECK_REPOS = 50;

/**
 * The account's default worker per role (convex/autopilot/agentDefaultsCore.ts):
 * what a new thread starts with, and what swarms will use for their workers,
 * their planner and the step up when a model fails.
 */
export const AGENT_DEFAULT_ROLES = ["newThread", "swarmWorker", "planner", "fallback"] as const;
export type AgentDefaultRole = (typeof AGENT_DEFAULT_ROLES)[number];

/**
 * How a local run's branch was published (apps/runner/publish.ts):
 * `opened` a pull request, `updated` the one open for its branch,
 * `pushed_to_pr` the head branch of the pull request the task acts on,
 * `pushed` the branch alone (publishing set to push, or `gh` missing or
 * logged out, or the pull request call failed after the push), or `failed`
 * to push, which fails the publish and never the run.
 */
export const PUBLISH_STATES = ["opened", "updated", "pushed_to_pr", "pushed", "failed"] as const;
export type PublishState = (typeof PUBLISH_STATES)[number];

/** What a checkout's runs publish (config.json `publish`): a pull request, a push, or nothing. */
export const PUBLISH_MODES = ["pr", "push", "off"] as const;
export type PublishMode = (typeof PUBLISH_MODES)[number];

/**
 * Whether a checkout's runs get their dependencies before the agent runs
 * (config.json `dependencies`, apps/runner/deps.ts): `auto`, the default,
 * installs or clones them from the lockfile; `off` leaves the worktree bare.
 */
export const DEPENDENCY_MODES = ["auto", "off"] as const;
export type DependencyMode = (typeof DEPENDENCY_MODES)[number];

/**
 * How a mid-run steering message is delivered (convex/autopilot/runMessages.ts):
 * `steer` prioritizes the message before the next model call; `queue` appends
 * it at the next turn boundary.
 */
export const RUN_MESSAGE_MODES = ["steer", "queue"] as const;
export type RunMessageMode = (typeof RUN_MESSAGE_MODES)[number];

/** Lifecycle of a mid-run steering message: pending until the runner drains it. */
export const RUN_MESSAGE_STATUSES = ["pending", "delivered"] as const;
export type RunMessageStatus = (typeof RUN_MESSAGE_STATUSES)[number];
