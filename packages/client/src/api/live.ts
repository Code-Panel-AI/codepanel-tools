/**
 * Live updates from the API's TopicHub (apps/api/src/realtime): one
 * WebSocket names the topics a screen shows, and the hub sends
 * `{ type: "changed", topic, version }` when a write's outbox row is sent.
 * A notice carries no data; the caller refetches. The socket reconnects
 * with backoff, and a reconnect means notices may have been missed, so the
 * caller refetches everything it shows.
 */

/** The hub tags a socket with at most this many topics (realtime/topics.ts). */
export const MAX_TOPICS_PER_SOCKET = 10;
export const LIVE_PATH = "/api/v1/live";
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

export interface LiveSocketOptions {
	/** The site or API origin, http(s); the socket uses ws(s) on the same host. */
	origin: string;
	topics: readonly string[];
	onChanged: (topic: string) => void;
	/** After the socket came back from a drop: refetch, since notices may be lost. */
	onReconnect: () => void;
	onDisconnect?: () => void;
	/** Once, when the socket first opens: notices before it are not delivered. */
	onFirstOpen?: () => void;
	WebSocket?: typeof WebSocket;
	setTimeout?: (fn: () => void, ms: number) => unknown;
	clearTimeout?: (handle: unknown) => void;
}

export interface LiveSocket {
	close(): void;
}

export function liveUrl(origin: string, topics: readonly string[]): string {
	const url = new URL(LIVE_PATH, origin);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	url.searchParams.set("topics", topics.join(","));
	return url.toString();
}

/** The topic a hub message names, or null for anything else. */
export function changedTopic(data: unknown): string | null {
	if (typeof data !== "string") return null;
	try {
		const message = JSON.parse(data) as { type?: unknown; topic?: unknown };
		return message.type === "changed" && typeof message.topic === "string" ? message.topic : null;
	} catch {
		return null;
	}
}

export function retryDelayMs(attempt: number): number {
	return Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** attempt);
}

export function openLiveSocket(options: LiveSocketOptions): LiveSocket {
	const Socket = options.WebSocket ?? globalThis.WebSocket;
	const schedule = options.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
	const cancel = options.clearTimeout ?? ((h) => globalThis.clearTimeout(h as number));
	const url = liveUrl(options.origin, options.topics.slice(0, MAX_TOPICS_PER_SOCKET));
	let socket: WebSocket | null = null;
	let timer: unknown = null;
	let attempt = 0;
	let dropped = false;
	let closed = false;

	const connect = () => {
		if (closed) return;
		const current = new Socket(url);
		socket = current;
		current.onopen = () => {
			if (closed) {
				current.close();
				return;
			}
			attempt = 0;
			if (dropped) options.onReconnect();
			else options.onFirstOpen?.();
		};
		current.onmessage = (event) => {
			if (closed) return;
			const topic = changedTopic(event.data);
			if (topic !== null) options.onChanged(topic);
		};
		current.onclose = () => {
			if (closed) return;
			options.onDisconnect?.();
			dropped = true;
			timer = schedule(connect, retryDelayMs(attempt++));
		};
	};
	connect();

	return {
		close() {
			closed = true;
			if (timer !== null) cancel(timer);
			socket?.close();
		},
	};
}
