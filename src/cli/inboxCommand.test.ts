import { expect, test } from "bun:test";
import type { Inbox } from "@codepanel/client/apiTypes";
import { CodePanelClient } from "@codepanel/client/client";
import { parseArgs, UsageError } from "./args";
import { executeInbox, formatInbox } from "./inboxCommand";

test("inbox answer takes allow or deny and runId:interruptId targets", () => {
	expect(parseArgs(["inbox"]).command).toEqual({ kind: "inbox" });
	expect(parseArgs(["inbox", "answer", "deny", "r1:i1", "r2:i3"]).command).toEqual({
		kind: "inbox.answer",
		answer: "deny",
		targets: [
			{ runId: "r1", interruptId: "i1" },
			{ runId: "r2", interruptId: "i3" },
		],
		agent: undefined,
	});
	expect(() => parseArgs(["inbox", "answer", "maybe", "r1:i1"])).toThrow(UsageError);
	expect(() => parseArgs(["inbox", "answer", "allow"])).toThrow(UsageError);
	expect(() => parseArgs(["inbox", "answer", "allow", "r1"])).toThrow(UsageError);
});

test("inbox dismiss takes a run id, and --undo puts the item back", () => {
	expect(parseArgs(["inbox", "dismiss", "r1"]).command).toEqual({
		kind: "inbox.dismiss",
		runId: "r1",
		undo: false,
	});
	expect(parseArgs(["inbox", "dismiss", "r1", "--undo"]).command).toMatchObject({ undo: true });
	expect(() => parseArgs(["inbox", "dismiss"])).toThrow(UsageError);
	expect(() => parseArgs(["inbox", "clear"])).toThrow(UsageError);
});

test("task retry takes one task id", () => {
	expect(parseArgs(["task", "retry", "t1"]).command).toEqual({ kind: "task.retry", taskId: "t1" });
});

test("inbox answer posts every target in one call and wakes a local runner", async () => {
	const calls: { url: string; body: unknown }[] = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
		const results = [
			{ runId: "r1", interruptId: "i1", ok: true, after: null, reason: null, error: null },
			{
				runId: "r2",
				interruptId: "i1",
				ok: false,
				after: null,
				reason: "run_ended",
				error: "The run has ended.",
			},
		];
		return new Response(JSON.stringify({ answered: 1, failed: 1, results }), {
			headers: { "Content-Type": "application/json" },
		});
	}) as unknown as typeof fetch;
	const client = new CodePanelClient({
		url: "https://x.convex.site",
		token: `cpk_${"a".repeat(40)}`,
		fetch: fetchImpl,
	});
	let woken = 0;
	const command = parseArgs(["inbox", "answer", "allow", "r1:i1", "r2:i1", "--agent", "me"])
		.command as Parameters<typeof executeInbox>[0];
	const result = await executeInbox(command, client, async () => {
		woken += 1;
		return true;
	});
	expect(calls[0]?.url).toEndWith("/api/v1/inbox/answer");
	expect(calls[0]?.body).toMatchObject({ answer: "allow", agent: "me", targets: [{}, {}] });
	expect(woken).toBe(1);
	expect(formatInbox(command, result)).toBe(
		"1 answered allow, 1 refused.\n  r2:i1 run_ended: The run has ended.",
	);
});

test("inbox prints each item's kind, blocks, summary and targets, then the stats", () => {
	const inbox = {
		items: [
			{
				id: "perm:1",
				kind: "permission",
				reason: "permission",
				summary: "May the agent run: bun test?",
				blocks: 2,
				since: 0,
				targets: [
					{ runId: "r1", interruptId: "i1" },
					{ runId: "r2", interruptId: null },
				],
				nextAction: "answer_batch",
			},
		],
		cut: false,
		stats: {
			running: 2,
			queued: 1,
			waiting: 1,
			succeededToday: 3,
			counted: true,
			mergeRate: 0.5,
			mergeSample: 4,
			spentTodayUsd: 1.5,
			dayCapUsd: 50,
		},
	} as unknown as Inbox;
	const text = formatInbox({ kind: "inbox" }, inbox);
	expect(text).toContain("permission (blocks 2): May the agent run: bun test?");
	expect(text).toContain("targets r1:i1 r2");
	expect(text).toContain(
		"2 running, 1 queued, 1 waiting on you, 3 succeeded today; 50% merged of 4",
	);
});
