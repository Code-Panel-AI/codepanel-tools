import { expect, test } from "bun:test";
import { changedTopic, liveUrl, openLiveSocket, retryDelayMs } from "./live";

class FakeSocket {
	static opened: FakeSocket[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: unknown }) => void) | null = null;
	onclose: (() => void) | null = null;
	closed = false;
	constructor(readonly url: string) {
		FakeSocket.opened.push(this);
	}
	close() {
		this.closed = true;
	}
}

test("the socket URL names the topics on the same host, ws for http and wss for https", () => {
	expect(liveUrl("http://localhost:4100", ["me", "review:p1"])).toBe(
		"ws://localhost:4100/api/v1/live?topics=me%2Creview%3Ap1",
	);
	expect(liveUrl("https://codepanel.ai", ["repos"])).toStartWith("wss://codepanel.ai/api/v1/live");
});

test("only a changed notice names a topic", () => {
	expect(changedTopic(JSON.stringify({ type: "changed", topic: "repos", version: 3 }))).toBe(
		"repos",
	);
	expect(changedTopic("not json")).toBeNull();
	expect(changedTopic(JSON.stringify({ type: "other", topic: "repos" }))).toBeNull();
});

test("a dropped socket reconnects with backoff and asks for a refetch once back", () => {
	FakeSocket.opened = [];
	const timers: Array<() => void> = [];
	const changed: string[] = [];
	let reconnects = 0;
	let firstOpens = 0;
	const live = openLiveSocket({
		origin: "http://localhost:4100",
		topics: ["repos"],
		onChanged: (t) => changed.push(t),
		onReconnect: () => reconnects++,
		onFirstOpen: () => firstOpens++,
		WebSocket: FakeSocket as unknown as typeof WebSocket,
		setTimeout: (fn) => timers.push(fn),
		clearTimeout: () => {},
	});
	const first = FakeSocket.opened[0];
	first?.onopen?.();
	expect(reconnects).toBe(0);
	expect(firstOpens).toBe(1);
	first?.onmessage?.({ data: JSON.stringify({ type: "changed", topic: "repos", version: 1 }) });
	expect(changed).toEqual(["repos"]);

	first?.onclose?.();
	timers.shift()?.();
	FakeSocket.opened[1]?.onopen?.();
	expect(reconnects).toBe(1);
	expect(firstOpens).toBe(1);

	live.close();
	expect(FakeSocket.opened[1]?.closed).toBe(true);
	FakeSocket.opened[1]?.onclose?.();
	expect(timers).toHaveLength(0);
});

test("backoff doubles from a second and stops at thirty", () => {
	expect([0, 1, 2, 10].map(retryDelayMs)).toEqual([1_000, 2_000, 4_000, 30_000]);
});
