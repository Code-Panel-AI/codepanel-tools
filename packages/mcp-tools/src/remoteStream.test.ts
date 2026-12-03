import { describe, expect, test } from "bun:test";
import {
	LONG_WAIT_OAUTH_CLIENTS,
	type StreamCall,
	type StreamTimers,
	streamedResponse,
	streamTokenFor,
} from "./remoteStream";

const SSE = "application/json, text/event-stream";
const CLAUDE_CODE = [...LONG_WAIT_OAUTH_CLIENTS][0];

function call(
	over: Partial<StreamCall> = {},
	meta: Record<string, unknown> = { progressToken: "p" },
): StreamCall {
	return {
		method: "tools/call",
		params: { name: "wait_for_review", arguments: {}, _meta: meta },
		accept: SSE,
		oauthClientId: CLAUDE_CODE,
		scopes: ["read"],
		...over,
	};
}

describe("streamTokenFor", () => {
	test("Claude Code's OAuth client calling a waiting tool with a token and a stream gets one", () => {
		expect(streamTokenFor(call())).toBe("p");
		expect(streamTokenFor(call({}, { progressToken: 7 }))).toBe(7);
	});

	test("anything missing keeps the plain JSON answer", () => {
		// A name is not an identity: a registered client or a personal token keeps the short wait.
		expect(streamTokenFor(call({ oauthClientId: "Claude Code" }))).toBeNull();
		expect(streamTokenFor(call({ oauthClientId: undefined }))).toBeNull();
		expect(streamTokenFor(call({ accept: "application/json" }))).toBeNull();
		expect(streamTokenFor(call({}, {}))).toBeNull();
		expect(
			streamTokenFor(call({ params: { name: "get_review", _meta: { progressToken: "p" } } })),
		).toBeNull();
		expect(streamTokenFor(call({ method: "tools/list" }))).toBeNull();
		// Without the tool's scope the call gets the plain path, whose 403 asks to sign in again.
		expect(
			streamTokenFor(call({ params: { name: "trigger_review", _meta: { progressToken: "p" } } })),
		).toBeNull();
	});
});

function manualTimers() {
	const ticks: (() => void)[] = [];
	let cleared = 0;
	const timers: StreamTimers = {
		setInterval: (fn) => ticks.push(fn),
		clearInterval: () => void cleared++,
	};
	return {
		timers,
		tick: () => {
			for (const fn of ticks) fn();
		},
		cleared: () => cleared,
	};
}

function dataLines(text: string): unknown[] {
	return text
		.split("\n")
		.filter((line) => line.startsWith("data: "))
		.map((line) => JSON.parse(line.slice("data: ".length)));
}

describe("streamedResponse", () => {
	test("a first byte at once, progress on each heartbeat and poll, then the response, then it closes", async () => {
		const clock = manualTimers();
		let finish: (value: unknown) => void = () => undefined;
		const res = streamedResponse(
			"tok",
			(progress) => {
				progress("reviewing");
				return new Promise((resolve) => {
					finish = resolve;
				});
			},
			{ failed: true },
			{ timers: clock.timers },
		);
		expect(res.headers.get("content-type")).toBe("text/event-stream");
		const reader = res.body?.getReader();
		const first = await reader?.read();
		expect(new TextDecoder().decode(first?.value)).toBe(": waiting\n\n");
		clock.tick();
		finish({ jsonrpc: "2.0", id: 1, result: { ok: true } });
		let text = "";
		for (let chunk = await reader?.read(); chunk && !chunk.done; chunk = await reader?.read()) {
			text += new TextDecoder().decode(chunk.value);
		}
		expect(dataLines(text)).toEqual([
			{
				jsonrpc: "2.0",
				method: "notifications/progress",
				params: { progressToken: "tok", progress: 1, message: "reviewing" },
			},
			{
				jsonrpc: "2.0",
				method: "notifications/progress",
				params: { progressToken: "tok", progress: 2, message: "waiting" },
			},
			{ jsonrpc: "2.0", id: 1, result: { ok: true } },
		]);
		expect(clock.cleared()).toBe(1);
	});

	test("a run that throws ends with the failure body", async () => {
		const clock = manualTimers();
		const res = streamedResponse(
			"t",
			async () => Promise.reject(new Error("boom")),
			{ failed: true },
			{ timers: clock.timers },
		);
		expect(dataLines(await res.text())).toEqual([{ failed: true }]);
	});

	test("a client that goes away aborts the run", async () => {
		const clock = manualTimers();
		let seen: AbortSignal | undefined;
		const res = streamedResponse(
			"t",
			(_progress, signal) => {
				seen = signal;
				// Settles on its own too, so a broken abort fails the assertion instead of hanging.
				return new Promise((resolve) => {
					signal.addEventListener("abort", () => resolve({}));
					setTimeout(() => resolve({}), 50);
				});
			},
			{},
			{ timers: clock.timers },
		);
		await res.body?.cancel();
		expect(seen?.aborted).toBe(true);
	});
});
