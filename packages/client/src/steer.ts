/**
 * Just-in-time steering for coding agents: one fact and one next step,
 * written by code in two sentences or less, at the moment of each tool or
 * CLI call. Never grants authority or widens scope.
 */
import type {
	DismissResult,
	HandoffResult,
	RateManyResult,
	RatingResult,
	ReviewSnapshot,
	RoundsResult,
	TriggerResult,
} from "./client";
import { clock, queuedFact, roundsFact, shortSha, unreviewedHead } from "./steerFacts";
import type { WaitResult } from "./wait";
import type { DisputeWaitResult } from "./waitDisputes";
import type { WaitSurface } from "./waitMessages";

export interface SteerTarget {
	repo: string;
	pr: number;
}

const SHORT_SHA = 7;

const prLabel = (target?: SteerTarget): string => (target ? `PR #${target.pr}` : "This PR");

function waitCmd(target?: SteerTarget, surface: WaitSurface = "mcp", sha?: string | null): string {
	const short = sha ? sha.slice(0, SHORT_SHA) : undefined;
	if (surface === "cli") {
		const who = target ? `${target.repo}#${target.pr}` : "<repo>#<pr>";
		return `codepanel review ${who} --wait${short ? ` --sha ${short}` : ""}`;
	}
	if (target && short) {
		return `wait(repo: "${target.repo}", pr: ${target.pr}, headSha: "${short}")`;
	}
	if (target) return `wait(repo: "${target.repo}", pr: ${target.pr})`;
	return "wait with the repo and pr";
}

function triggerCmd(target?: SteerTarget, surface: WaitSurface = "mcp"): string {
	if (surface === "cli") {
		const who = target ? `${target.repo}#${target.pr}` : "<repo>#<pr>";
		return `codepanel review ${who} --trigger --wait`;
	}
	return "trigger_review(wait: true)";
}

function moreRoundCmd(target?: SteerTarget, surface: WaitSurface = "mcp"): string {
	if (surface === "cli") {
		const who = target ? `${target.repo}#${target.pr}` : "<repo>#<pr>";
		return `codepanel rounds ${who} +1`;
	}
	return 'set_review_rounds "+1"';
}

function rateCmd(surface: WaitSurface = "mcp"): string {
	return surface === "cli" ? "codepanel feedback" : "rate_finding";
}

function refList(refs: readonly string[]): string {
	if (refs.length === 0) return "the open findings";
	return refs.length <= 4
		? refs.join(", ")
		: `${refs.slice(0, 4).join(", ")} (+${refs.length - 4})`;
}

/** One fact + one next step derived from a review snapshot's gate and nextAction. */
export function steerFromReview(
	review: ReviewSnapshot,
	target?: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	const pr = prLabel(target);
	if (!review.found) {
		return `No review exists yet for ${pr}. Run ${triggerCmd(target, surface)} if auto-review did not start.`;
	}
	const next = review.payload?.nextAction;
	const state = review.payload?.pullRequest?.state;
	if (state === "merged" || state === "closed") {
		return `${pr} is ${state}. Nothing more to do.`;
	}
	if (!next) {
		if (!review.gate.blocking)
			return `${pr} passes the review gate. Stop pushing and proceed to merge.`;
		return `${refList(review.gate.unanswered)} block ${pr}. Fix them and push once, or answer with ${rateCmd(surface)}.`;
	}
	const resources = review.payload?.resources;
	if (resources?.queued && next.action === "wait") {
		return `${queuedFact(resources.queued)} Call ${waitCmd(target, surface, resources.queued.headSha)} before acting on this review.`;
	}
	const refs = refList(next.refs);
	switch (next.action) {
		case "done":
			if (unreviewedHead(resources)) {
				if (review.payload?.nextRound === "cap-reached") {
					return `Nothing blocks ${pr}. Head ${shortSha(resources?.headSha)} was not reviewed because the round limit is reached, and it passes on your answers: merge, or call ${moreRoundCmd(target, surface)} for a paid round if that commit needs one.`;
				}
				return `Nothing blocks ${pr}, but head ${shortSha(resources?.headSha)} was not reviewed (last reviewed ${shortSha(resources?.reviewedSha)}, ${resources?.rounds.done} rounds done). Run ${triggerCmd(target, surface)} if that commit changes behavior, else merge.`;
			}
			return review.payload?.nextRound === "will-run-on-push"
				? `${pr} is green with no blockers. Stop pushing unless behavior changes, since a push starts a new round.`
				: `${pr} is green with no blockers. Proceed to merge.`;
		case "wait": {
			const hasDisputes = next.refs.length > 0;
			if (hasDisputes) {
				const by = resources?.settlesBy.disputes;
				const fact = by ? ` and count by ${clock(by)} whatever the answer` : "";
				return `Disputes on ${refs} are with the orchestrator${fact}. Call ${waitCmd(target, surface)}; a push or a second dispute does not speed them.`;
			}
			return `A review round is running on ${pr}. Call ${waitCmd(target, surface)} and do not push while it runs.`;
		}
		case "fix": {
			const settling = review.gate.settling ?? [];
			if (settling.length > 0 && review.gate.unanswered.length === 0) {
				const by = resources?.settlesBy.fixes;
				const fact = by ? `, and count at ${clock(by)} if nothing newer arrives` : "";
				const sha = shortSha(resources?.headSha ?? review.headSha);
				return `${refList(settling)} ${settling.length === 1 ? "is" : "are"} rated fixed on ${sha}, the newest commit CodePanel has${fact}. If you already pushed past ${sha}, call ${waitCmd(target, surface)} with its headSha; if not, push now.`;
			}
			const after =
				review.payload?.nextRound === "disabled"
					? `push once, then run ${triggerCmd(target, surface)}`
					: "push once";
			const one = next.refs.length === 1;
			return `${refs} block${one ? "s" : ""} ${pr} at ${shortSha(resources?.headSha ?? review.headSha)}${roundsFact(resources)}. Fix ${one ? "it" : "them"} and ${after}, or dispute with ${rateCmd(surface)}.`;
		}
		case "rate":
			return `Nothing blocks ${pr}; ${refs} are open to rate. Call ${rateCmd(surface)} without pushing for suggestions alone.`;
		case "trigger":
			return next.refs.length > 0
				? `${refs} need one confirming round past the limit. Run ${triggerCmd(target, surface)}.`
				: `The head commit of ${pr} is unreviewed. Run ${triggerCmd(target, surface)}.`;
		case "reconsider": {
			const more = surface === "cli" ? "codepanel rounds" : "set_review_rounds";
			return `${refs} still block ${pr} at the round limit, so automatic rounds are paused. Rethink the approach, then ${more} "+1" for one more round or "stop", and answer each finding.`;
		}
		case "escalate":
			return `${refs} require a human decision. Report them to your user and stop — do not push or dispute.`;
		case "review_locally":
			return `CodePanel skipped this head. Run ${surface === "cli" ? "codepanel review --local" : "get_review_brief + submit_local_review"} in a fresh subagent and carry on.`;
		case "stop":
			return `The last round on ${pr} could not finish. Report the error instead of triggering again in a loop.`;
	}
}

function isBatchResult(r: RatingResult | RateManyResult): r is RateManyResult {
	return "results" in r && Array.isArray(r.results);
}

/** One fact + one next step right after rate_finding / codepanel feedback. */
export function steerAfterRating(
	result: RatingResult | RateManyResult,
	review?: ReviewSnapshot | null,
	target?: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	if (isBatchResult(result)) {
		if (result.failed > 0) {
			return `${result.failed} rating(s) failed in the batch. Fix those refs and re-send them with ${rateCmd(surface)}.`;
		}
		const unjudged = result.results.flatMap((item) =>
			item.ok && item.dispute?.next ? [`${item.ref ?? item.target}: ${item.dispute.next}`] : [],
		);
		const pending = result.results.filter((item) => item.ok && item.dispute?.status === "pending");
		if (unjudged.length > 0) {
			const wait =
				pending.length > 0
					? [`${pending.length} other dispute(s) are pending: call ${waitCmd(target, surface)}.`]
					: [];
			return [...unjudged, ...wait].join(" ");
		}
		if (review) return steerFromReview(review, target, surface);
		if (pending.length > 0) {
			return `Opened ${pending.length} dispute(s); the orchestrator decides shortly. Call ${waitCmd(target, surface)} instead of pushing.`;
		}
		return `Recorded ${result.results.length} rating(s). Check ${surface === "cli" ? "codepanel review" : "get_review"} if any blockers remain.`;
	}
	const notice =
		"notice" in result && typeof result.notice === "string" ? result.notice : undefined;
	if (notice?.includes("neither answers nor disputes")) {
		return `${result.target} was rated down without a verdict, so it still blocks. Re-rate with reason false_positive, wrong_location, not_worth_fixing, or duplicate and cite file:line.`;
	}
	if (result.dispute?.next) return `${result.target}: ${result.dispute.next}`;
	if (review) return steerFromReview(review, target, surface);
	if (result.dispute?.status === "pending") {
		return `Dispute opened on ${result.target}; the orchestrator decides shortly. Call ${waitCmd(target, surface)} instead of pushing or re-disputing.`;
	}
	return `Rated ${result.target} ${result.rating}. Proceed once no gated findings remain.`;
}

/** One fact + one next step right after dismiss_finding / codepanel findings dismiss. */
export function steerAfterDismiss(
	result: DismissResult,
	review?: ReviewSnapshot | null,
	target?: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	if (result.dispute?.next) return result.dispute.next;
	if (review) return steerFromReview(review, target, surface);
	if (result.dispute?.status === "pending") {
		return `Dismissal opened a dispute; the orchestrator checks it shortly. Call ${waitCmd(target, surface)} instead of pushing or disputing again.`;
	}
	return "Finding dismissed. Stop pushing once no blockers remain.";
}

/** Forward-pointing steer after trigger_review / codepanel review --trigger. */
export function steerAfterTrigger(
	result: TriggerResult,
	target: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	const fact = result.queued
		? `Review queued behind an active ${result.queuedBehind === "dispute" ? "dispute run" : "round"} on PR #${target.pr}.`
		: `Review started on PR #${target.pr}.`;
	return `${fact} Call ${waitCmd(target, surface, result.knownHeadSha)} to wait for the verdict.`;
}

/** Forward-pointing steer after submit_handoff / codepanel handoff. */
export function steerAfterHandoff(
	result: HandoffResult,
	target: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	const sha = result.headSha?.slice(0, SHORT_SHA);
	const fact = sha ? `Handoff saved for ${sha}.` : `Handoff saved for PR #${target.pr}.`;
	return `${fact} Call ${waitCmd(target, surface, result.headSha)} once pushed so reviewers use it.`;
}

/** Forward-pointing steer after set_review_rounds / codepanel rounds. */
export function steerAfterRounds(
	result: RoundsResult,
	target: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	if (result.reviewQueued) {
		return `Round limit updated and a review is queued for PR #${target.pr}. Call ${waitCmd(target, surface)}.`;
	}
	const read = surface === "cli" ? `codepanel review ${target.repo}#${target.pr}` : "get_review";
	const cap = result.limit === null ? "no limit" : `${result.completed} of ${result.limit}`;
	if (result.limit !== null && result.completed >= result.limit && !result.running) {
		return `Round limit updated (${cap}): no automatic round is left, so a push is not reviewed. Call ${read} and answer what is posted.`;
	}
	return `Round limit updated (${cap}). Call ${read} to check current blockers.`;
}

/** One fact + one next step for any wait_for_review outcome. */
export function steerFromWait(
	result: WaitResult | DisputeWaitResult,
	target: SteerTarget,
	surface: WaitSurface = "mcp",
): string {
	switch (result.status) {
		case "finished":
		case "settled":
			return steerFromReview(result.review, target, surface);
		case "timeout":
			if (!("disputes" in result) && result.session?.queued) {
				return `${queuedFact(result.session.queued)} Call ${waitCmd(target, surface, result.session.queued.headSha)} again; no trigger is needed.`;
			}
			if ("disputes" in result) {
				return `${result.disputes.pending} dispute(s) are still settling. Call ${waitCmd(target, surface)} again — do not push or re-dispute.`;
			}
			return result.running
				? `The review on PR #${target.pr} is still running. Call ${waitCmd(target, surface)} again and do not push.`
				: `No review has started yet for PR #${target.pr}. Call ${waitCmd(target, surface)} again, or run ${triggerCmd(target, surface)}.`;
		case "no_review":
			return `No review started in time for PR #${target.pr}. Run ${triggerCmd(target, surface)} or verify the push reached GitHub.`;
		case "refused":
			if (result.refused.reason === "round_limit") {
				const more = surface === "cli" ? "codepanel rounds" : "set_review_rounds";
				return `No round is coming for ${result.refused.sha.slice(0, SHORT_SHA)}: PR #${target.pr} used its automatic rounds. Answer the findings already posted, or ${more} "+1" for one more.`;
			}
			return `CodePanel skipped ${result.refused.sha.slice(0, SHORT_SHA)} (${result.refused.reason}). Run ${surface === "cli" ? "codepanel review --local" : "get_review_brief + submit_local_review"} and carry on.`;
		case "aborted":
			return `Stopped waiting on PR #${target.pr}.`;
	}
}
