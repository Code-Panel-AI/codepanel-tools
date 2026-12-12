/**
 * The hosted MCP server's long wait. A waiting tool answered as one JSON body
 * must end within the shortest timer in the path, so an agent waiting on a
 * review called wait_for_review again every 45 seconds. A client with a longer
 * limit (waitCapFor in packages/client/src/waitLimits.ts) gets the answer
 * over an event stream instead (Streamable HTTP): the headers at once, a
 * write every STREAM_HEARTBEAT_MS, then the JSON-RPC response as the last
 * event. The write is a progress notification when the call carried a
 * progress token, which resets a client's idle timer, and a comment when it
 * did not. Used by apps/api/src/mcp/routes.ts.
 */
import { STREAM_HEARTBEAT_MS, TOOL_WAIT_CAP_MS } from "../../client/src/waitLimits";

/**
 * The tools that block until something finishes, with the scope each needs. A
 * call whose grant lacks it is not streamed, so it gets the 403 that asks the
 * client to sign in again, which a stream cannot send once its status line has
 * gone out. A waiting tool added without a line here still answers, within
 * TOOL_WAIT_CAP_MS.
 */
export const WAITING_TOOLS: ReadonlyMap<string, string> = new Map([
	["wait", "read"],
	["wait_for_review", "read"],
	["wait_for_run", "read"],
	["wait_for_task", "read"],
	["wait_for_inbox", "read"],
	["ask_reviewer", "reviews:write"],
	["trigger_review", "reviews:write"],
]);

/** Tools that only block when asked to, with the argument that asks. */
const WAITS_ONLY_WITH: ReadonlyMap<string, string> = new Map([["trigger_review", "wait"]]);

const EVENT_STREAM = "text/event-stream";

export type ProgressToken = string | number;

export interface StreamCall {
	/** The JSON-RPC method and params of the request. */
	method: string;
	params: Record<string, unknown>;
	/** The request's Accept header. */
	accept: string | null;
	/** How long this client may wait (waitCapFor). */
	capMs: number;
	/** The scopes the call's grant holds. */
	scopes: readonly string[];
}

export function progressTokenOf(params: Record<string, unknown>): ProgressToken | null {
	const meta = params._meta;
	if (typeof meta !== "object" || meta === null) return null;
	const token = (meta as Record<string, unknown>).progressToken;
	return typeof token === "string" || typeof token === "number" ? token : null;
}

/** Whether this call is answered over a stream, and so may block for `capMs`. */
export function streams(call: StreamCall): boolean {
	if (call.method !== "tools/call" || call.capMs <= TOOL_WAIT_CAP_MS) return false;
	const { name, arguments: args } = call.params;
	if (typeof name !== "string") return false;
	const needs = WAITING_TOOLS.get(name);
	if (needs === undefined || !call.scopes.includes(needs)) return false;
	const flag = WAITS_ONLY_WITH.get(name);
	if (flag && (args as Record<string, unknown> | undefined)?.[flag] !== true) return false;
	return call.accept?.includes(EVENT_STREAM) === true;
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
 * A write goes out every heartbeat as well as for each call to the callback:
 * progress under `token`, a comment when it is null.
 */
export function streamedResponse(
	token: ProgressToken | null,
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
					token === null
						? ": waiting\n\n"
						: event({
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
