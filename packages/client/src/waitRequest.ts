/**
 * Waiting on one request for a review (GET /review-requests/{id}), which
 * `wait_for_review` with a `requestId` and `codepanel request --wait` run.
 * A request ends in one final state with a reason, so this wait needs no
 * guessing about which round is the one asked for.
 */
import type { ReviewRequest } from "./apiTypes";
import type { CodePanelClient, ReviewSnapshot } from "./client";
import {
	abortableSleep,
	DEFAULT_WAIT_TIMEOUT_MS,
	isTransient,
	MAX_TRANSIENT_FAILURES,
	nextDelay,
	type WaitOptions,
} from "./wait";

export type RequestWaitResult =
	/** The request reached a final state; `review` is read when there is one to act on. */
	| { status: "finished"; waitedMs: number; request: ReviewRequest; review?: ReviewSnapshot }
	/** Still open; call again with the same id. */
	| { status: "timeout"; waitedMs: number; request: ReviewRequest | null; message: string }
	| { status: "aborted"; waitedMs: number };

export type RequestWaitClient = Pick<CodePanelClient, "getReviewRequest" | "getReview">;

export interface RequestWaitOptions extends WaitOptions {
	/** Throws to end the wait at the first read, for a request that is not the one meant. */
	check?: (request: ReviewRequest) => void;
}

export async function waitForRequest(
	client: RequestWaitClient,
	id: string,
	options: RequestWaitOptions = {},
): Promise<RequestWaitResult> {
	const timeoutMs = options.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS;
	const sleep = options.sleep ?? abortableSleep;
	const now = options.now ?? Date.now;
	const started = now();
	let last: ReviewRequest | null = null;
	let delay = nextDelay(0, true);
	let failures = 0;
	for (;;) {
		if (options.signal?.aborted) return { status: "aborted", waitedMs: now() - started };
		try {
			const request = await client.getReviewRequest(id);
			failures = 0;
			delay = nextDelay(delay, request.state !== last?.state);
			last = request;
			options.check?.(request);
			if (request.terminal) return finished(client, request, now() - started);
		} catch (error) {
			if (options.signal?.aborted) continue;
			if (!isTransient(error) || ++failures > MAX_TRANSIENT_FAILURES) throw error;
			delay = nextDelay(delay, false);
		}
		const remaining = timeoutMs - (now() - started);
		if (remaining <= 0) {
			const message = `The request is still ${last?.state ?? "unread"}. Wait again with the same request id.`;
			return { status: "timeout", waitedMs: now() - started, request: last, message };
		}
		await sleep(Math.min(delay, remaining), options.signal);
	}
}

async function finished(
	client: RequestWaitClient,
	request: ReviewRequest,
	waitedMs: number,
): Promise<RequestWaitResult> {
	if (!request.hasReview) return { status: "finished", waitedMs, request };
	return {
		status: "finished",
		waitedMs,
		request,
		review: await client.getReview(request.repo, request.pr),
	};
}
