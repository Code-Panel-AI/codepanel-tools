/**
 * What a repository's reviews missed: lines a reviewed pull request added
 * that a later fix or revert commit changed, with no finding near them. The
 * daily scan records them on its own; these read them and correct it.
 */
import { z } from "zod";
import { repo, tool } from "./define";

export const MARK_ESCAPE_TOOL = "mark_escape";

export const ESCAPE_TOOLS = [
	tool({
		name: "list_escapes",
		title: "List review escapes",
		description:
			"What a repository's reviews missed over the last days (default 30, at most 90): lines a CodePanel-reviewed pull request added that a default-branch commit fixed or reverted within 14 days of its merge, with no finding of that pull request within 3 lines (placed by blame). Each row: ref (E3), prNumber, round, reviewedSha, path, startLine and endLine, insertionOnly (weaker evidence), fixes and notEscape (marked by someone; listed, not counted). rate gives escapes per 100 reviewed pull requests merged in the window, with stillInWindow; rate.unavailable says why when it cannot be worked out and gives the cached 30-day rate. scan is the daily job's last run. mark_escape marks a false one. Measurement only: no review reads these yet.",
		input: {
			repo,
			days: z.number().int().min(1).max(90).optional().describe("Window in days, default 30"),
		},
		writes: false,
		run: (c, a) => c.listEscapes(a.repo, a.days),
	}),
	tool({
		name: MARK_ESCAPE_TOOL,
		title: "Mark escape",
		description:
			"Mark an escape as not an escape by its ref, e.g. E3 from list_escapes, when the fixing commit did not fix a defect in those lines (a rename, a follow-up feature worded as a fix). The row is kept, records who marked it, and is never counted. notEscape false takes the mark back. Returns outcome marked, unmarked or unchanged.",
		input: {
			repo,
			ref: z
				.string()
				.regex(/^[Ee]\d+$/)
				.describe('The escape, e.g. "E3"'),
			notEscape: z
				.boolean()
				.optional()
				.describe("true (default) marks it as not an escape; false takes the mark back"),
			note: z.string().max(500).optional().describe("Why, in a sentence: what you checked"),
			agent: z
				.string()
				.optional()
				.describe("Your name, e.g. claude-code. Defaults to this MCP client's name"),
		},
		writes: true,
		run: (c, a) => c.markEscape(a),
	}),
];
