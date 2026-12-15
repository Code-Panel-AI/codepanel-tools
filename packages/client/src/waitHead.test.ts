import { expect, test } from "bun:test";
import { CodePanelClient } from "./client";
import { waitForReview } from "./wait";

const previous = "a".repeat(40);
const pushed = "b".repeat(40);

test("a finished round from before delivery of the push never answers a current-head wait", async () => {
	const polls: boolean[] = [];
	const client = new CodePanelClient({
		url: "http://localhost",
		token: "test",
		fetch: Object.assign(
			async (input: RequestInfo | URL) => {
				const url = new URL(String(input));
				if (url.pathname.endsWith("/review"))
					return Response.json({ found: true, lastReviewedSha: pushed });
				const live = url.searchParams.get("currentHead") === "true";
				polls.push(live);
				const sha = polls.length <= 3 ? previous : pushed;
				return Response.json({
					found: true,
					finished: true,
					outcome: "completed",
					sessionId: sha,
					headSha: sha,
					lastReviewedSha: sha,
					sessionHeadSha: sha,
					currentHeadSha: polls.length === 1 ? null : live && polls.length > 2 ? pushed : undefined,
					disputes: { pending: 0 },
				});
			},
			{ preconnect: () => {} },
		),
	});
	const target = { repo: "org/app", pr: 1 };
	const result = await waitForReview(client, target, { sleep: async () => {} });
	expect(result).toMatchObject({ status: "finished", sessionId: pushed });
	expect(polls).toEqual([true, true, true, false]);
	const pinned = await waitForReview(client, target, { headSha: pushed, timeoutMs: 0 });
	expect(pinned).toMatchObject({ status: "finished", sessionId: pushed });
	expect(polls.at(-1)).toBe(false);
});

test("missing GitHub verification cannot turn a previously finished round into success", async () => {
	const client = new CodePanelClient({
		url: "http://localhost",
		token: "test",
		fetch: Object.assign(
			async () =>
				Response.json({
					found: true,
					finished: true,
					outcome: "completed",
					sessionId: previous,
					lastReviewedSha: previous,
					currentHeadSha: null,
					disputes: { pending: 0 },
				}),
			{ preconnect: () => {} },
		),
	});
	const result = await waitForReview(client, { repo: "org/app", pr: 1 }, { timeoutMs: 0 });
	expect(result).toMatchObject({
		status: "timeout",
		running: false,
		message: expect.stringContaining("--sha"),
	});
});
