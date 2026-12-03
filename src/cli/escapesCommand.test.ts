import { expect, test } from "bun:test";
import type { Escapes } from "@codepanel/client/apiTypes";
import { parseArgs } from "./args";
import { formatEscapes } from "./escapesCommand";

const DAY = 86_400_000;
const MERGED = Date.UTC(2026, 10, 1);

const listed: Escapes = {
	repo: "acme/app",
	days: 30,
	windowDays: 14,
	rate: {
		escapes: 1,
		escapedPullRequests: 1,
		reviewedMerged: 40,
		per100: 2.5,
		notEscapes: 1,
		stillInWindow: 12,
	},
	scan: {
		sha: "c".repeat(40),
		commitAt: MERGED + 3 * DAY,
		ranAt: MERGED + 4 * DAY,
		stoppedShort: true,
		listed: 150,
		fetched: 20,
		filesSkipped: 2,
		recorded: 1,
	},
	escapes: [
		{
			ref: "E2",
			prNumber: 12,
			round: 3,
			reviewedSha: "a".repeat(40),
			mergedAt: MERGED,
			path: "src/app.ts",
			startLine: 4,
			endLine: 6,
			insertionOnly: false,
			firstFixedAt: MERGED + 2 * DAY,
			fixes: [
				{
					sha: "b".repeat(40),
					at: MERGED + 2 * DAY,
					rule: "revert",
					subject: 'Revert "Add total"',
				},
			],
			notEscape: null,
		},
		{
			ref: "E1",
			prNumber: 9,
			round: 1,
			reviewedSha: "a".repeat(40),
			mergedAt: MERGED,
			path: "src/other.ts",
			startLine: 8,
			endLine: 8,
			insertionOnly: true,
			firstFixedAt: MERGED + DAY,
			fixes: [{ sha: "d".repeat(40), at: MERGED + DAY, rule: "fix", subject: "Fix the label" }],
			notEscape: { at: MERGED + 2 * DAY, agent: "codex", note: null },
		},
	],
	truncated: false,
};

test("parses the read, the mark and its undo", () => {
	expect(parseArgs(["escapes", "acme/app", "--days", "60"]).command).toEqual({
		kind: "escapes",
		repo: "acme/app",
		days: 60,
	});
	expect(parseArgs(["escapes", "mark", "acme/app", "E3", "--note", "a rename"]).command).toEqual({
		kind: "escapes.mark",
		repo: "acme/app",
		ref: "E3",
		notEscape: true,
		note: "a rename",
		agent: undefined,
	});
	expect(parseArgs(["escapes", "unmark", "acme/app", "e3"]).command).toMatchObject({
		notEscape: false,
	});
	expect(() => parseArgs(["escapes", "mark", "acme/app", "F3"])).toThrow("E3");
	expect(() => parseArgs(["escapes", "acme/app", "--days", "0"])).toThrow("--days");
});

test("prints the rate, the last scan and each escape with its fixing commits", () => {
	const text = formatEscapes({ kind: "escapes", repo: "acme/app" }, listed);
	expect(text).toContain("2.5 per 100 (1 escapes on 1 of 40 reviewed pull requests merged)");
	expect(text).toContain("12 merged under 14 days ago can still gain one; 1 marked not an escape");
	expect(text).toContain("150 commits listed, 20 read, 2 files skipped; stopped short");
	expect(text).toContain("E2 #12 round 3 src/app.ts:4-6, 2d after merge");
	expect(text).toContain('revert bbbbbbb Revert "Add total"');
	expect(text).toContain(
		"src/other.ts:8 (inserted beside), 1d after merge [not an escape, marked by codex]",
	);
});

test("says what a mark did and how to undo it", () => {
	const command = {
		kind: "escapes.mark" as const,
		repo: "acme/app",
		ref: "E3",
		notEscape: true,
	};
	const marked = formatEscapes(command, { ref: "E3", notEscape: true, outcome: "marked" });
	expect(marked).toContain("codepanel escapes unmark acme/app E3");
	const same = formatEscapes(command, { ref: "E3", notEscape: true, outcome: "unchanged" });
	expect(same).toBe("E3 was already marked not an escape.");
});
