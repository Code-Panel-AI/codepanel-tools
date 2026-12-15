/**
 * `codepanel review`: show a review, trigger one, or wait for it to finish.
 */
import type { CodePanelClient, Question, TriggerResult } from "@codepanel/client/client";
import {
	triggerAndWait,
	type WaitOptions,
	type WaitResult,
	waitForReview,
} from "@codepanel/client/wait";
import type { RequestWaitResult } from "@codepanel/client/waitRequest";
import { formatReview } from "./reviewOutput";

export { alsoAt, formatReview, formatStatus, loc, nextRoundLine } from "./reviewOutput";

import type { Command } from "./args";
import type { GitRunner } from "./localReview";

export interface ExecuteOptions extends Pick<WaitOptions, "sleep" | "now"> {
	/** Cancels a `review --wait` (e.g. on Ctrl-C). */
	signal?: AbortSignal;
	/** Runs git for `review --local`; tests stand one in. */
	git?: GitRunner;
}

/** `review`, which can also trigger a review and wait for it to finish. */
export function executeReview(
	command: Extract<Command, { kind: "review" }>,
	client: CodePanelClient,
	options: ExecuteOptions,
): Promise<unknown> {
	if (command.statusOnly) return client.getReviewStatus(command.repo, command.pr);
	const target = { repo: command.repo, pr: command.pr };
	const wait = {
		signal: options.signal,
		sleep: options.sleep,
		now: options.now,
		timeoutMs: command.timeoutSeconds === undefined ? undefined : command.timeoutSeconds * 1000,
		headSha: command.sha,
		surface: "cli" as const,
	};
	const trigger = { ...target, panelId: command.panelId, traceparent: command.traceparent };
	if (command.trigger && command.wait) return triggerAndWait(client, trigger, wait);
	if (command.wait) return waitForReview(client, target, wait);
	return command.trigger
		? client.triggerReview(trigger)
		: client.getReview(command.repo, command.pr);
}

/** `review --trigger`: scheduled now, or queued behind the run that holds the pull request. */
export function formatTrigger(repo: string, pr: number, r: TriggerResult): string {
	const follow = r.requestId
		? `Follow it with: codepanel request ${r.requestId} --wait`
		: `Follow it with: codepanel review ${repo}#${pr} --wait`;
	if (!r.queued) return `Review scheduled. ${follow}`;
	const behind = r.queuedBehind === "dispute" ? "a dispute run" : "a review round";
	return `Review queued behind ${behind} already running on this pull request; it starts when that run ends. ${follow}`;
}

export function formatWait(result: WaitResult, detail = false): string {
	switch (result.status) {
		case "finished": {
			const seconds = Math.round(result.waitedMs / 1000);
			const head =
				result.outcome === "failed"
					? `Review failed after ${seconds}s: ${result.session.error ?? "unknown error"}`
					: `Review finished after ${seconds}s.`;
			return `${head}\n${formatReview(result.review, detail)}`;
		}
		case "timeout":
		case "no_review":
		case "refused":
			return result.message;
		case "aborted":
			return "Stopped waiting.";
	}
}

/** `review --wait` and `ask` exit codes; the docs (cli.md) list the same. */
export const REVIEW_EXIT = {
	done: 0,
	failed: 1,
	timeout: 3,
	gateBlocking: 4,
	/** CodePanel refused to review the head: review it locally and carry on. */
	refused: 5,
	interrupted: 130,
} as const;

/** An unanswered question: 1 when it failed, 3 when it is still pending, like a `--wait` timeout. */
function questionExitCode(q: Question): number {
	if (q.status === "failed") return REVIEW_EXIT.failed;
	return q.status === "pending" ? REVIEW_EXIT.timeout : REVIEW_EXIT.done;
}

/**
 * 0 for a finished review the gate passes, 4 when the gate still blocks, 1
 * for a failed round or none, 3 for a timeout, 5 when CodePanel refused to
 * review the head (review it locally), 130 for Ctrl-C. `ask` exits 1
 * when the question failed and 3 while it is still pending.
 */
export function exitCodeFor(command: Command, result: unknown): number {
	if (command.kind === "ask") return questionExitCode(result as Question);
	if (command.kind === "request" && command.wait) {
		const { status } = result as RequestWaitResult;
		if (status === "aborted") return REVIEW_EXIT.interrupted;
		return status === "timeout" ? REVIEW_EXIT.timeout : REVIEW_EXIT.done;
	}
	if (command.kind !== "review" || !command.wait) return REVIEW_EXIT.done;
	const r = result as WaitResult;
	switch (r.status) {
		case "finished":
			if (r.outcome !== "completed") return REVIEW_EXIT.failed;
			return r.review.gate.blocking ? REVIEW_EXIT.gateBlocking : REVIEW_EXIT.done;
		case "timeout":
			return REVIEW_EXIT.timeout;
		case "refused":
			return REVIEW_EXIT.refused;
		case "aborted":
			return REVIEW_EXIT.interrupted;
		default:
			return REVIEW_EXIT.failed;
	}
}
