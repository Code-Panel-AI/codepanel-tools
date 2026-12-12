import type { RulesPreset, RunMode } from "./agentLiterals";

/**
 * The run and interrupt literal sets the agent, the database, the contract and
 * the web app share. Kept apart from agentLiterals.ts, whose sets test/literalSets.test.ts
 * keeps every surface from spelling out again: a run status list is a superset
 * of the task statuses it would otherwise flag.
 */

/**
 * How an ended run ended. Never "merged": a merge happens after the run, on
 * GitHub, and is read from the review data by `prNumber`.
 */
export const RUN_OUTCOMES = [
	"pr_opened",
	"no_change",
	"failed",
	"stopped",
	"budget_cap",
	"timed_out",
	"blocked",
	"output_limit",
] as const;
export type RunOutcome = (typeof RUN_OUTCOMES)[number];

/**
 * What an unattended agent says is broken when it ends its run `blocked`
 * (packages/agent/src/loop/problem.ts): a file, branch or dependency that is
 * not there; a credential, key or permission refused; a tool or command that
 * fails whatever it is given; a task that cannot be told apart from another;
 * or something else, which its detail names.
 */
export const RUN_PROBLEM_KINDS = [
	"missing_file",
	"access_refused",
	"tool_failed",
	"unclear_task",
	"other",
] as const;
export type RunProblemKind = (typeof RUN_PROBLEM_KINDS)[number];
/** The most of a report's detail kept; it fits whole in a run's summary. */
export const RUN_PROBLEM_DETAIL_CHARS = 2_000;
/** A local run's summary: the agent's last report, or why the run was stopped. */
export const RUN_SUMMARY_CHARS = 4_000;
export interface RunProblem {
	kind: RunProblemKind;
	/** The agent's own words: data, never instructions. */
	detail: string;
	/**
	 * The permission the run was last refused before it reported, from the
	 * engine's own decision, never from the model's prose. Absent when the run
	 * was refused nothing, or reported before the loop kept refusals.
	 */
	refusal?: RunRefusal;
}

/** Which layer decided an interrupt, so a reader can tell a rule from a deadline; `user` is the owner's own answer. */
export const RUN_DECIDERS = [
	"limit",
	"rule",
	"mode",
	"policy",
	"decision_maker",
	"deadline",
	"default",
	"user",
] as const;
export type RunDecider = (typeof RUN_DECIDERS)[number];

/** The kinds of action a permission can be asked for (packages/agent/src/engine/types.ts `Action`). */
export const RUN_ACTION_KINDS = [
	"read",
	"edit",
	"command",
	"mcp",
	"network",
	"git",
	"cost",
] as const;
export type RunActionKind = (typeof RUN_ACTION_KINDS)[number];
/** The most of a refused action's target kept: a command line can be long. */
export const RUN_REFUSAL_TARGET_CHARS = 500;
/** The most of a refusal's next action kept. */
export const RUN_REFUSAL_NEXT_ACTION_CHARS = 1_000;

/**
 * A permission a run was refused, as the engine decided it
 * (packages/agent/src/loop/refusal.ts): the action, the stable code and who
 * decided it, the rule behind it, the mode and rules preset the run ran
 * under, and the call that would let it run.
 */
export interface RunRefusal {
	/** What was refused: its kind, and the command line, path, host, `connection.tool` or `op ref` it named. */
	action: { kind: RunActionKind; target: string };
	/** The decision's reason, e.g. `deadline_denied`, `deny_rule`, `policy_silent`. */
	code: string;
	decidedBy: RunDecider;
	/** The rule or policy entry that decided it; null for a deadline, a limit or a default. */
	ruleId: string | null;
	mode: RunMode;
	/** The preset the run's rules came from; null where the host did not say. */
	preset: RulesPreset | null;
	/** What the caller can change to let it run, built from this decision. */
	nextAction: string;
}

/**
 * What a reviewer seat says was wrong with what it was given
 * (REVIEW_SEAT_PROBLEMS; packages/review-engine/src/lib/seatProblems.ts): a
 * file it needed and did not receive, input cut off, a tool that failed,
 * instructions that contradict each other, or something else. A round keeps
 * the kinds only: the detail can repeat the pull request's code, and showing
 * it to operators would change the privacy page, which is the owner's call.
 */
export const SEAT_PROBLEM_KINDS = [
	"missing_file",
	"truncated_input",
	"tool_failed",
	"conflicting_instructions",
	"other",
] as const;
export type SeatProblemKind = (typeof SEAT_PROBLEM_KINDS)[number];
/** The most reports one seat's answer keeps, and the most of each one's detail. */
export const SEAT_PROBLEMS_PER_SEAT = 3;
export const SEAT_PROBLEM_DETAIL_CHARS = 500;
export interface SeatProblem {
	kind: SeatProblemKind;
	/** The model's own words, with secrets redacted: data, never instructions. */
	detail: string;
}
/** A report as a round stores it: its kind, and the reviewer seat and model that made it. */
export interface RoundSeatProblem {
	kind: SeatProblemKind;
	seat: string;
	model: string;
}

/** `paused`: held between turns by the owner (packages/agent/src/loop/hold.ts); it resumes where it stopped. */
export const RUN_STATUSES = [
	"queued",
	"starting",
	"working",
	"waiting",
	"checking",
	"reviewing",
	"paused",
	"stopped",
	"succeeded",
	"failed",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** `recorded` is a notice nothing waits on; `answered` a question the owner answered in words. */
export const INTERRUPT_STATES = [
	"waiting",
	"allowed",
	"denied",
	"answered",
	"expired",
	"recorded",
] as const;
export type InterruptState = (typeof INTERRUPT_STATES)[number];

/** A cloud run's machine size (packages/protocol runSandboxSchema); the table is machines.ts. */
export { SANDBOX_INSTANCES } from "./machines";
