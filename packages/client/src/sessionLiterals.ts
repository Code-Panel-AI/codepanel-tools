/**
 * A session is one piece of work on one repository, which may end in one
 * pull request (docs/one-product-plan.md). These are where one starts and
 * where its agent works.
 */

/** Where a session started: the app, the API, MCP, the CLI, an automation, or a pull request opened on GitHub without CodePanel. */
export const SESSION_ORIGINS = ["app", "api", "mcp", "cli", "automation", "github"] as const;
export type SessionOrigin = (typeof SESSION_ORIGINS)[number];

/** Where its agent works: on the person's Mac, or in a CodePanel sandbox. A GitHub session has none. */
export const SESSION_PLACES = ["this_mac", "cloud"] as const;
export type SessionPlace = (typeof SESSION_PLACES)[number];

export const INBOX_CATEGORIES = [
	"questions",
	"permissions",
	"reviews",
	"stops",
	"blocking",
	"alerts",
	"design",
] as const;

/**
 * An ask: something a session waits on a person for (docs/one-product-plan.md,
 * step 4). The inbox is the open asks. `permission` and `question` come from
 * a run's interrupt; `run_stop` is a run that ended needing the owner (its
 * budget, the plan, a stuck loop). `review_blocked` is a pull request whose
 * gate fails, for whichever agent wrote it; it leaves the session's status
 * alone, which already says there are findings to answer.
 */
export const ASK_KINDS = [
	"permission",
	"question",
	"run_stop",
	"review_escalation",
	"review_blocked",
	"review_paused",
	"decision",
	"ticket",
] as const;
export type AskKind = (typeof ASK_KINDS)[number];

/** Open until its source settles: the interrupt is answered or expires, the run ends, or the stop is dismissed or run again. */
export const ASK_STATES = ["open", "closed"] as const;
export type AskState = (typeof ASK_STATES)[number];

export const TICKET_CHOICE_MAX = 80;
export const TICKET_QUESTION_MAX = 300;
export const TICKET_DETAILS_MAX = 4_000;
/** Replies to agent questions share the same limit in Inbox and Tickets. */
export const REPLY_MAX_CHARS = 4_000;
export const TICKET_REPLY_MAX = REPLY_MAX_CHARS;

export const WORKSPACE_SEARCH = { words: 16, characters: 120 } as const;
export const TICKET_SEARCH = WORKSPACE_SEARCH;

/** How a ticket closed: a person answered or dismissed it, or the agent that opened it withdrew it. */
export const TICKET_RESOLUTIONS = ["answered", "dismissed", "withdrawn"] as const;
export type TicketResolution = (typeof TICKET_RESOLUTIONS)[number];

/** The handoff window documented in src/content/docs/pages/desktop-app.md. */
export const UNCLAIMED_TICKET_HOURS = 2;
export const TICKET_INBOX_REASONS = ["assigned", "escalated", "unclaimed", "claim_lapsed"] as const;
export type TicketInboxReason = (typeof TICKET_INBOX_REASONS)[number];

/** Who a ticket waits on: a person (the Inbox), or the account's agents, which claim it and answer or escalate it. */
export const TICKET_ASSIGNEES = ["person", "agents"] as const;
export type TicketAssignee = (typeof TICKET_ASSIGNEES)[number];
export type TicketQuestion = {
	question: string;
	details?: string;
	repo?: string;
	to: TicketAssignee;
	choices?: string[];
	suggestedChoice?: string;
};

/** Only a complete chat reference selects an item. Prose stays a text search. */
export function queueSearchReference(search: string) {
	const match = /^\[(ticket|inbox):([^\s\]]+)\]$/.exec(search.trim());
	if (!match?.[2]) return;
	try {
		const id = decodeURIComponent(match[2]);
		if (match[1] === "ticket") {
			if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
				return { kind: "ticket" as const, id: id.toLowerCase() };
		} else if (id.length <= 512 && /^[\w-]+:.+$/s.test(id) && !id.includes("\0")) {
			return { kind: "inbox" as const, id };
		}
	} catch {
		// Incomplete percent escapes while pasting or editing are literal text.
	}
}
