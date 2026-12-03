import { expect, test } from "bun:test";
import type { ReviewSnapshot, ReviewStatus } from "./client";
import type { WaitClient } from "./wait";
import { describePendingDisputes, waitForDisputes } from "./waitDisputes";

const TARGET = { repo: "acme/app", pr: 7 };
const REVIEW = { found: true } as unknown as ReviewSnapshot;
const ASKED = Date.UTC(2026, 10, 5, 12, 3, 0);
const COUNTS = Date.UTC(2026, 10, 5, 12, 10, 0);

function status(pending: number): ReviewStatus {
	return {
		found: true,
		sessionId: "s1" as ReviewStatus["sessionId"],
		status: "ready",
		finished: true,
		outcome: "completed",
		headSha: "abc",
		lastReviewedSha: "abc",
		sessionHeadSha: null,
		activity: null,
		error: null,
		errorCode: null,
		nextAction: null,
		publishError: null,
		refused: null,
		prState: "open",
		disputes: pending
			? { pending, countsAt: COUNTS, retryAt: ASKED }
			: { pending: 0, countsAt: null, retryAt: null },
	};
}

/** A clock the fake sleep moves, and a client that answers the given statuses in turn. */
function harness(statuses: ReviewStatus[]) {
	let clock = 0;
	let polls = 0;
	const client: WaitClient = {
		getReviewStatus: async () => statuses[Math.min(polls++, statuses.length - 1)] as ReviewStatus,
		getReview: async () => REVIEW,
	};
	const options = {
		now: () => clock,
		sleep: async (ms: number) => {
			clock += ms;
		},
	};
	return { client, options, polls: () => polls };
}

test("returns the review once the pending disputes settle", async () => {
	const h = harness([status(2), status(1), status(0)]);
	const result = await waitForDisputes(h.client, TARGET, { ...h.options, timeoutMs: 45_000 });
	expect(result).toMatchObject({ status: "settled", review: REVIEW });
	expect(h.polls()).toBe(3);
});

test("returns at once when nothing is pending", async () => {
	const h = harness([status(0)]);
	expect(await waitForDisputes(h.client, TARGET, h.options)).toMatchObject({
		status: "settled",
		waitedMs: 0,
	});
});

test("ends within its timeout, saying when they are asked and when they count", async () => {
	const h = harness([status(1)]);
	const result = await waitForDisputes(h.client, TARGET, { ...h.options, timeoutMs: 45_000 });
	expect(result.status).toBe("timeout");
	expect(result.waitedMs).toBeLessThanOrEqual(45_000);
	if (result.status !== "timeout") throw new Error("expected a timeout");
	expect(result.disputes.pending).toBe(1);
	expect(result.message).toContain("asked at 2026-11-05T12:03:00Z");
	expect(result.message).toContain("by 2026-11-05T12:10:00Z");
	expect(result.message).toContain("disputes: true");
});

test("a status from before the field counts as nothing pending", () => {
	const old = { ...status(0), disputes: undefined } as unknown as ReviewStatus;
	const h = harness([old]);
	return expect(waitForDisputes(h.client, TARGET, h.options)).resolves.toMatchObject({
		status: "settled",
	});
});

test("the message reads for one dispute", () => {
	expect(describePendingDisputes({ pending: 1, countsAt: null, retryAt: null })).toStartWith(
		"1 dispute is still pending.",
	);
});

test("rides out a transient failure", async () => {
	let polls = 0;
	const client: WaitClient = {
		getReviewStatus: async () => {
			polls++;
			if (polls === 1) throw new TypeError("fetch failed");
			return status(0);
		},
		getReview: async () => REVIEW,
	};
	let clock = 0;
	const result = await waitForDisputes(client, TARGET, {
		now: () => clock,
		sleep: async (ms) => {
			clock += ms;
		},
	});
	expect(result.status).toBe("settled");
	expect(polls).toBe(2);
});

test("a wait that never reads the status says the state is unknown", async () => {
	const client: WaitClient = {
		getReviewStatus: async () => {
			throw new TypeError("fetch failed");
		},
		getReview: async () => REVIEW,
	};
	let clock = 0;
	const result = await waitForDisputes(client, TARGET, {
		timeoutMs: 5_000,
		now: () => clock,
		sleep: async (ms) => {
			clock += ms;
		},
	});
	expect(result).toMatchObject({ status: "timeout" });
	if (result.status !== "timeout") throw new Error("expected a timeout");
	expect(result.message).toContain("unknown");
});
