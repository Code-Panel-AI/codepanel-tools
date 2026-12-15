/**
 * Whether a polled status is the review `waitForReview` is waiting for.
 */
import type { ReviewStatus } from "./client";

export interface ClassifyOptions {
	/** Ignore this session: the review that was latest before a trigger. */
	ignoreSessionId?: string | null;
	/** Wait for a review of this commit (a full or abbreviated sha). */
	headSha?: string;
}

const MIN_SHA_PREFIX = 7;

export function shaMatches(reviewed: string | null, wanted: string): boolean {
	if (!reviewed || Math.min(reviewed.length, wanted.length) < MIN_SHA_PREFIX) return false;
	return (
		reviewed.toLowerCase().startsWith(wanted.toLowerCase()) ||
		wanted.toLowerCase().startsWith(reviewed.toLowerCase())
	);
}

export type Verdict = "finished" | "waiting" | "other";

/**
 * Whether `status` is the review being waited for. "other" is a review that
 * was there before (the ignored session, one of an earlier commit) or none at
 * all; "waiting" is a review still running.
 */
export function classify(
	status: ReviewStatus,
	options: ClassifyOptions,
	first: ReviewStatus | null,
): Verdict {
	if (!status.found || status.sessionId === options.ignoreSessionId) return "other";
	if (!status.finished || !status.outcome) return "waiting";
	if (options.headSha === undefined) return "finished";
	const matches =
		status.outcome === "failed"
			? failedRoundMatches(status, options.headSha, first)
			: shaMatches(status.lastReviewedSha, options.headSha);
	return matches ? "finished" : "other";
}

/** Whether CodePanel holds a review of the waited-for commit that has not started. */
export function queuedFor(status: ReviewStatus, headSha: string | undefined): boolean {
	const queued = status.queued;
	if (!queued) return false;
	return headSha === undefined || shaMatches(queued.headSha, headSha);
}

/**
 * A failed round never moves lastReviewedSha, so it is matched on the head
 * its session fetched. One that failed before reading the PR, or predates
 * the field, falls back to the next best evidence: it was not already over
 * when the wait began.
 */
function failedRoundMatches(status: ReviewStatus, wanted: string, first: ReviewStatus | null) {
	if (status.sessionHeadSha) return shaMatches(status.sessionHeadSha, wanted);
	return status.sessionId !== first?.sessionId || !first?.finished;
}

/** A head CodePanel refused to review, as GET /reviews/status reports it. */
export type RefusedHead = NonNullable<ReviewStatus["refused"]>;

/**
 * The refusal that ends a wait: CodePanel refused the head being waited for
 * (any head when none is named) and no round is running. A server from
 * before the field sends none.
 */
export function refusalFor(status: ReviewStatus, headSha?: string): RefusedHead | null {
	const refused = status.refused ?? null;
	if (!refused || (status.found && !status.finished)) return null;
	if (headSha !== undefined && !shaMatches(refused.sha, headSha)) return null;
	return refused;
}
