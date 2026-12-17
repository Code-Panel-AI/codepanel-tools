/**
 * The client side of the local runner's event socket for the CLI and MCP
 * server, written here rather than imported because the tools ship on
 * their own (tools/export): the ticket's shape and the socket's messages
 * mirror apps/runner/ticket.ts and apps/runner/protocol.ts, and
 * runSocket.backend.test.ts checks them against the runner itself. No
 * node module here: the hosted MCP server, in the Worker, bundles this file;
 * minting a ticket is localRunner.ts's.
 */
const REFUSED_CLOSE_CODE = 4401;

/** A run event as far as a waiter reads it. */
export interface RunEventLite {
	seq: number;
	type: string;
	status?: string;
}

export interface SocketLike {
	onopen: (() => void) | null;
	onmessage: ((event: { data: unknown }) => void) | null;
	onclose: ((event: { code: number }) => void) | null;
	send(data: string): void;
	close(): void;
}

export interface FollowOptions {
	url: string;
	runId: string;
	afterSeq: number;
	ticket: string;
	onEvents: (events: readonly RunEventLite[]) => void;
	/** The socket closed: refused (a bad ticket) or dropped. */
	onClose: (refused: boolean) => void;
	createSocket?: (url: string) => SocketLike;
}

function eventsOf(data: unknown): RunEventLite[] | null {
	if (typeof data !== "string") return null;
	try {
		const message = JSON.parse(data) as { type?: string; events?: RunEventLite[] };
		return message.type === "events" && Array.isArray(message.events) ? message.events : null;
	} catch {
		return null;
	}
}

/** One connection: sends the resume message, hands over each batch, and returns a stop. */
export function followRun(o: FollowOptions): () => void {
	const ws = o.createSocket?.(o.url) ?? (new WebSocket(o.url) as unknown as SocketLike);
	let open = true;
	ws.onopen = () =>
		ws.send(
			JSON.stringify({ type: "resume", runId: o.runId, afterSeq: o.afterSeq, ticket: o.ticket }),
		);
	ws.onmessage = (event) => {
		const events = eventsOf(event.data);
		if (open && events) o.onEvents(events);
	};
	ws.onclose = (event) => {
		if (!open) return;
		open = false;
		o.onClose(event.code === REFUSED_CLOSE_CODE);
	};
	return () => {
		open = false;
		ws.close();
	};
}
