/**
 * Waiting for a pull request's pending disputes to settle, client-side, on
 * top of GET /reviews/status (its `disputes` field). A dispute settles when
 * the orchestrator answers it or it passes its deadline and counts anyway,
 * which takes minutes: one call here replaces re-reading get_review, sleeping,
 * or disputing again to hurry it. Like waitForReview, the answer is a value.
 */
import type { ReviewSnapshot, ReviewStatus } from "./client";
import {
	abortableSleep,
	isTransient,
	MAX_TRANSIENT_FAILURES,
	nextDelay,
	type WaitClient,
	type WaitOptions,
} from "./wait";

/** The longest a dispute wait runs when the caller names no timeout. */
export const DEFAULT_DISPUTE_WAIT_MS = 10 * 60 * 1000;

export type DisputeState = ReviewStatus["disputes"];

export type DisputeWaitResult =
	| {
			/** Nothing holds the gate on a dispute any more; `review` is get_review's answer now. */
			status: "settled";
			waitedMs: number;
			review: ReviewSnapshot;
	  }
	| {
			/** Still pending: call again. `message` says when they are asked and when they count. */
			status: "timeout";
			waitedMs: number;
			disputes: DisputeState;
			message: string;
	  }
	| { status: "aborted"; waitedMs: number };

type DisputeWaitOptions = Pick<WaitOptions, "timeoutMs" | "signal" | "sleep" | "now" | "onPoll">;

const NONE: DisputeState = { pending: 0, countsAt: null, retryAt: null };
const INITIAL_DELAY_MS = 2000;

function utc(ms: number): string {
	return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

/** What a timeout tells the agent: how many still wait, and until when at the latest. */
export function describePendingDisputes(d: DisputeState): string {
	const asked = d.retryAt ? ` The orchestrator is asked at ${utc(d.retryAt)}.` : "";
	const counts = d.countsAt
		? ` They count as answers by ${utc(d.countsAt)} whatever the outcome.`
		: "";
	const plural = d.pending === 1 ? "dispute is" : "disputes are";
	return `${d.pending} ${plural} still pending.${asked}${counts} Call wait_for_review with disputes: true again; do not dispute again or push to hurry them.`;
}

export async function waitForDisputes(
	client: WaitClient,
	target: { repo: string; pr: number },
	options: DisputeWaitOptions = {},
): Promise<DisputeWaitResult> {
	const timeoutMs = options.timeoutMs ?? DEFAULT_DISPUTE_WAIT_MS;
	const sleep = options.sleep ?? abortableSleep;
	const now = options.now ?? Date.now;
	const started = now();
	const aborted = () => ({ status: "aborted" as const, waitedMs: now() - started });
	let delay = INITIAL_DELAY_MS;
	let last: DisputeState = NONE;
	let failures = 0;
	let seen = false;
	for (;;) {
		if (options.signal?.aborted) return aborted();
		const status = await client
			.getReviewStatus(target.repo, target.pr)
			.then((s) => {
				failures = 0;
				return s;
			})
			.catch((error: unknown) => {
				if (options.signal?.aborted) return null;
				// A blip (network, 5xx, 429) is ridden out, as waitForReview does.
				if (!isTransient(error) || ++failures > MAX_TRANSIENT_FAILURES) throw error;
				return undefined;
			});
		if (status === null) return aborted();
		if (status) {
			seen = true;
			options.onPoll?.(status, now() - started);
		}
		// A server from before the field reports none: nothing to wait for. A failed poll keeps the last state.
		const disputes = status ? (status.disputes ?? NONE) : last;
		if (status && disputes.pending === 0) {
			const review = await client.getReview(target.repo, target.pr).catch((error: unknown) => {
				if (options.signal?.aborted) return null;
				throw error;
			});
			if (!review) return aborted();
			return { status: "settled", waitedMs: now() - started, review };
		}
		delay = nextDelay(delay, disputes.pending !== last.pending);
		last = disputes;
		const remaining = timeoutMs - (now() - started);
		if (remaining <= 0) {
			const message = seen
				? describePendingDisputes(disputes)
				: "CodePanel could not be reached, so whether disputes are still pending is unknown. Call wait_for_review with disputes: true again.";
			return { status: "timeout", waitedMs: now() - started, disputes, message };
		}
		await sleep(Math.min(delay, remaining), options.signal);
	}
}
