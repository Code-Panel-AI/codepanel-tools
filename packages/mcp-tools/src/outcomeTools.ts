/**
 * Post-merge outcomes (HX-11 Phase 1): incidents, reverts, fix-forwards,
 * canary blocks, and deploy rollbacks tied to a repository and optional PR.
 */
import { z } from "zod";
import { OUTCOME_KINDS } from "../../client/src/reviewLiterals";
import { repo, tool } from "./define";

export const RECORD_OUTCOME_TOOL = "record_outcome";
export const MARK_OUTCOME_TOOL = "mark_outcome";
export const OUTCOME_WRITE_TOOLS = [RECORD_OUTCOME_TOOL, MARK_OUTCOME_TOOL];

export const OUTCOME_TOOLS = [
	tool({
		name: "list_outcomes",
		title: "List post-merge outcomes",
		description:
			"List post-merge outcomes recorded for a repository over the last days (default 30, at most 90): incidents, reverts, fix-forwards, canary blocks, and deploy rollbacks. Returns counts (total, invalid, byKind) and rows keyed by ref (O3), optionally filtered by kind or including invalidated rows.",
		input: {
			repo,
			days: z.number().int().min(1).max(90).optional().describe("Window in days, default 30"),
			kind: z.enum(OUTCOME_KINDS).optional().describe("Filter by outcome kind"),
			includeInvalid: z
				.boolean()
				.optional()
				.describe("Include outcomes marked invalid (default false)"),
		},
		writes: false,
		run: (c, a) => c.listOutcomes(a),
	}),
	tool({
		name: RECORD_OUTCOME_TOOL,
		title: "Record post-merge outcome",
		description:
			"Record an empirical post-merge outcome (incident, revert, fix_forward, canary_block, deploy_rollback) for a repository and optional PR number or commit SHA. Pass externalId for idempotent deduplication across retries.",
		input: {
			repo,
			kind: z.enum(OUTCOME_KINDS).describe("Outcome kind"),
			title: z.string().min(1).max(200).describe("Short summary of what happened"),
			prNumber: z
				.number()
				.int()
				.positive()
				.optional()
				.describe("Pull request number that caused or relates to it"),
			commitSha: z
				.string()
				.max(120)
				.optional()
				.describe("Commit SHA (merge, revert, or fix-forward commit)"),
			occurredAt: z
				.number()
				.positive()
				.optional()
				.describe("Epoch ms when it happened (defaults to now)"),
			externalId: z
				.string()
				.max(120)
				.optional()
				.describe("External idempotency key to prevent duplicates"),
			url: z.string().max(500).optional().describe("Incident, runbook, or commit URL"),
			note: z.string().max(500).optional().describe("Context or root cause summary"),
			agent: z
				.string()
				.optional()
				.describe("Your name, e.g. claude-code. Defaults to this MCP client's name"),
		},
		writes: true,
		run: (c, a) => c.recordOutcome({ ...a, source: "mcp" }),
	}),
	tool({
		name: MARK_OUTCOME_TOOL,
		title: "Mark post-merge outcome invalid",
		description:
			"Mark a recorded outcome invalid by its ref (e.g. O3 from list_outcomes) when it was unrelated noise, or pass invalid: false to restore it. Invalid outcomes stay stored and are excluded from counts and DevEx revert rates.",
		input: {
			repo,
			ref: z
				.string()
				.regex(/^[Oo]\d+$/)
				.describe('The outcome ref, e.g. "O3"'),
			invalid: z
				.boolean()
				.optional()
				.describe("true (default) marks it invalid; false restores it"),
			note: z.string().max(500).optional().describe("Why it is invalid or restored"),
			agent: z
				.string()
				.optional()
				.describe("Your name, e.g. claude-code. Defaults to this MCP client's name"),
		},
		writes: true,
		run: (c, a) => c.markOutcome(a),
	}),
];
