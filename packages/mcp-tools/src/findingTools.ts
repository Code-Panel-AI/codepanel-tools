/**
 * The tools that say a finding was right or wrong. Both come from an agent
 * (tools.ts withAgentName fills in its name), so a verdict that a finding is
 * wrong disputes it: the orchestrator checks it against the code first.
 */
import { z } from "zod";
import {
	type CodePanelClient,
	CodePanelError,
	DISMISS_REASONS,
	FEEDBACK_REASONS,
	type ReviewSnapshot,
} from "../../client/src/client";
import { steerAfterDismiss, steerAfterRating } from "../../client/src/steer";
import { ASK_DECISION_TOOL } from "./decisionTools";
import { pr, repo, tool } from "./define";
import { ASK_TOOL } from "./waitTools";

/** Best-effort review read after a write when the server did not include `steer`. */
async function safeReview(
	client: CodePanelClient,
	target?: { repo: string; pr: number },
): Promise<ReviewSnapshot | null> {
	if (!target || typeof client.getReview !== "function") return null;
	try {
		return await client.getReview(target.repo, target.pr);
	} catch {
		return null;
	}
}

function hasSteer(value: unknown): value is { steer: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { steer?: unknown }).steer === "string"
	);
}

const RATE_TOOL = "rate_finding";
/** As many as one /feedback comment takes (MAX_FEEDBACK_LINES in convex/lib/feedbackComment.ts). */
const MAX_BATCH_RATINGS = 50;
const DISMISS_TOOL = "dismiss_finding";
const REOPEN_TOOL = "reopen_finding";

/** Tools whose calls carry the agent's name. */
export const AGENT_TOOLS: ReadonlySet<string> = new Set([
	RATE_TOOL,
	DISMISS_TOOL,
	ASK_TOOL,
	ASK_DECISION_TOOL,
]);

const agent = z
	.string()
	.optional()
	.describe(
		"Your harness, e.g. claude-code (a Claude model id is read as claude-code and kept as the model). Defaults to this MCP client's name",
	);
const note = z.string().max(1000).optional().describe("Why, in a sentence: what you checked");

/** Lenient, as the API is: "false-positive", "fp" and "not-a-bug" all read as false_positive. */
const dismissReason = z
	.string()
	.optional()
	.describe(
		`Why: one of ${DISMISS_REASONS.join(", ")}. false_positive: the problem isn't real; deferred: real, handled outside this pull request. Hyphens and spaces are fine`,
	);
const rateReason = z
	.string()
	.optional()
	.describe(
		`One of ${FEEDBACK_REASONS.join(", ")}. fixed or useful for up; false_positive, wrong_location, not_worth_fixing, duplicate, unclear or other for down; deferred (real, handled outside this pull request) for either. Hyphens are fine`,
	);
const ref = z
	.string()
	.describe('The finding as the review names it, e.g. "F3", or "review" for the whole review');
const finding = z.string().optional().describe("Alias for ref");
const rating = z
	.enum(["up", "down"])
	.optional()
	.describe(
		"up or down. Leave it out when reason settles it: fixed, useful and deferred mean up; false_positive, wrong_location, not_worth_fixing, duplicate and unclear mean down",
	);

const ratingDetails = {
	reason: rateReason,
	note,
	verdict: rateReason.describe("Alias for reason; if both are given they must agree"),
	comment: note.describe("Alias for note; if both are given they must agree"),
};
const batchItem = z.object({ ref: ref.optional(), finding, rating, ...ratingDetails });

const close = z
	.boolean()
	.optional()
	.describe(
		"With ref and reason deferred only: close the finding now instead of only answering it. reopen_finding undoes it",
	);

type CloseCall = Parameters<CodePanelClient["dismissFinding"]>[0] & { repo: string; pr: number };

/** `close: true`: a deferral that closes the finding, which a rating alone does not. */
async function closeDeferred(client: CodePanelClient, call: CloseCall, rating?: "up" | "down") {
	// A down rating means the finding is wrong, which is a dispute, never a quiet close.
	if (call.reason !== "deferred" || !call.ref || call.ref === "review" || rating === "down") {
		throw new CodePanelError(
			400,
			'close takes one finding and reason "deferred", never rating "down", e.g. ref: "F3", reason: "deferred", close: true',
			{ code: "invalid_input" },
		);
	}
	const res = await client.dismissFinding(call);
	if (hasSteer(res)) return res;
	const target = { repo: call.repo, pr: call.pr };
	const review = await safeReview(client, target);
	return { ...res, steer: steerAfterDismiss(res, review, target, "mcp") };
}

export const FINDING_TOOLS = [
	tool({
		name: DISMISS_TOOL,
		title: "Dismiss finding",
		description:
			"Say a finding is wrong or not worth fixing, by repo, pr and ref (F3) or by findingId; the same as rate_finding with a down reason, for when you hold a findingId. From an agent this disputes the finding: it stays open until the orchestrator checks your note against the code and withdraws it (dispute in get_review). Give the reason and a note. deferred (real, handled outside this pull request) is not disputed: it closes the finding. A fixed finding needs no dismissal; the next review closes it.",
		input: {
			repo: repo.optional(),
			pr: pr.optional(),
			ref: z.string().optional().describe('The finding as the review names it, e.g. "F3"'),
			findingId: z
				.string()
				.optional()
				.describe("Finding id, from get_review, instead of repo, pr and ref"),
			reason: dismissReason,
			note,
			agent,
		},
		writes: true,
		idempotent: true,
		run: async (c, a) => {
			const res = await c.dismissFinding(a);
			if (hasSteer(res)) return res;
			const target = a.repo && a.pr ? { repo: a.repo, pr: a.pr } : undefined;
			const review = await safeReview(c, target);
			return { ...res, steer: steerAfterDismiss(res, review, target, "mcp") };
		},
	}),
	tool({
		name: REOPEN_TOOL,
		title: "Reopen finding",
		description:
			'Reopen a dismissed finding. A finding dismissed earlier that a later round reports again stays closed, and get_review lists it under suppressed with who dismissed it, why and when; reopen it here when it is real after all. The same goes for a suppressed entry with reason already_fixed (a fixed finding reported again). Name it by findingId, or by repo, pr and ref ("F3"). Reopening one that is neither changes nothing (reopened: false).',
		input: {
			findingId: z.string().optional().describe("Finding id, from get_review"),
			repo: repo.optional(),
			pr: pr.optional(),
			ref: z.string().optional().describe('The finding as the review names it, e.g. "F3"'),
		},
		writes: true,
		idempotent: true,
		run: (c, a) => c.reopenFinding(a),
	}),
	tool({
		name: RATE_TOOL,
		title: "Rate finding",
		description:
			"Say whether a review finding was right, so the reviewers improve; use it for each finding you acted on or checked. up when it was a real problem (reason fixed, useful or deferred), down when it was wrong (false_positive, wrong_location, not_worth_fixing, duplicate, unclear, other), with a one-sentence note saying why; rating can be left out when the reason settles it. Name one finding with ref (F3, or review for the whole review), or up to 50 with ratings; each item succeeds or fails on its own (ok, error, code). A down rating with false_positive, wrong_location, not_worth_fixing or duplicate disputes the finding: the orchestrator checks the note against the code, usually within minutes, and withdraws, revises or upholds it (dispute in get_review). Name the code the note rests on as path:line; dispute.needs on a ruling lists what it was not shown, and disputing once more with it is judged again; an upheld one needs fixed or deferred. A deferred rating answers the finding and leaves it open; add close: true to close it. Rating again replaces your earlier rating. The gate stays blocked until every gated finding is answered by a verdict.",
		input: {
			repo,
			pr,
			ref: ref.optional().describe(`${ref.description}. Required unless ratings is given`),
			finding,
			rating,
			...ratingDetails,
			ratings: z
				.array(batchItem)
				.min(1)
				.max(MAX_BATCH_RATINGS)
				.optional()
				.describe("Several ratings in one call, instead of ref and rating"),
			close,
			agent,
		},
		writes: true,
		idempotent: true,
		run: async (c, { ratings, ref, finding: alias, rating: verdict, close, ...a }) => {
			const target = { repo: a.repo, pr: a.pr };
			const one = ref ?? alias;
			if (ratings) {
				if (
					[one, verdict, close || undefined, a.reason, a.note, a.verdict, a.comment].some(
						(value) => value !== undefined,
					)
				) {
					throw new CodePanelError(
						400,
						"with ratings, put targets and rating details inside each item",
						{ code: "invalid_input" },
					);
				}
				const items = ratings.map(({ finding: itemAlias, ...item }) => ({
					...item,
					ref: item.ref ?? itemAlias,
				}));
				const res = await c.rateMany({ repo: a.repo, pr: a.pr, agent: a.agent, ratings: items });
				if (hasSteer(res)) return res;
				const review = await safeReview(c, target);
				return { ...res, steer: steerAfterRating(res, review, target, "mcp") };
			}
			if (!one) {
				throw new CodePanelError(
					400,
					'ref is missing: name the finding, e.g. ref: "F3" (or pass ratings for several)',
					{ code: "invalid_input" },
				);
			}
			if (close) {
				const { reason = a.verdict, note = a.comment } = a;
				const call = { repo: a.repo, pr: a.pr, ref: one, reason, note, agent: a.agent };
				return closeDeferred(c, call, verdict);
			}
			const res = await c.rate({ ...a, ref: one, rating: verdict });
			if (hasSteer(res)) return res;
			const review = await safeReview(c, target);
			return { ...res, steer: steerAfterRating(res, review, target, "mcp") };
		},
	}),
];
