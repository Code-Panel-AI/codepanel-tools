/**
 * `codepanel inbox` prints what waits on the owner across the account's
 * runs, most blocking first, with the stats line (GET /inbox).
 * `codepanel inbox answer allow|deny <runId:interruptId...>` answers many
 * interrupts in one call (POST /inbox/answer), and `codepanel inbox dismiss
 * <runId> [--undo]` takes an ended run's item out or puts it back. The
 * same calls as the MCP inbox tools (packages/mcp-tools/src/inboxTools.ts).
 * `codepanel inbox --wait [--known k1,k2] [--timeout s]` blocks until
 * something new waits on you, as wait_for_inbox does.
 */

import type {
	Inbox,
	InboxAnswered,
	InboxDismissed,
	Ticket,
	TicketList,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { wakeLocalRunner } from "@codepanel/client/localRunner";
import { formatSpend } from "@codepanel/client/money";
import { INBOX_CATEGORIES, type TicketQuestion } from "@codepanel/client/sessionLiterals";
import {
	INBOX_KEY_LENGTH,
	MAX_INBOX_WAIT_SECONDS,
	MAX_KNOWN_KEYS,
	readInbox,
	type WaitInboxResult,
	waitForInbox,
} from "@codepanel/client/waitInbox";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

type Target = { runId: string; interruptId: string };

export type InboxCommand =
	| {
			kind: "inbox";
			category?: Inbox["category"];
			activity?: "recent";
			activitySince?: number;
			activityCursor?: string;
			stats?: "live";
			cursor?: string;
			repo?: string;
			search?: string;
			item?: string;
	  }
	| { kind: "inbox.openTicket"; body: TicketQuestion }
	| { kind: "inbox.tickets"; filters: Record<string, string> }
	| { kind: "inbox.wait"; known: string[]; timeoutSeconds: number }
	| { kind: "inbox.answer"; answer: "allow" | "deny"; targets: Target[]; agent?: string }
	| { kind: "inbox.dismiss"; runId: string; undo: boolean };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

export function parseTickets(rest: string[], r: FlagReader): InboxCommand {
	if (rest[0] === "open") {
		const [, question, ...choices] = rest;
		if (!question?.trim() || choices.length > 2 || choices.some((c) => !c.trim()))
			throw new UsageError('expected tickets open "question" [choice1 [choice2]]');
		const to = r.flag("assignee") ?? "person";
		if (to !== "person" && to !== "agents")
			throw new UsageError("--assignee takes person or agents");
		return {
			kind: "inbox.openTicket",
			body: {
				question,
				choices,
				to,
				repo: r.flag("repo"),
				details: r.flag("details"),
				suggestedChoice: r.flag("suggested-choice"),
			},
		};
	}
	noExtra(rest);
	const filters: Record<string, string> = { kind: "ticket" };
	for (const name of ["assignee", "kind", "state", "repo", "search", "cursor", "limit"]) {
		const value = r.flag(name);
		if (value !== undefined) filters[name] = value;
	}
	return { kind: "inbox.tickets", filters };
}

const TARGET = /^([^:\s]+):([^:\s]+)$/;
const MS = 1000;
const DEFAULT_WAIT_SECONDS = 300;

function categoryOf(value?: string) {
	if (value === undefined) return;
	const category = INBOX_CATEGORIES.find((option) => option === value);
	if (!category)
		throw new UsageError(
			"--category takes questions, permissions, reviews, stops, blocking, alerts or design",
		);
	return category;
}

function parseWait(r: FlagReader): InboxCommand {
	if (r.flag("activity-cursor") !== undefined)
		throw new UsageError("Use --activity-cursor without --wait.");
	if (r.flag("since") !== undefined)
		throw new UsageError("Use --since without --wait to read finished work.");
	if (r.flag("category") !== undefined)
		throw new UsageError("--wait covers the entire Inbox. Omit --category.");
	if (r.flag("cursor") !== undefined)
		throw new UsageError("Use --cursor without --wait to read the next batch.");
	const timeout = r.flag("timeout");
	const seconds = timeout === undefined ? DEFAULT_WAIT_SECONDS : Number(timeout);
	if (timeout !== undefined && (!/^[1-9]\d*$/.test(timeout) || seconds > MAX_INBOX_WAIT_SECONDS)) {
		throw new UsageError(
			`--timeout must be a whole number of seconds, at most ${MAX_INBOX_WAIT_SECONDS}`,
		);
	}
	const known = (r.flag("known") ?? "").split(",").filter((k) => k.length > 0);
	if (known.length > MAX_KNOWN_KEYS)
		throw new UsageError(`--known takes at most ${MAX_KNOWN_KEYS} keys`);
	if (known.some((k) => k.length > INBOX_KEY_LENGTH)) {
		throw new UsageError(
			`--known keys are ${INBOX_KEY_LENGTH} characters, as the last wait printed them`,
		);
	}
	return { kind: "inbox.wait", known, timeoutSeconds: seconds };
}

function targetOf(arg: string): Target {
	const match = TARGET.exec(arg);
	if (!match?.[1] || !match[2]) throw new UsageError(`expected runId:interruptId, got ${arg}`);
	return { runId: match[1], interruptId: match[2] };
}

/** `positionals` are what follows `inbox`. */
export function parseInbox(positionals: string[], r: FlagReader): InboxCommand {
	const [verb, first, ...rest] = positionals;
	if (verb !== undefined && r.flag("activity-cursor") !== undefined)
		throw new UsageError(
			"Use --activity-cursor with inbox --since to read finished work, without a subcommand.",
		);
	if (verb === undefined)
		return r.bool("wait")
			? parseWait(r)
			: {
					kind: "inbox",
					category: categoryOf(r.flag("category")),
					cursor: r.flag("cursor"),
					repo: r.flag("repo"),
					search: r.flag("search"),
					item: r.flag("item"),
					...activityWindow(r),
					activity: r.bool("activity") ? "recent" : undefined,
					stats: r.bool("live-stats") ? "live" : undefined,
				};
	if (verb === "answer") {
		if (first !== "allow" && first !== "deny") throw new UsageError("expected allow or deny");
		if (rest.length === 0) throw new UsageError("expected at least one runId:interruptId");
		return {
			kind: "inbox.answer",
			answer: first,
			targets: rest.map(targetOf),
			agent: r.flag("agent"),
		};
	}
	if (verb === "dismiss") {
		noExtra(rest);
		if (!first) throw new UsageError("expected a run id");
		return { kind: "inbox.dismiss", runId: first, undo: r.bool("undo") };
	}
	throw new UsageError("expected inbox, inbox answer or inbox dismiss");
}

export async function executeInbox(
	command: InboxCommand,
	client: CodePanelClient,
	wake: () => Promise<boolean> = () => wakeLocalRunner(),
): Promise<unknown> {
	switch (command.kind) {
		case "inbox.openTicket":
			return client.request<{ ticket: Ticket }>("POST", "/tickets", command.body);
		case "inbox.tickets":
			return client.request<TicketList>("GET", "/tickets/list", command.filters);
		case "inbox":
			return readInbox(client, {
				category: command.category,
				cursor: command.cursor,
				repo: command.repo,
				search: command.search,
				item: command.item,
				activity: command.activity,
				activitySince: command.activitySince,
				activityCursor: command.activityCursor,
				stats: command.stats,
			});
		case "inbox.wait":
			return waitForInbox(client, { known: command.known, timeoutMs: command.timeoutSeconds * MS });
		case "inbox.answer": {
			const answered = await client.request<InboxAnswered>("POST", "/inbox/answer", {
				targets: command.targets,
				answer: command.answer,
				agent: command.agent ?? process.env.CODEPANEL_AGENT,
			});
			// The answers are recorded; a wake that fails only leaves the runner to its next check.
			await wake().catch(() => false);
			return answered;
		}
		case "inbox.dismiss":
			return client.request<InboxDismissed>("POST", "/inbox/dismiss", {
				runId: command.runId,
				undo: command.undo,
			});
	}
}

type Item = Inbox["items"][number];

function itemLines(item: Item): string[] {
	const targets = item.targets.map((t) =>
		t.interruptId ? `${t.runId}:${t.interruptId}` : t.runId,
	);
	const subjectLine =
		targets.length > 0
			? `  targets ${targets.join(" ")}`
			: item.subject?.artifactId
				? `  artifact ${item.subject.artifactId}${item.subject.repo ? ` (${item.subject.repo})` : ""}`
				: `  targets `;
	return [
		`${item.kind} (blocks ${item.blocks}): ${item.summary} [${item.id}]`,
		...(item.ticket?.escalation ? [`  ${item.ticket.escalation}`] : []),
		...(item.deadlineAt
			? [
					`  ${item.blocks > 1 ? "first deadline" : "deadline"} ${new Date(item.deadlineAt).toISOString()}`,
				]
			: []),
		...(item.ticket ? [] : [subjectLine]),
		`  next: ${item.nextAction}`,
	];
}

function activityWindow(r: FlagReader) {
	const activityCursor = r.flag("activity-cursor")?.trim();
	const activitySince = startTime(r.flag("since"));
	if (activityCursor !== undefined) {
		if (!activityCursor) throw new UsageError("--activity-cursor needs a value");
		if (activitySince === undefined)
			throw new UsageError(
				"Repeat --since with the original start time when using --activity-cursor.",
			);
	}
	return { activityCursor, activitySince };
}

function startTime(value?: string) {
	if (value === undefined) return;
	if (!/^(0|[1-9]\d{0,14})$/.test(value))
		throw new UsageError("Use --since with epoch milliseconds");
	return Number(value);
}

function briefingLines({ briefing }: Inbox): string[] {
	if (!briefing) return [];
	const lines = [
		`Finished work · ${new Date(briefing.since).toISOString()} to ${new Date(briefing.through).toISOString()} · ${briefing.tasks.length} tasks`,
	];
	if (briefing.more || briefing.cursor) lines.push("Results and costs for this batch only");
	if (briefing.nextCursor)
		lines.push(
			`Older attempts · repeat with --since ${briefing.since} --activity-cursor ${briefing.nextCursor} and the same project`,
		);
	for (const task of briefing.tasks) {
		const latest = task.attempts[0];
		if (!latest) continue;
		lines.push(
			`${latest.repo} · ${latest.title} · ${latest.status} · ${formatSpend(task.usd)} · ${latest.taskId}`,
		);
		for (const row of task.attempts) {
			lines.push(`  ${row.model} · ${row.status} · ${formatSpend(row.usd)} · ${row.nextAction}`);
		}
	}
	return lines;
}

function statsLine({ stats }: Inbox): string {
	const merge = stats.mergeSkipped
		? "merge history skipped"
		: stats.mergeRate === null
			? "no merges yet"
			: `${Math.round(stats.mergeRate * 100)}% merged of ${stats.mergeSample}`;
	const partial = stats.counted ? "" : " (still counting)";
	return `${stats.running} running, ${stats.queued} queued, ${stats.waiting} waiting on you, ${stats.succeededToday} succeeded today${partial}; ${merge}; ${formatSpend(stats.spentTodayUsd)} of ${formatSpend(stats.dayCapUsd)} today`;
}

function waitLines(w: WaitInboxResult): string[] {
	const head =
		w.status === "needs_you"
			? `${w.fresh.length} new of ${w.waiting} waiting on you.`
			: `Nothing new after ${Math.round(w.waitedMs / MS)}s; ${w.waiting} waiting on you. Run it again to keep waiting.`;
	const fresh = w.fresh.flatMap((item) => {
		const [first, ...rest] = itemLines(item);
		return [`[${item.key}] ${first}`, ...rest];
	});
	const cut = w.cut
		? [
				"More wait than one read holds, and a new item past the cut stays out of view: settle some first.",
			]
		: [];
	const known = w.known.length > 0 ? [`--known ${w.known.join(",")}`] : [];
	return [head, ...fresh, ...cut, ...known];
}

export function formatInbox(command: InboxCommand, result: unknown): string {
	switch (command.kind) {
		case "inbox.wait":
			return waitLines(result as WaitInboxResult).join("\n");
		case "inbox.openTicket": {
			const { ticket } = result as { ticket: Ticket };
			return [ticket.id, ticket.state, ticket.assignee, ticket.repo, ticket.question]
				.filter(Boolean)
				.join(" · ");
		}
		case "inbox.tickets": {
			const { tickets, nextCursor } = result as TicketList;
			if (!tickets.length) return "No matching tickets.";
			const rows = tickets.map((t) =>
				[
					t.id,
					t.state,
					t.assignee,
					t.inboxReason && `Inbox (${t.inboxReason.replace("_", " ")})`,
					t.repo,
					t.question,
					t.escalation,
				]
					.filter(Boolean)
					.join(" · "),
			);
			if (nextCursor) rows.push(`More tickets with the same filters and --cursor ${nextCursor}`);
			return rows.join("\n");
		}
		case "inbox": {
			const inbox = result as Inbox;
			const items = inbox.items.flatMap(itemLines);
			const filtered =
				command.category || command.cursor || command.item || command.repo || command.search;
			const empty =
				items.length === 0
					? [
							filtered || inbox.cut
								? "No matching requests in this batch."
								: "Nothing waits on you.",
						]
					: [];
			const cut = inbox.cut
				? [
						inbox.totals
							? `Showing ${inbox.items.length} of ${inbox.totals.waiting} items. Some requests are outside this batch.`
							: "More requests may match.",
						inbox.nextCursor
							? `Next batch with the same filters: --cursor ${inbox.nextCursor}`
							: "Narrow with --repo, --search or --item.",
					]
				: [];
			const runs = inbox.activity
				? [...inbox.activity.active, ...inbox.activity.recent].map(
						(r) =>
							`${r.status} · ${r.repo} · ${r.title} · ${Math.max(0, Math.floor(((r.endedAt ?? inbox.asOf ?? Date.now()) - r.startedAt) / MS))}s · ${formatSpend(r.usd)} · ${r.nextAction}`,
					)
				: [];
			return [...items, ...empty, ...cut, statsLine(inbox), ...runs, ...briefingLines(inbox)].join(
				"\n",
			);
		}
		case "inbox.answer": {
			const { answered, failed, results } = result as InboxAnswered;
			const refused = results
				.filter((r) => !r.ok)
				.map((r) => `  ${r.runId}:${r.interruptId} ${r.reason ?? "refused"}: ${r.error ?? ""}`);
			return [`${answered} answered ${command.answer}, ${failed} refused.`, ...refused].join("\n");
		}
		case "inbox.dismiss": {
			const { before, after } = result as InboxDismissed;
			const was = before.attention ?? "not in the inbox";
			const now = after.attention ?? "not in the inbox";
			return `${after.runId} was ${was}; now ${now}.`;
		}
	}
}
