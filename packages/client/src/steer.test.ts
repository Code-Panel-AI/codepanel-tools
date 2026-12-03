import { describe, expect, test } from "bun:test";
import type { ReviewSnapshot } from "./client";
import {
	steerAfterDismiss,
	steerAfterHandoff,
	steerAfterRating,
	steerAfterRounds,
	steerAfterTrigger,
	steerFromReview,
	steerFromWait,
} from "./steer";

const TARGET = { repo: "acme/app", pr: 42 };

function snapshot(over: Partial<ReviewSnapshot> = {}): ReviewSnapshot {
	return {
		found: true,
		status: "complete",
		round: 1,
		rounds: { completed: 1, limit: 5, perPr: false, running: false },
		open: { critical: 0, warning: 0, suggestion: 0 },
		gate: { level: "warning", blocking: false, unanswered: [] },
		findings: [],
		payload: {
			schemaVersion: 1,
			round: 1,
			headSha: "abc1234567890",
			inProgress: false,
			counts: { open: 0, critical: 0, warning: 0, suggestion: 0 },
			verdict: "ready",
			blockedBy: [],
			verdictReason: null,
			nextRound: "will-run-on-push",
			findings: [],
			disputes: [],
			nextAction: { action: "done", refs: [], reason: "nothing blocks" },
		},
		...over,
	} as ReviewSnapshot;
}

function sentenceCount(text: string): number {
	return text
		.split(/[.!?](?:\s|$)/)
		.map((s) => s.trim())
		.filter(Boolean).length;
}

describe("JIT steer formatting", () => {
	test("every review action produces one fact and one next step in at most two sentences", () => {
		const cases: Array<NonNullable<ReviewSnapshot["payload"]>["nextAction"]> = [
			{ action: "done", refs: [], reason: "green" },
			{ action: "wait", refs: [], reason: "running" },
			{ action: "wait", refs: ["F1"], reason: "dispute" },
			{ action: "fix", refs: ["F1", "F2"], reason: "fix" },
			{ action: "rate", refs: ["F3"], reason: "suggestions" },
			{ action: "trigger", refs: [], reason: "unreviewed" },
			{ action: "escalate", refs: ["F1"], reason: "person" },
			{ action: "review_locally", refs: [], reason: "refused" },
			{ action: "stop", refs: [], reason: "failed" },
		];
		for (const nextAction of cases) {
			const base = snapshot();
			const s = steerFromReview(
				{ ...base, payload: { ...base.payload!, nextAction } },
				TARGET,
				"mcp",
			);
			expect(sentenceCount(s)).toBeLessThanOrEqual(2);
			expect(s.length).toBeLessThan(220);
		}
	});

	test("surfaces MCP vs CLI commands appropriately", () => {
		const trigger = {
			scheduled: true,
			queued: false,
			queuedBehind: null,
			knownHeadSha: "deadbeef123",
			lastReviewedSha: null,
		};
		const sMcp = steerAfterTrigger(trigger, TARGET, "mcp");
		const sCli = steerAfterTrigger(trigger, TARGET, "cli");
		expect(sMcp).toContain('wait_for_review(repo: "acme/app", pr: 42, headSha: "deadbee")');
		expect(sCli).toContain("codepanel review acme/app#42 --wait --sha deadbee");
	});

	test("steerAfterRating flags bare down no-ops and pending disputes", () => {
		const bare = steerAfterRating(
			{
				target: "F4",
				rating: "down",
				outcome: "created",
				notice: "a down rating with no verdict neither answers nor disputes the finding",
			} as never,
			null,
			TARGET,
		);
		expect(bare).toContain("still blocks");
		expect(bare).toContain("false_positive");

		const disputed = steerAfterRating(
			{ target: "F2", rating: "down", outcome: "created", dispute: { status: "pending" } },
			null,
			TARGET,
		);
		expect(disputed).toContain("wait_for_review");
		expect(sentenceCount(disputed)).toBeLessThanOrEqual(2);
	});

	test("steerAfterRating reflects post-write green gate when review is provided", () => {
		const s = steerAfterRating(
			{ target: "F1", rating: "up", outcome: "created" },
			snapshot(),
			TARGET,
		);
		expect(s).toContain("green");
		expect(s).toContain("Stop pushing");
	});

	test("steerAfterDismiss, handoff, rounds, and wait are concise and forward-pointing", () => {
		expect(steerAfterDismiss({ ok: true, dispute: { status: "pending" } }, null, TARGET)).toContain(
			"wait_for_review",
		);
		expect(
			steerAfterHandoff(
				{ ok: true, chars: 120, truncated: false, headSha: "abcdef1234567", usedBy: "next" },
				TARGET,
			),
		).toContain('headSha: "abcdef1"');
		expect(
			steerAfterRounds({ limit: 5, completed: 3, running: false, reviewQueued: true }, TARGET),
		).toContain("wait_for_review");
		expect(
			steerAfterRounds({ limit: null, completed: 3, running: false, reviewQueued: false }, TARGET),
		).toBe("Round limit updated (no limit). Call get_review to check current blockers.");
		expect(
			steerFromWait(
				{ status: "timeout", waitedMs: 45_000, session: null, running: true, message: "still" },
				TARGET,
			),
		).toContain("do not push");
	});

	test("exact steer text for fix, escalate, and stop branches", () => {
		const base = snapshot();
		expect(
			steerFromReview(
				{
					...base,
					payload: {
						...base.payload!,
						nextAction: { action: "fix", refs: ["F1", "F2"], reason: "r" },
					},
				},
				TARGET,
				"mcp",
			),
		).toBe("F1, F2 block PR #42. Fix them and push once, or dispute with rate_finding.");
		expect(
			steerFromReview(
				{
					...base,
					payload: {
						...base.payload!,
						nextAction: { action: "escalate", refs: ["F1"], reason: "r" },
					},
				},
				TARGET,
				"mcp",
			),
		).toBe(
			"F1 require a human decision. Report them to your user and stop — do not push or dispute.",
		);
		expect(
			steerFromReview(
				{
					...base,
					payload: { ...base.payload!, nextAction: { action: "stop", refs: [], reason: "r" } },
				},
				TARGET,
				"mcp",
			),
		).toBe(
			"The last round on PR #42 could not finish. Report the error instead of triggering again in a loop.",
		);
	});
});
