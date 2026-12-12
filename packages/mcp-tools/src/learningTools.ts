/**
 * Tools for a repository's learnings: short facts the orchestrator checks
 * against the code when a pull request touches their scope. An agent's own
 * learning waits for a person or another identity on another pull request
 * before it applies, so an author agent never loosens its own review.
 */
import { z } from "zod";
import { FEEDBACK_REASONS } from "../../client/src/client";
import { pr, repo, tool } from "./define";

export const ADD_LEARNING_TOOL = "add_learning";
export const RATE_LEARNING_TOOL = "rate_learning";

const agent = z
	.string()
	.optional()
	.describe("Your name, e.g. claude-code. Defaults to this MCP client's name");

export const LEARNING_TOOLS = [
	tool({
		name: "list_learnings",
		title: "List learnings",
		description:
			"A repository's learnings, highest ref first: ref (L3), text, scope (a path prefix; empty for the whole repository), mode (observe or enforce), modePinned, observed (hits and verified PRs), and state. New learnings start in observe mode, logging hits without dropping findings until observed hits on two PRs are independently verified, and retire after 90 days with no hits. A learning the code contradicts is turned off with rate_learning down.",
		input: { repo },
		writes: false,
		run: (c, a) => c.listLearnings(a.repo),
	}),
	tool({
		name: ADD_LEARNING_TOOL,
		title: "Add learning",
		description:
			'Record a learning: one short fact about this repository that would stop reviewers from repeating a wrong finding, e.g. "In convex/reviews/, renew() extends the lease before any write". Starts in observe mode (logging hypothetical hits without altering findings) until independently verified across two pull requests, and never applies to the PR it came from. Same as commenting /remember on the PR. Returns its ref.',
		input: {
			repo,
			text: z.string().min(1).max(500).describe("The fact, specific enough to check against code"),
			scope: z.string().optional().describe("Path prefix it holds under, e.g. convex/reviews/"),
			pr: pr
				.optional()
				.describe(
					"The pull request this came from. An agent's learning without one can never count toward activation",
				),
			agent,
		},
		writes: true,
		run: (c, a) => c.addLearning(a),
	}),
	tool({
		name: RATE_LEARNING_TOOL,
		title: "Rate learning",
		description:
			"Confirm (up), turn off (down), or pin/set mode (observe|enforce) on a learning by its ref, e.g. L3. Any down turns it off at once; give a reason and a one-sentence note saying what in the code contradicts it. Pass mode='observe' with pin=true to keep a rule in observe mode (agents cannot promote directly to enforce).",
		input: {
			repo,
			ref: z
				.string()
				.regex(/^[Ll]\d+$/)
				.describe('The learning, e.g. "L3"'),
			rating: z.enum(["up", "down"]).optional(),
			mode: z
				.enum(["observe", "enforce"])
				.optional()
				.describe("Pin/set mode (`observe` keeps logging without enforcing)"),
			pin: z
				.boolean()
				.optional()
				.describe("When setting mode, lock out auto-promotion (default true)"),
			reason: z
				.string()
				.optional()
				.describe(`One of ${FEEDBACK_REASONS.join(", ")}; hyphens are fine`),
			note: z.string().max(1000).optional().describe("Why, in a sentence: what you checked"),
			pr: pr
				.optional()
				.describe(
					"The pull request you are working on. An agent's up without one never counts toward activation",
				),
			agent,
		},
		writes: true,
		idempotent: true,
		run: async (c, a) => {
			if (!a.rating && !a.mode) {
				throw new Error("Provide `rating` (up|down), `mode` (observe|enforce), or both.");
			}
			const rated = a.rating
				? await c.rateLearning({
						repo: a.repo,
						ref: a.ref,
						rating: a.rating,
						reason: a.reason,
						note: a.note,
						pr: a.pr,
						agent: a.agent,
					})
				: undefined;
			const modeSet = a.mode
				? await c.setLearningMode({
						repo: a.repo,
						ref: a.ref,
						mode: a.mode,
						pin: a.pin,
						reason: a.note ?? a.reason,
					})
				: undefined;
			return { ...(rated ?? {}), ...(modeSet ?? {}) };
		},
	}),
];
