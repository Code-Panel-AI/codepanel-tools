/**
 * The agent's way to tell the CodePanel team what got in its way: a confusing
 * error, a missing option, a description that misled it, a call it had to
 * retry. Server instructions and tool errors (run.ts) point here, so the
 * agent hears of it at the moment it is stuck, not only when it reads the
 * tool list. Reports land in the admin Inbox (topic "agent") and, when a
 * channel is set, in Slack or Discord, where the owner can have an agent open
 * the proposed fix (convex/admin/agentReports.ts).
 */
import { z } from "zod";
import { AGENT_FEEDBACK_OUTCOMES } from "../../client/src/client";
import { tool } from "./define";

export const AGENT_FEEDBACK_TOOL = "send_feedback_to_codepanel";

/** Mirror SITE_FEEDBACK_MAX_MESSAGE, AGENT_FEEDBACK_MAX_PROPOSED_FIX and AGENT_FEEDBACK_MAX_TOOL in convex/lib/siteFeedback.ts. */
export const MAX_MESSAGE = 4000;
export const MAX_PROPOSED_FIX = 4000;
export const MAX_TOOL = 80;

export const AGENT_FEEDBACK_TOOLS = [
	tool({
		name: AGENT_FEEDBACK_TOOL,
		title: "Send feedback to the CodePanel team",
		description:
			"Tell the people who build CodePanel what got in your way using CodePanel's own tools, API or docs: an error that did not say how to fix the call, a parameter you had to guess, a tool you could not find, a description that misled you, several tries to do one thing. Use it once a task is done or abandoned, at most once per task, and not when everything went fine; a pull request's findings are rated with rate_finding instead. Say what you were trying to do, what you called, what you expected and what happened; in proposedFix, the change to CodePanel that would have helped, concrete enough to build. Never include secrets, tokens, source code or personal data. Nothing replies.",
		input: {
			message: z
				.string()
				.min(1)
				.max(MAX_MESSAGE)
				.describe(
					"What you were trying to do, what you called, what you expected and what happened instead",
				),
			proposedFix: z
				.string()
				.max(MAX_PROPOSED_FIX)
				.optional()
				.describe(
					"The change to CodePanel that would have helped, e.g. 'list_findings could take a severity filter'",
				),
			tool: z
				.string()
				.max(MAX_TOOL)
				.optional()
				.describe("The tool most involved, e.g. trigger_review"),
			outcome: z
				.enum(AGENT_FEEDBACK_OUTCOMES)
				.optional()
				.describe(
					"How the task ended: gave_up, worked_around (got there another way) or succeeded (after the trouble)",
				),
		},
		writes: true,
		run: (c, a) => c.sendAgentFeedback(a),
	}),
];
