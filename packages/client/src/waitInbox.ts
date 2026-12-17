/**
 * Waiting on the owner's inbox until something new waits on them, for the
 * `wait_for_inbox` MCP tool and `codepanel inbox --wait`. A main session
 * (the one agent a person talks to while teams of agents work) blocks here
 * instead of polling, and wakes only for what the autopilot could not
 * settle on its own.
 *
 * "New" is by key: each item's id with the targets it holds, hashed, so a
 * permission group that was answered and comes back for other interrupts
 * counts as new, while an item the caller already knows about (and left for
 * the person) does not wake it again. The caller passes back the `known`
 * keys the previous call returned. The wait reads GET /inbox with a growing
 * interval, so it works on either backend and needs nothing new on the
 * server.
 */
import type { Inbox } from "./apiTypes";
import type { CodePanelClient } from "./client";

/** An older server ignores filters. Never offer its broader permission groups for a scoped answer. */
export async function readInbox(
	client: CodePanelClient,
	filters: {
		category?: Inbox["category"];
		activity?: "recent";
		activitySince?: number;
		activityCursor?: string;
		stats?: "live";
		cursor?: string;
		repo?: string;
		item?: string;
		search?: string;
	},
) {
	const query = { ...filters, search: filters.search?.trim() || undefined };
	const result = await client.request<Inbox>("GET", "/inbox", query);
	if (
		query.activityCursor !== result.briefing?.cursor ||
		(query.activitySince !== undefined && result.briefing?.since !== query.activitySince) ||
		query.category !== result.category ||
		((query.repo || query.item || query.search || query.cursor) && !result.scoped) ||
		(query.cursor !== undefined && result.nextCursor === undefined)
	)
		throw new Error(
			"The server did not apply the Inbox filters. Update the server or list the entire inbox.",
		);
	return result;
}

export type InboxItem = Inbox["items"][number];
export type KeyedInboxItem = InboxItem & { key: string };

export interface WaitInboxResult {
	/** needs_you: `fresh` holds items not in `known`; timeout: nothing new yet, call again. */
	status: "needs_you" | "timeout";
	/** The items not in the `known` the call was given, most blocking first. */
	fresh: KeyedInboxItem[];
	/** Every item's key as the inbox stands now: pass it back as `known`. */
	known: string[];
	/** How many items wait in all, fresh or not. */
	waiting: number;
	cut: boolean;
	stats: Inbox["stats"];
	waitedMs: number;
}

export interface WaitInboxOptions {
	known: readonly string[];
	timeoutMs: number;
	signal?: AbortSignal;
	progress?: (message: string) => void;
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
}

const POLL_MIN_MS = 2_000;
const POLL_MAX_MS = 10_000;
/** FNV-1a's 32-bit offset basis and a second one, for two independent halves. */
const FNV_OFFSETS = [0x811c9dc5, 0x050c5d1f] as const;
const FNV_PRIME = 0x01000193;
const HEX = 16;
const HALF_LENGTH = 8;
/** A key's length: 64 bits in hex, so a new item colliding with a known one, which would never wake the wait, is out of reach. */
export const INBOX_KEY_LENGTH = HALF_LENGTH * 2;
/** The longest wait one call takes, as the MCP tools' MAX_WAIT_SECONDS. */
export const MAX_INBOX_WAIT_SECONDS = 600;
/** The most keys one wait takes: more than one inbox read holds (MAX_INBOX_INTERRUPTS and the per-kind caps). */
export const MAX_KNOWN_KEYS = 500;

function fnv1a(text: string, offset: number): string {
	let h = offset;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, FNV_PRIME) >>> 0;
	}
	return h.toString(HEX).padStart(HALF_LENGTH, "0");
}

/** Short, stable keys an agent can hand back cheaply. */
function hash(text: string): string {
	return FNV_OFFSETS.map((offset) => fnv1a(text, offset)).join("");
}

/** An item's key: its id and the runs and interrupts it holds, in a stable order. */
export function inboxItemKey(item: InboxItem): string {
	const targets = item.targets.map((t) => `${t.runId}:${t.interruptId ?? ""}`).sort();
	return hash([item.id, ...targets].join("\u0000"));
}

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

function resultOf(inbox: Inbox, known: ReadonlySet<string>, waitedMs: number): WaitInboxResult {
	const keyed = inbox.items.map((item) => ({ ...item, key: inboxItemKey(item) }));
	const fresh = keyed.filter((item) => !known.has(item.key));
	return {
		status: fresh.length > 0 ? "needs_you" : "timeout",
		fresh,
		known: keyed.map((item) => item.key),
		waiting: keyed.length,
		cut: inbox.cut,
		stats: inbox.stats,
		waitedMs,
	};
}

export async function waitForInbox(
	client: Pick<CodePanelClient, "request">,
	o: WaitInboxOptions,
): Promise<WaitInboxResult> {
	const sleep = o.sleep ?? realSleep;
	const now = o.now ?? Date.now;
	const started = now();
	const deadline = started + o.timeoutMs;
	const known = new Set(o.known);
	let delay = POLL_MIN_MS;
	for (;;) {
		const inbox = await client.request<Inbox>("GET", "/inbox");
		const result = resultOf(inbox, known, now() - started);
		if (result.status === "needs_you") return result;
		o.progress?.(`${result.waiting} waiting, none new`);
		const left = deadline - now();
		if (left <= 0 || o.signal?.aborted) return result;
		// The last sleep is cut to the deadline, so the final read lands on it rather than a poll early.
		await sleep(Math.min(delay, left), o.signal);
		if (o.signal?.aborted) return { ...result, waitedMs: now() - started };
		delay = Math.min(delay * 2, POLL_MAX_MS);
	}
}
