/**
 * The fact each steer sentence rests on, read from payload.resources: which
 * commit it was computed for, when a hold ends and how many rounds are left.
 */
import type { QueuedReview, ReviewResources } from "./resourceTypes";

const SHORT_SHA = 7;
/** At this many automatic rounds left or fewer, the steer says so. */
const FEW_ROUNDS = 2;

export const shortSha = (sha: string | null | undefined): string =>
	sha ? sha.slice(0, SHORT_SHA) : "unknown";

/** "HH:MM:SS UTC" of an ISO time. */
export const clock = (iso: string): string => `${iso.slice(11, 19)} UTC`;

export function queuedFact(queued: QueuedReview): string {
	const when = queued.expectedStartAt
		? `its round starts by ${clock(queued.expectedStartAt)}`
		: "its round starts when the run ahead of it ends";
	return `CodePanel received ${shortSha(queued.headSha)} at ${clock(queued.since)} and ${when}.`;
}

/** " (1 of 5 automatic rounds left)" once the limit is close; empty otherwise. */
export function roundsFact(resources: ReviewResources | undefined): string {
	const rounds = resources?.rounds;
	if (!rounds || rounds.left === null || rounds.left > FEW_ROUNDS) return "";
	if (rounds.left === 0)
		return " (no automatic round left, so a push is judged on your answers, not reviewed)";
	return ` (${rounds.left} of ${rounds.limit} automatic rounds left, so batch every fix into one push)`;
}

/** Whether the head is a commit no finished or running round covers. */
export function unreviewedHead(resources: ReviewResources | undefined): boolean {
	return Boolean(resources?.headSha && !resources.headReviewed && !resources.rounds.running);
}
