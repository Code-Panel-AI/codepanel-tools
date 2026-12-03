/**
 * Tools that wait for a review, so an agent makes one call instead of
 * polling list_sessions and get_review.
 */
import { z } from "zod";
import { askAndWait, DEFAULT_ASK_TIMEOUT_MS } from "../../client/src/ask";
import { CodePanelError, type ReviewSnapshot } from "../../client/src/client";
import { steerFromReview, steerFromWait } from "../../client/src/steer";
import { DEFAULT_WAIT_TIMEOUT_MS, type WaitOptions, waitForReview } from "../../client/src/wait";
import { waitForDisputes } from "../../client/src/waitDisputes";
import { LONG_TOOL_WAIT_CAP_MS, TOOL_WAIT_CAP_MS } from "../../client/src/waitMessages";
import { pr, repo, type ToolContext, tool } from "./define";
import { compactWaitResult, DETAIL_DESCRIPTION } from "./reviewView";

const MS = 1000;
const MAX_TIMEOUT_SECONDS = 600;
const CAP_SECONDS = TOOL_WAIT_CAP_MS / MS;
const LONG_CAP_MINUTES = LONG_TOOL_WAIT_CAP_MS / (60 * MS);

export const timeoutSeconds = z
	.number()
	.int()
	.positive()
	.max(MAX_TIMEOUT_SECONDS)
	.optional()
	.describe(
		`Seconds to wait (max ${MAX_TIMEOUT_SECONDS}). One call returns within about ${CAP_SECONDS} seconds whatever you pass (up to ${LONG_CAP_MINUTES} minutes in Claude Code), before the usual 60-second client limit; on status timeout the review is still running and wait_for_review resumes the wait. Pass less only if your client cancels tool calls sooner.`,
	);

/** The timeout a call asked for, or the default, held to what its host allows. */
function boundedTimeout(
	context: ToolContext | undefined,
	seconds: number | undefined,
	fallbackMs: number,
): number {
	const asked = seconds === undefined ? fallbackMs : seconds * MS;
	return context?.maxWaitMs === undefined ? asked : Math.min(asked, context.maxWaitMs);
}

/** Wait options for a tool call: its cancellation, a progress ping per poll, and the timeout. */
export function waitOptions(context: ToolContext | undefined, seconds?: number): WaitOptions {
	return {
		signal: context?.signal,
		sleep: context?.sleep,
		now: context?.now,
		timeoutMs: boundedTimeout(context, seconds, DEFAULT_WAIT_TIMEOUT_MS),
		onPoll: (status) => context?.progress?.(status.activity ?? status.status ?? "waiting"),
	};
}

export const ASK_TOOL = "ask_reviewer";

export const WAIT_TOOLS = [
	tool({
		name: ASK_TOOL,
		title: "Ask reviewer",
		description:
			"Ask the review's orchestrator a question about the pull request's review or one of its findings (pass ref, e.g. F3), and wait for the answer. Use it before disputing a finding you do not understand. Never starts a review; counts toward the account's monthly budget (and the repository's cap) and is limited per pull request. If the answer concedes the finding is wrong, the finding is withdrawn (concedes: true). Status pending means it ran out of time: call again with questionId set to its id to keep waiting, which asks nothing new.",
		input: {
			repo,
			pr,
			question: z
				.string()
				.min(1)
				.max(2000)
				.optional()
				.describe("The question, in a sentence or two. Required unless questionId is set"),
			questionId: z
				.string()
				.optional()
				.describe("The id of a question that came back pending: wait for its answer instead"),
			ref: z.string().optional().describe("The finding asked about, e.g. F3"),
			agent: z
				.string()
				.optional()
				.describe("Your name, e.g. claude-code. Defaults to this MCP client's name"),
			timeoutSeconds: z
				.number()
				.int()
				.positive()
				.max(MAX_TIMEOUT_SECONDS)
				.optional()
				.describe(
					`Give up waiting after this many seconds (default ${DEFAULT_ASK_TIMEOUT_MS / MS}). Each call ends within about ${CAP_SECONDS} seconds; a pending answer comes back with a questionId to keep waiting with.`,
				),
		},
		writes: true,
		run: (c, a, context) => {
			const { timeoutSeconds: seconds, questionId, question, ...args } = a;
			const options = {
				signal: context?.signal,
				timeoutMs: boundedTimeout(context, seconds, DEFAULT_ASK_TIMEOUT_MS),
			};
			if (questionId) return askAndWait(c, { questionId }, options);
			if (!question) throw new Error("Pass a question, or the questionId of a pending one");
			return askAndWait(c, { ...args, question }, options);
		},
	}),
	tool({
		name: "wait_for_review",
		title: "Wait for review",
		description: `Wait until the pull request's review round and any pending disputes reach a verdict, then return the review with \`steer\`, CodePanel's suggested next step. Pass \`headSha\` after pushing so an earlier commit's review does not count. One call blocks up to about ${CAP_SECONDS} seconds (${LONG_CAP_MINUTES} minutes in Claude Code); \`status: timeout\` means the round is still running, and calling it again resumes the wait.`,
		input: {
			repo,
			pr,
			timeoutSeconds,
			headSha: z
				.string()
				.regex(/^[0-9a-f]{7,40}$/i)
				.optional()
				.describe(
					"After pushing, the commit to wait for (git rev-parse HEAD). Without it, the latest finished review counts.",
				),
			disputes: z
				.boolean()
				.optional()
				.describe(
					"Wait only for pending disputes (optional; wait_for_review already waits for pending disputes automatically).",
				),
			detail: z.boolean().optional().describe(DETAIL_DESCRIPTION),
		},
		writes: false,
		run: async (c, a, context) => {
			const target = { repo: a.repo, pr: a.pr };
			const options = waitOptions(context, a.timeoutSeconds);
			if (a.disputes && a.headSha !== undefined) {
				throw new CodePanelError(
					400,
					"disputes waits for disputes, not a commit's review: leave out headSha, or call again without disputes",
					{ code: "invalid_input" },
				);
			}
			const result = a.disputes
				? await waitForDisputes(c, target, options)
				: await waitForReview(c, target, { ...options, headSha: a.headSha });
			const shaped = a.detail ? result : compactWaitResult(result);
			const steer = steerFromWait(result, target, "mcp");
			if (typeof shaped !== "object" || shaped === null) return shaped;
			const out = shaped as Record<string, unknown>;
			if (typeof out.review === "object" && out.review !== null) {
				const reviewSteer = steerFromReview(
					(result as { review: ReviewSnapshot }).review,
					target,
					"mcp",
				);
				return {
					...out,
					review: { ...(out.review as Record<string, unknown>), steer: reviewSteer },
					steer,
				};
			}
			return { ...out, steer };
		},
	}),
];
