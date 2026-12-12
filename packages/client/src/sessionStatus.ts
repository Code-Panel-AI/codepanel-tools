/**
 * A session's status: one value, computed here and nowhere else, so the
 * sidebar, the API, MCP and the CLI always agree (docs/one-product-plan.md).
 * It reads only facts stored on the session's task, its oldest open ask
 * and its pull request, so a list of sessions costs one query per table,
 * not one per session.
 */

import type { TaskStatus } from "./agentLiterals";
import type { AskKind } from "./sessionLiterals";

export const SESSION_STATUSES = [
	"working",
	"needs_you",
	"in_review",
	"ready",
	"merged",
	"closed",
	"finished",
	"failed",
	"stopped",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** The sidebar's groups, in the order it shows them. */
export const SESSION_GROUPS = ["needs_you", "open_pr", "no_pr", "done"] as const;
export type SessionGroup = (typeof SESSION_GROUPS)[number];

/** The `CodePanel` commit status on the pull request's head: pending while a round runs, failure while a gated finding is unanswered. */
export type HeadGate = "pending" | "success" | "failure";

export interface SessionFacts {
	task: { status: TaskStatus } | null;
	/** The session's oldest open ask (sessions/asks.ts), if it waits on a person. */
	ask?: { kind: AskKind; summary: string } | null;
	pull: { state: "open" | "merged" | "closed"; gate: HeadGate | null; reviewing: boolean } | null;
}

export interface SessionState {
	status: SessionStatus;
	group: SessionGroup;
	/** Why, in a few words, for a person and an agent alike. */
	reason: string;
}

const ACTIVE_TASK: ReadonlySet<TaskStatus> = new Set(["queued", "running", "paused"]);

/** A task that ended with no pull request, as its own status: how it ended, never collapsed into "stopped". */
const ENDED: Partial<Record<TaskStatus, Pick<SessionState, "status" | "reason">>> = {
	succeeded: { status: "finished", reason: "Finished without opening a pull request" },
	failed: { status: "failed", reason: "The agent failed before opening a pull request" },
	stopped: { status: "stopped", reason: "Stopped before a pull request was opened" },
};

function openPullState(gate: HeadGate | null, reviewing: boolean): Omit<SessionState, "group"> {
	if (gate === "pending" || (gate === null && reviewing))
		return { status: "in_review", reason: "The panel is reviewing the latest commit" };
	if (gate === "failure")
		return { status: "in_review", reason: "Findings to answer before merging" };
	if (gate === "success") return { status: "ready", reason: "Review passed; ready to merge" };
	return {
		status: "in_review",
		reason: "Not reviewed yet: no CodePanel review of its latest commit",
	};
}

const ASK_REASON: Record<AskKind, (summary: string) => string> = {
	permission: (summary) => `The agent asks for permission: ${summary}`,
	question: () => "The agent is waiting for your answer",
	run_stop: (summary) => summary,
	review_escalation: (summary) => `The review hands findings to you: ${summary}`,
	review_blocked: (summary) => summary,
	review_paused: (summary) => `Paused at the round limit: ${summary}`,
	decision: (summary) => `A decision waits on you: ${summary}`,
	ticket: (summary) => `An agent asks you: ${summary}`,
};

/**
 * Merged and closed come first, since they are final. Then a person's turn
 * (an open ask, or a task waiting on its owner),
 * then an agent still at work (fixing findings counts as working), then the
 * pull request's review.
 */
export function sessionState(facts: SessionFacts): SessionState {
	const { task, pull, ask } = facts;
	if (pull?.state === "merged") return { status: "merged", group: "done", reason: "Merged" };
	if (pull?.state === "closed")
		return { status: "closed", group: "done", reason: "Pull request closed without merging" };
	const group: SessionGroup = pull ? "open_pr" : "no_pr";
	if (ask)
		return { status: "needs_you", group: "needs_you", reason: ASK_REASON[ask.kind](ask.summary) };
	if (task?.status === "needs_you")
		return {
			status: "needs_you",
			group: "needs_you",
			reason: "The agent is waiting for your answer",
		};
	if (task && ACTIVE_TASK.has(task.status)) {
		return {
			status: "working",
			group,
			reason:
				task.status === "paused"
					? "Paused"
					: pull
						? "The agent is updating the pull request"
						: "The agent is working",
		};
	}
	if (pull) return { ...openPullState(pull.gate, pull.reviewing), group };
	const ended = task ? ENDED[task.status] : undefined;
	return { ...(ended ?? { status: "stopped", reason: "Ended" }), group };
}
