/**
 * waitForRun after the local socket settles: the API can trail the socket
 * (the launch test re-read `checking` with no pull request after the
 * socket said `succeeded`), so the wait reads it until the two agree, with
 * backoff, and gives up on a bounded deadline.
 */
import { expect, test } from "bun:test";
import { CodePanelClient } from "./client";
import type { SocketLike } from "./runSocket";
import { waitForRun } from "./waitRun";

/** A socket that, once resumed, sends one batch of status events. */
function socketSaying(statuses: readonly string[]) {
	return (): SocketLike => {
		const ws: SocketLike = {
			onopen: null,
			onmessage: null,
			onclose: null,
			send: () => {
				const events = statuses.map((status, i) => ({ seq: i + 2, type: "status", status }));
				queueMicrotask(() => ws.onmessage?.({ data: JSON.stringify({ type: "events", events }) }));
			},
			close: () => {},
		};
		queueMicrotask(() => ws.onopen?.());
		return ws;
	};
}

/** A client whose run reads answer from `answers` in turn, the last one repeating. */
function clientAnswering(answers: readonly { status: string; prUrl?: string; waiting?: string }[]) {
	let reads = 0;
	const fetchImpl = (async () => {
		const a = answers[Math.min(reads, answers.length - 1)] ?? { status: "working" };
		reads += 1;
		const body = {
			run: { status: a.status },
			task: {},
			waiting: a.waiting ? [{ interruptId: a.waiting, summary: "Allow bun test?" }] : [],
			interrupts: null,
			diff: null,
			publish: a.prUrl ? { prUrl: a.prUrl } : null,
		};
		return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
	}) as unknown as typeof fetch;
	const client = new CodePanelClient({
		url: "https://x.test",
		token: `cpk_${"a".repeat(40)}`,
		fetch: fetchImpl,
	});
	return { client, reads: () => reads };
}

const runner = { url: "ws://127.0.0.1:1/runs", ticket: () => "t" };

function clock() {
	let t = 0;
	const slept: number[] = [];
	return {
		now: () => t,
		sleep: async (ms: number) => {
			slept.push(ms);
			t += ms;
		},
		slept,
	};
}

test("after the socket says the run ended, the wait reads the API until it agrees", async () => {
	const { client, reads } = clientAnswering([
		{ status: "working" },
		{ status: "checking" },
		{ status: "checking" },
		{ status: "succeeded", prUrl: "https://github.com/o/r/pull/9" },
	]);
	const c = clock();
	const result = await waitForRun(client, {
		runId: "r1",
		until: "end",
		afterSeq: 1,
		timeoutMs: 60_000,
		local: runner,
		createSocket: socketSaying(["checking", "succeeded"]),
		...c,
	});
	expect(result.reason).toBe("ended");
	expect(result.source).toBe("local");
	expect(result.detail.run.status).toBe("succeeded");
	expect(result.detail).toMatchObject({ publish: { prUrl: "https://github.com/o/r/pull/9" } });
	expect(reads()).toBe(4);
	expect(c.slept).toEqual([250, 500]);
});

test("an API that never catches up is read on a bounded backoff, then returned as it stands", async () => {
	const { client, reads } = clientAnswering([{ status: "working" }, { status: "checking" }]);
	const c = clock();
	const result = await waitForRun(client, {
		runId: "r1",
		until: "end",
		afterSeq: 1,
		timeoutMs: 60_000,
		local: runner,
		createSocket: socketSaying(["succeeded"]),
		...c,
	});
	expect(result.reason).toBe("ended");
	expect(result.detail.run.status).toBe("checking");
	expect(c.slept).toEqual([250, 500, 1_000, 2_000, 4_000, 4_000]);
	expect(reads()).toBe(8);
});

test("the catch-up never runs past the caller's timeout, and reports each status it reads", async () => {
	const { client, reads } = clientAnswering([{ status: "working" }, { status: "checking" }]);
	const c = clock();
	const progress: string[] = [];
	await waitForRun(client, {
		runId: "r1",
		until: "end",
		afterSeq: 1,
		timeoutMs: 1_000,
		local: runner,
		createSocket: socketSaying(["succeeded"]),
		progress: (m) => progress.push(m),
		...c,
	});
	expect(c.slept).toEqual([250, 500]);
	expect(reads()).toBe(4);
	expect(progress).toEqual(["succeeded", "checking", "checking", "checking"]);
});

test("an interrupt the socket heard first is read until the API lists it, to answer by its id", async () => {
	const { client } = clientAnswering([
		{ status: "working" },
		{ status: "waiting" },
		{ status: "waiting", waiting: "i1" },
	]);
	const c = clock();
	const result = await waitForRun(client, {
		runId: "r1",
		until: "attention",
		afterSeq: 1,
		timeoutMs: 60_000,
		local: runner,
		createSocket: socketSaying(["waiting"]),
		...c,
	});
	expect(result.reason).toBe("needs_you");
	expect(result.detail.waiting).toMatchObject([{ interruptId: "i1" }]);
	expect(c.slept).toEqual([250]);
});
