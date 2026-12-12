/**
 * The review domain's literal sets, written once. The database schema
 * (packages/db) builds its column types from these, the contract
 * (packages/contract) builds its zod enums from them, and the web app reads
 * the contract's types, so a status is spelled in one place from the row to
 * the page. It has no imports so the browser and the public tools copy can
 * read it.
 */

export const PR_STATUSES = ["pending", "reviewing", "complete", "failed"] as const;
export const SESSION_STATUSES = [
	"initializing",
	"reviewing",
	"synthesizing",
	"ready",
	"chatting",
	"archived",
	"failed",
] as const;
export const REFUSAL_CODES = [
	"credits_required",
	"credits_exhausted",
	"provider_key_missing",
	"provider_key_invalid",
	"plan_required",
	"plan_limit",
] as const;
export const ROUND_TRIGGERS = ["manual", "push", "base_merge"] as const;

/** One reviewer's progress inside a round. */
export const AGENT_STATUSES = [
	"pending",
	"thinking",
	"typing",
	"complete",
	"error",
	"skipped",
] as const;

export const FINDING_STATUSES = ["new", "persisting", "resolved"] as const;
export const SEVERITIES = ["critical", "warning", "suggestion"] as const;
export const CONFIDENCES = ["high", "medium", "low"] as const;
export const DISMISS_REASONS = [
	"false_positive",
	"wrong_location",
	"not_worth_fixing",
	"duplicate",
	"deferred",
	"other",
] as const;
export const DISMISSED_VIA = ["github", "dashboard", "api"] as const;
export const DISPUTE_OUTCOMES = ["withdrawn", "upheld", "revised"] as const;
export const FEEDBACK_RATINGS = ["up", "down"] as const;
export const FEEDBACK_REASONS = [
	"fixed",
	"useful",
	"false_positive",
	"wrong_location",
	"not_worth_fixing",
	"duplicate",
	"deferred",
	"unclear",
	"other",
] as const;
export const FEEDBACK_SOURCES = ["dashboard", "api", "github"] as const;

/** The least severe finding a repository's gate asks to be answered, most lenient first. */
export const GATE_LEVELS = ["off", "critical", "warning_high", "warning", "all"] as const;

/** Who decides the merge (review-engine gateMode.ts): CodePanel's status, nobody (advice), or the repository's own gate. */
export const GATE_MODES = ["enforce", "advisory", "external"] as const;

/** What a commit with no verdict does to the merge: a failed round, a refused one, or a reviewer seat that failed. */
export const NO_VERDICT_POLICIES = ["pass", "hold"] as const;

/** How a resolved finding's code changed (review-engine resolutionChange.ts). */
export const RESOLVED_HOW = [
	"touched",
	"moved",
	"file_removed",
	"file_left",
	"untouched",
	"unclassified",
	"description_edited",
] as const;

/** A pull request's state, as the review's payload gives it. */
export const PR_STATES = ["open", "merged", "closed"] as const;

/** The one next step a review's payload names for an agent. */
export const NEXT_ACTION_KINDS = [
	"fix",
	"wait",
	"trigger",
	"rate",
	"done",
	"stop",
	"escalate",
	"review_locally",
	"reconsider",
] as const;

/** The review page's one-word answer to "is this safe to merge". */
export const VERDICT_STATES = [
	"reviewing",
	"superseded",
	"failed",
	"unfiltered",
	"blocked",
	"disputed",
	"needs_review",
	"clear",
	"closed",
	"no_pr",
] as const;

/** What a session's transcript holds: the round's own records and the follow-up conversation. */
export const SESSION_MESSAGE_TYPES = [
	"status",
	"agent_review",
	"synthesis",
	"user_message",
	"ai_response",
	"error",
] as const;
export const MESSAGE_STATES = ["streaming", "complete", "failed"] as const;

/** What a running session shows on its page. */
export const ACTIVITY_TYPES = [
	"fetching_pr",
	"model_review",
	"synthesis",
	"chat_response",
] as const;

/** Who made a billed call: a reviewer, the orchestrator, a follow-up chat reply or an agent run. */
export const CALL_ROLES = ["reviewer", "orchestrator", "chat", "agent"] as const;

/** The request ledger (packages/review-engine review/requestLedger.ts): where an input came from, what it asked, and where it stands. */
export const REQUEST_SOURCES = ["push", "comment", "api", "mcp", "follow_up", "sweep"] as const;
export const REQUEST_KINDS = ["review", "rounds", "ask", "dispute"] as const;
export const OPEN_REQUEST_STATES = ["received", "queued", "running"] as const;
export const TERMINAL_REQUEST_STATES = [
	"completed",
	"carried_over",
	"refused",
	"failed",
	"superseded",
	"dropped",
] as const;
export const REQUEST_STATES = [...OPEN_REQUEST_STATES, ...TERMINAL_REQUEST_STATES] as const;

/**
 * What whoever asked does next: the review's own `nextAction.action`
 * values (review-engine NEXT_ACTION_KINDS), so a request, a review and the
 * `codepanel.review` event speak one vocabulary.
 */
export const REQUEST_NEXT_ACTION_CODES = [
	"fix",
	"wait",
	"trigger",
	"rate",
	"done",
	"stop",
	"escalate",
	"review_locally",
	"reconsider",
] as const;

/** Why a request's `codepanel.review` repository_dispatch was not sent. */
export const DISPATCH_SKIPS = [
	/** The App's installation was not granted Contents: write. */
	"no_contents_write",
	/** The repository is disconnected, or not bound to an App installation. */
	"app_not_installed",
	/** GitHub refused the event for another reason. */
	"refused",
	/** It could not be sent while it was still news. */
	"expired",
] as const;

export const OUTCOME_KINDS = [
	"incident",
	"revert",
	"fix_forward",
	"canary_block",
	"deploy_rollback",
] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];

export const OUTCOME_SOURCES = ["api", "mcp", "cli", "dashboard", "webhook"] as const;
export type OutcomeSource = (typeof OUTCOME_SOURCES)[number];
