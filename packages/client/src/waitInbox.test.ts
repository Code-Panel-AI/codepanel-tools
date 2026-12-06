import { expect, test } from "bun:test";
import type { Inbox } from "./apiTypes";
import { type InboxItem, inboxItemKey, waitForInbox } from "./waitInbox";

const STATS: Inbox["stats"] = {
	running: 2,
	queued: 0,
	waiting: 1,
	succeededToday: 0,
	counted: true,
	mergeRate: null,
	mergeSample: 0,
	spentTodayUsd: 0,
	dayCapUsd: 10,
};

function item(id: string, interruptIds: readonly string[]): InboxItem {
	return {
		id,
		kind: "permission",
		reason: "permission",
		summary: "May the agent run: bun test?",
		blocks: interruptIds.length,
		since: 1,
		targets: interruptIds.map((interruptId, i) => ({
			runId: `run${i}`,
			taskId: `task${i}`,
			interruptId,
			title: "Fix it",
			repo: "o/r",
			modelId: "m",
			teamId: null,
		})),
		nextAction: "answer_batch",
	} as InboxItem;
}

/** A client whose inbox reads answer from `reads` in turn, the last one repeating. */
function inboxReads(reads: readonly (readonly InboxItem[])[]) {
	let calls = 0;
	const client = {
		request: async <T>(): Promise<T> => {
			const items = reads[Math.min(calls, reads.length - 1)] ?? [];
			calls += 1;
			return { items, cut: false, stats: STATS } as T;
		},
	};
	return { client, calls: () => calls };
}

function clock() {
	let t = 0;
	return {
		now: () => t,
		sleep: async (ms: number) => {
			t += ms;
		},
	};
}

test("returns at once when anything waits and nothing is known", async () => {
	const { client, calls } = inboxReads([[item("group:a", ["i1", "i2"])]]);
	const result = await waitForInbox(client, { known: [], timeoutMs: 60_000, ...clock() });
	expect(result.status).toBe("needs_you");
	expect(result.fresh.map((i) => i.id)).toEqual(["group:a"]);
	expect(result.known).toEqual([inboxItemKey(item("group:a", ["i1", "i2"]))]);
	expect(calls()).toBe(1);
});

test("an item already known does not wake the wait; a new one does", async () => {
	const left = item("run:r1", [""]);
	const fresh = item("group:b", ["i9"]);
	const { client, calls } = inboxReads([[left], [left], [left, fresh]]);
	const result = await waitForInbox(client, {
		known: [inboxItemKey(left)],
		timeoutMs: 60_000,
		...clock(),
	});
	expect(result.status).toBe("needs_you");
	expect(result.fresh.map((i) => i.id)).toEqual(["group:b"]);
	expect(result.waiting).toBe(2);
	expect(calls()).toBe(3);
});

test("a group that comes back for other interrupts wakes the wait", async () => {
	const answered = item("group:a", ["i1"]);
	const back = item("group:a", ["i2"]);
	const { client } = inboxReads([[answered], [], [back]]);
	const result = await waitForInbox(client, {
		known: [inboxItemKey(answered)],
		timeoutMs: 60_000,
		...clock(),
	});
	expect(result.status).toBe("needs_you");
	expect(result.fresh.map((i) => i.key)).toEqual([inboxItemKey(back)]);
	expect(inboxItemKey(back)).toHaveLength(16);
});

test("times out with the inbox as it stands when nothing new arrives", async () => {
	const left = item("run:r1", [""]);
	const { client, calls } = inboxReads([[left]]);
	const progress: string[] = [];
	const result = await waitForInbox(client, {
		known: [inboxItemKey(left)],
		timeoutMs: 15_000,
		progress: (m) => progress.push(m),
		...clock(),
	});
	expect(result.status).toBe("timeout");
	expect(result.fresh).toEqual([]);
	expect(result.known).toEqual([inboxItemKey(left)]);
	expect(calls()).toBe(5); // reads at 0, 2, 6, 14 and 15 seconds, the last on the deadline
	expect(progress[0]).toBe("1 waiting, none new");
});
