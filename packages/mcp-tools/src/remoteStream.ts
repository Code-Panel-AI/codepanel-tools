/**
 * The remote MCP server's long wait. A waiting tool answered as one JSON body
 * must end within TOOL_WAIT_CAP_MS, so an agent waiting on a review called
 * wait_for_review again every 45 seconds, about a dozen times a round. A
 * client that resets its timeout on progress can instead get the answer
 * over an event stream (Streamable HTTP): the headers at once, a progress
 * notification every STREAM_HEARTBEAT_MS, then the JSON-RPC response as the
 * last event. The heartbeat keeps the site's proxy and the client's idle
 * timer from cutting the call.
 *
 * Only for a call signed in as an OAuth client in LONG_WAIT_OAUTH_CLIENTS
 * that asks for a stream and passes a progress token: every other call keeps
 * the plain JSON answer and the short cap. The client is told by its OAuth
 * client id, not by a name it gives, since each streamed call holds an
 * action for minutes. Used by the hosted /mcp (convex/mcp/http.ts).
 */
import { STREAM_HEARTBEAT_MS } from "../../client/src/waitLimits";

/**
 * The review loop's tools that block until something finishes, the only ones
 * worth a stream, with the scope each needs. A call whose grant lacks it is
 * not streamed, so it gets the 403 that asks the client to sign in again,
 * which a stream cannot send once its status line has gone out.
 */
export const WAITING_TOOLS: ReadonlyMap<string, string> = new Map([
	["wait_for_review", "read"],
	["ask_reviewer", "reviews:write"],
	["trigger_review", "reviews:write"],
]);

/**
 * OAuth clients whose calls may wait for minutes. Claude Code signs in with a
 * metadata-document client id, a URL on claude.ai that only Anthropic can
 * serve, so no other client can claim it (convex/oauth/cimd.ts). It keeps a
 * call open while progress arrives (packages/client/src/waitLimits.ts).
 */
export const LONG_WAIT_OAUTH_CLIENTS: ReadonlySet<string> = new Set([
	"https://claude.ai/oauth/claude-code-client-metadata",
]);

const EVENT_STREAM = "text/event-stream";

export type ProgressToken = string | number;

export interface StreamCall {
	/** The JSON-RPC method and params of the request. */
	method: string;
	params: Record<string, unknown>;
	/** The request's Accept header. */
	accept: string | null;
	/** The OAuth client id the call signed in with, if it used OAuth. */
	oauthClientId: string | undefined;
	/** The scopes the call's grant holds. */
	scopes: readonly string[];
}

function progressTokenOf(params: Record<string, unknown>): ProgressToken | undefined {
	const meta = params._meta;
	if (typeof meta !== "object" || meta === null) return undefined;
	const token = (meta as Record<string, unknown>).progressToken;
	return typeof token === "string" || typeof token === "number" ? token : undefined;
}

/** The progress token to stream with, or null when the call gets a plain JSON answer. */
export function streamTokenFor(call: StreamCall): ProgressToken | null {
	if (call.method !== "tools/call") return null;
	const needs =
		typeof call.params.name === "string" ? WAITING_TOOLS.get(call.params.name) : undefined;
	if (needs === undefined || !call.scopes.includes(needs)) return null;
	if (!call.accept?.includes(EVENT_STREAM)) return null;
	if (call.oauthClientId === undefined || !LONG_WAIT_OAUTH_CLIENTS.has(call.oauthClientId))
		return null;
	return progressTokenOf(call.params) ?? null;
}

export interface StreamTimers {
	setInterval: (fn: () => void, ms: number) => unknown;
	clearInterval: (handle: unknown) => void;
}

const REAL_TIMERS: StreamTimers = {
	setInterval: (fn, ms) => setInterval(fn, ms),
	clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

function event(message: unknown): string {
	return `event: message\ndata: ${JSON.stringify(message)}\n\n`;
}

/**
 * A 200 event stream for one call. `run` gets a progress callback and a
 * signal that fires if the client goes away, and resolves to the JSON-RPC
 * response, sent as the last event; if it throws, `failure` is sent instead.
 * A progress notification goes out every heartbeat as well as for each call
 * to the callback.
 */
export function streamedResponse(
	token: ProgressToken,
	run: (progress: (message: string) => void, signal: AbortSignal) => Promise<unknown>,
	failure: unknown,
	options: { heartbeatMs?: number; timers?: StreamTimers } = {},
): Response {
	const timers = options.timers ?? REAL_TIMERS;
	const encoder = new TextEncoder();
	const gone = new AbortController();
	let closed = false;
	let count = 0;
	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (text: string) => {
				if (!closed && !gone.signal.aborted) controller.enqueue(encoder.encode(text));
			};
			const progress = (message: string) =>
				send(
					event({
						jsonrpc: "2.0",
						method: "notifications/progress",
						params: { progressToken: token, progress: ++count, message },
					}),
				);
			// A first byte at once, so the client's wait for the headers ends.
			send(": waiting\n\n");
			const heartbeat = timers.setInterval(
				() => progress("waiting"),
				options.heartbeatMs ?? STREAM_HEARTBEAT_MS,
			);
			try {
				send(event(await run(progress, gone.signal)));
			} catch {
				send(event(failure));
			} finally {
				timers.clearInterval(heartbeat);
				closed = true;
				if (!gone.signal.aborted) controller.close();
			}
		},
		cancel() {
			gone.abort();
		},
	});
	return new Response(body, {
		status: 200,
		headers: { "content-type": EVENT_STREAM, "cache-control": "no-store" },
	});
}
