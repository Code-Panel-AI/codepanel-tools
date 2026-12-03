import { describe, expect, test } from "bun:test";
import { compactReview, compactWaitResult, DETAIL_NOTE } from "./reviewView";

const open = {
	id: "f1",
	ref: "F1",
	severity: "warning",
	file: "src/a.ts",
	line: 4,
	state: "new",
	answered: false,
	rated: false,
	message: "the guard is inverted",
	suggestion: "flip it",
	fingerprint: "src/a.ts|guard,invert",
	models: ["m"],
	reviewers: ["Bugs"],
	agentNames: ["Bugs"],
	lineSha: "abc",
	patch: null,
	instances: [],
	dispute: null,
};
const settled = {
	...open,
	id: "f2",
	ref: "F2",
	answered: true,
	rated: true,
	dispute: { status: "withdrawn" },
};

function review() {
	return {
		found: true,
		gate: { blocking: true, unanswered: ["F1"] },
		findings: [open, settled],
		payload: {
			nextAction: { action: "fix", refs: ["F1"], reason: "fix it" },
			findings: [open, settled],
			keys: {
				reviewers: [{ slug: "s", paidBy: "credits", creditsSkipped: null as string | null }],
			},
			disputes: [{ ref: "F2", status: "withdrawn" }],
			heldBack: {
				count: 1,
				reason: "later_round_suggestion",
				why: "long",
				findings: [{ ref: "F3", message: "x" }],
			},
			escalation: null,
			suppressed: [],
		},
	};
}

describe("compactReview", () => {
	test("keeps what the agent acts on and drops the rest", () => {
		const compact = compactReview(review()) as ReturnType<typeof review> & { detail: string };
		expect(compact.findings).toBeUndefined();
		expect(compact.gate).toEqual({ blocking: true, unanswered: ["F1"] });
		expect(compact.detail).toBe(DETAIL_NOTE);
		const payload = compact.payload as Record<string, unknown>;
		expect(payload.nextAction).toEqual({ action: "fix", refs: ["F1"], reason: "fix it" });
		expect(payload.keys).toBeUndefined();
		expect(payload.disputes).toBeUndefined();
		// Payload-level nulls and empty lists keep their documented shape.
		expect(payload.escalation).toBeNull();
		expect(payload.suppressed).toEqual([]);
		expect(payload.heldBack).toEqual({
			count: 1,
			reason: "later_round_suggestion",
			why: "long",
			refs: ["F3"],
		});
		expect(payload.findings).toEqual([
			{
				id: "f1",
				ref: "F1",
				severity: "warning",
				file: "src/a.ts",
				line: 4,
				state: "new",
				answered: false,
				rated: false,
				message: "the guard is inverted",
				suggestion: "flip it",
			},
			{
				id: "f2",
				ref: "F2",
				severity: "warning",
				file: "src/a.ts",
				line: 4,
				state: "new",
				answered: true,
				rated: true,
				dispute: { status: "withdrawn" },
			},
		]);
	});

	test("is smaller and leaves anything that is not a review alone", () => {
		const full = review();
		expect(JSON.stringify(compactReview(full)).length).toBeLessThan(JSON.stringify(full).length);
		expect(compactReview({ found: false })).toEqual({ found: false });
		expect(compactWaitResult({ status: "timeout", running: true })).toEqual({
			status: "timeout",
			running: true,
		});
	});

	test("a wait result's review is compacted", () => {
		const waited = compactWaitResult({ status: "finished", review: review() }) as {
			review: Record<string, unknown>;
		};
		expect(waited.review.findings).toBeUndefined();
		expect(waited.review.detail).toBe(DETAIL_NOTE);
	});

	test("a settled finding nextAction or the gate still names, or with a pending dispute, keeps its text", () => {
		const named = review();
		named.payload.nextAction = { action: "escalate", refs: ["F2"], reason: "a person decides" };
		const kept = (compactReview(named) as { payload: { findings: { message?: string }[] } })
			.payload;
		expect(kept.findings[1]?.message).toBe("the guard is inverted");
		const pending = review();
		pending.payload.findings = [open, { ...settled, dispute: { status: "pending" } }];
		const held = (compactReview(pending) as { payload: { findings: { message?: string }[] } })
			.payload;
		expect(held.findings[1]?.message).toBe("the guard is inverted");
	});

	test("keys stay when one was skipped or rejected, and a payload-less review loses the copy", () => {
		const skipped = review();
		skipped.payload.keys = {
			reviewers: [{ slug: "s", paidBy: "own", creditsSkipped: "platform_key" }],
		};
		expect((compactReview(skipped) as { payload: { keys?: unknown } }).payload.keys).toEqual(
			skipped.payload.keys,
		);
		expect(compactReview({ found: true, findings: [open] })).toEqual({ found: true });
	});
});
