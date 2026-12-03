/**
 * MCP tools for CodePanel's Decision Maker:
 * - ask_decision: ask CodePanel to analyze a question/options against a repository
 * - list_decisions: list past decisions for a repository or account
 * - get_decision: fetch a decision by id or repo + ref (D4)
 * - override_decision: override a decision and optionally promote it to a repo learning
 */
import { z } from "zod";
import { repo, tool } from "./define";

export const ASK_DECISION_TOOL = "ask_decision";

const DEPTHS = ["auto", "fast", "panel"] as const;
const REVERSIBILITIES = ["easy", "moderate", "hard"] as const;
const STATUSES = ["pending", "decided", "escalated", "overridden", "failed"] as const;

export const DECISION_TOOLS = [
	tool({
		name: ASK_DECISION_TOOL,
		title: "Ask CodePanel for a decision",
		description:
			"Ask CodePanel to analyze a technical or design question against a connected repository (its rules, learnings, prior decisions, and code) and return a structured decision. Use it when the user wants a question settled without waiting for a person. Uses a 3-tier cascade: Tier 0 matches recent repository decisions immediately; Tier 1 runs a cross-family model with repo context and optional file reads; Tier 2 escalates to a multi-model panel on low-confidence, hard-to-reverse, high-stakes paths, or when depth is panel. Returns status (decided|escalated|pending|failed), decision, chosenOption, rationale, citations, alternatives, confidence, reversibility, decidedBy, and nextAction (proceed|wait_for_human|wait|revise_and_reask). Pass decisionId to keep waiting on a pending decision without asking again.",
		input: {
			repo: repo.optional().describe("Repository as owner/name. Required unless decisionId is set"),
			question: z
				.string()
				.min(1)
				.max(4000)
				.optional()
				.describe("The question to decide. Required unless decisionId is set"),
			decisionId: z
				.string()
				.optional()
				.describe("Id of a pending decision to poll instead of creating a new one"),
			options: z
				.array(z.string().min(1).max(400))
				.max(8)
				.optional()
				.describe("Concrete candidate options you are choosing between"),
			context: z
				.string()
				.max(8000)
				.optional()
				.describe("Additional context, constraints, or tradeoffs"),
			files: z
				.array(z.string().min(1))
				.max(10)
				.optional()
				.describe("Repository-relative file paths relevant to the question"),
			gitRef: z.string().optional().describe("Branch or commit SHA to read files from"),
			depth: z
				.enum(DEPTHS)
				.optional()
				.describe(
					"auto (default: cascade), fast (single model), or panel (multi-model deliberation)",
				),
			reversibility: z
				.enum(REVERSIBILITIES)
				.optional()
				.describe("How easy the decision is to reverse: easy, moderate, or hard"),
			agent: z
				.string()
				.optional()
				.describe("Your agent/harness name, used for cross-family model selection"),
			wait: z
				.boolean()
				.optional()
				.describe("Wait up to 25s for the decision (default true); false returns immediately"),
		},
		writes: true,
		run: (c, a) => {
			if (a.decisionId) {
				return c.request("GET", "/decisions/get", { id: a.decisionId });
			}
			if (!a.repo || !a.question) {
				throw new Error("Pass repo and question, or decisionId to poll a pending decision");
			}
			return c.request("POST", "/decisions/ask", {
				repo: a.repo,
				question: a.question,
				options: a.options,
				context: a.context,
				files: a.files,
				gitRef: a.gitRef,
				depth: a.depth,
				reversibility: a.reversibility,
				agent: a.agent,
				wait: a.wait,
			});
		},
	}),
	tool({
		name: "list_decisions",
		title: "List decisions",
		description:
			"List decisions CodePanel has made or escalated for a repository (or across all repositories), newest first. Filter by status (pending|decided|escalated|overridden|failed).",
		input: {
			repo: repo.optional(),
			status: z.enum(STATUSES).optional(),
			limit: z.number().int().min(1).max(100).optional(),
		},
		writes: false,
		run: (c, a) => c.request("GET", "/decisions", a),
	}),
	tool({
		name: "get_decision",
		title: "Get decision",
		description:
			'Fetch one decision by its id, or by repo and ref (e.g. "D4"). Returns the decision, rationale, citations, panel votes, and override state.',
		input: {
			id: z.string().optional().describe("Decision id"),
			repo: repo.optional().describe("Repository as owner/name (with ref)"),
			ref: z.string().optional().describe('Short decision ref such as "D4" (with repo)'),
		},
		writes: false,
		run: (c, a) => c.request("GET", "/decisions/get", a),
	}),
	tool({
		name: "override_decision",
		title: "Override decision",
		description:
			"Override a CodePanel decision (or answer an escalated one) with the authoritative choice, and optionally promote it into a repository learning so future reviews and decisions follow it automatically.",
		input: {
			id: z.string().optional().describe("Decision id"),
			repo: repo.optional().describe("Repository as owner/name (with ref)"),
			ref: z.string().optional().describe('Short decision ref such as "D4" (with repo)'),
			decision: z.string().min(1).max(4000).describe("The authoritative decision to record"),
			reason: z.string().max(1000).optional().describe("Why this choice is preferred"),
			promoteToLearning: z
				.boolean()
				.optional()
				.describe("Also save this override as an active repository learning"),
			agent: z.string().optional(),
		},
		writes: true,
		run: (c, a) => c.request("POST", "/decisions/override", a),
	}),
];
