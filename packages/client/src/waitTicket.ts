/**
 * Waiting on a ticket until a person answers it (the `wait` MCP tool's kind
 * ticket): an agent that asked something through the Inbox blocks here
 * instead of polling get_ticket. It reads GET /tickets/get with a growing
 * interval and returns once the ticket closes, or at the deadline with the
 * ticket still open.
 */
import type { Ticket } from "./apiTypes";
import type { CodePanelClient } from "./client";

export interface WaitTicketResult {
	/** closed: answered, dismissed or withdrawn (see ticket.resolution); timeout: still open, call again. */
	status: "closed" | "timeout";
	ticket: Ticket;
	waitedMs: number;
}

export interface WaitTicketOptions {
	id: string;
	timeoutMs: number;
	signal?: AbortSignal;
	progress?: (message: string) => void;
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
}

const POLL_MIN_MS = 2_000;
const POLL_MAX_MS = 15_000;

const realSleep = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		signal?.addEventListener("abort", done, { once: true });
	});

export async function waitForTicket(
	client: Pick<CodePanelClient, "request">,
	o: WaitTicketOptions,
): Promise<WaitTicketResult> {
	const sleep = o.sleep ?? realSleep;
	const now = o.now ?? Date.now;
	const started = now();
	const deadline = started + o.timeoutMs;
	let delay = POLL_MIN_MS;
	for (;;) {
		const { ticket } = await client.request<{ ticket: Ticket }>("GET", "/tickets/get", {
			id: o.id,
		});
		const waitedMs = now() - started;
		if (ticket.state === "closed") return { status: "closed", ticket, waitedMs };
		o.progress?.("waiting for a person to answer");
		const left = deadline - now();
		if (left <= 0 || o.signal?.aborted) return { status: "timeout", ticket, waitedMs };
		await sleep(Math.min(delay, left), o.signal);
		if (o.signal?.aborted) return { status: "timeout", ticket, waitedMs: now() - started };
		delay = Math.min(delay * 2, POLL_MAX_MS);
	}
}
