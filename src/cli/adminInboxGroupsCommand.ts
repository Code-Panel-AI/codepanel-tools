/** Run and print `codepanel admin inbox --grouped`, `answer-group` and `resolve-group`; --json prints the whole response. */
import {
	type AdminGroupAnswer,
	type AdminInboxGroup,
	type AdminInboxGroups,
	answerInboxGroup,
	inboxGroups,
	resolveInboxGroup,
} from "@codepanel/client/adminInboxGroupsClient";
import type { CodePanelClient } from "@codepanel/client/client";
import { oneLine } from "./adminInboxFormat";
import type { InboxGroupCommand } from "./adminInboxGroupsArgs";

const HOUR_MS = 60 * 60 * 1000;
const DAY_HOURS = 24;

/** Group titles come from what agents and visitors wrote: no control characters reach the terminal. */
const clean = oneLine;

export function executeInboxGroups(
	command: InboxGroupCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (command.kind) {
		case "admin.inboxGroups":
			return inboxGroups(client, command.status);
		case "admin.answerGroup":
			return answerInboxGroup(client, {
				key: command.key,
				body: command.body,
				resolve: command.resolve,
				reason: command.reason,
			});
		case "admin.resolveGroup":
			return resolveInboxGroup(client, { key: command.key, reason: command.reason });
	}
}

function ago(ms: number, now: number): string {
	const hours = Math.max(0, Math.floor((now - ms) / HOUR_MS));
	return hours < DAY_HOURS ? `${hours}h ago` : `${Math.floor(hours / DAY_HOURS)}d ago`;
}

function groupLine(g: AdminInboxGroup, now: number): string {
	const reports = `${g.count} ${g.count === 1 ? "report" : "reports"}`;
	const waiting =
		g.oldestWaitingAt === null
			? ""
			: ` · oldest waiting ${ago(g.oldestWaitingAt, now).replace(" ago", "")}`;
	const overdue = g.overdue ? "  [overdue]" : "";
	const who = g.reporters.length > 0 ? `\n      from ${g.reporters.map(clean).join(", ")}` : "";
	return `  ${clean(g.title)} · ${reports} · newest ${ago(g.newestAt, now)}${waiting}${overdue}\n      key ${clean(g.key)}${who}`;
}

export function formatInboxGroups(i: AdminInboxGroups, now: number = Date.now()): string {
	const waiting = (i.counts.new ?? 0) + (i.counts.open ?? 0);
	return [
		`Inbox (${i.status}): ${waiting} waiting on us, ${i.groups.length} ${i.groups.length === 1 ? "group" : "groups"}`,
		...(i.groups.length === 0 ? ["  Nothing here."] : i.groups.map((g) => groupLine(g, now))),
		...(i.truncated ? ["  ...more tickets than were grouped (narrow --status)"] : []),
		...(i.groups.length > 0
			? [
					'Answer one: codepanel admin answer-group <key> --body "<text>" --reason "<why>" [--resolve]',
				]
			: []),
		"Add --json for the full report.",
	].join("\n");
}

function formatAction(r: AdminGroupAnswer, verb: string): string {
	const lines = r.results.map((t) =>
		t.ok
			? `  ${t.id}  ${verb} (${t.status ?? "done"}), audit ${t.auditId}`
			: `  ${t.id}  not changed: ${t.error ?? "unknown"}`,
	);
	return [
		`Group ${clean(r.key)}: ${r.done} ${verb}, ${r.failed} failed.`,
		...lines,
		r.nextAction,
	].join("\n");
}

export function formatInboxGroupCommand(command: InboxGroupCommand, result: unknown): string {
	switch (command.kind) {
		case "admin.inboxGroups":
			return formatInboxGroups(result as AdminInboxGroups);
		case "admin.answerGroup":
			return formatAction(
				result as AdminGroupAnswer,
				command.resolve ? "answered and resolved" : "answered",
			);
		case "admin.resolveGroup":
			return formatAction(result as AdminGroupAnswer, "resolved");
	}
}
