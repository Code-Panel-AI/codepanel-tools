/**
 * `codepanel task handoffs [--session <id>] [--repo <owner/name>] [--limit <n>]`
 * lists handed-off tasks with their reports (GET /api/v1/tasks/handoffs,
 * docs/handoff-plan.md), and the report lines `task get` prints for one.
 */

import type { CodePanelClient } from "@codepanel/client/client";
import { repoArg } from "./tokens";
import { UsageError } from "./usageError";

export interface HandoffsCommand {
	kind: "task.handoffs";
	session?: string;
	repo?: string;
	limit?: number;
}

interface Report {
	verification?: string;
	landing?: string;
	state: string;
	summary: string | null;
	nextAction: string;
}

interface Handoff {
	id: string;
	title: string;
	status: string;
	repo?: string | null;
	report?: Report;
}

interface FlagReader {
	flag(name: string): string | undefined;
}

export function parseHandoffs(r: FlagReader): HandoffsCommand {
	const raw = r.flag("limit");
	if (raw !== undefined && !/^[1-9]\d*$/.test(raw))
		throw new UsageError("--limit must be a whole number");
	const session = r.flag("session")?.trim();
	if (session === "")
		throw new UsageError("--session needs the key the handoff was sent with, such as a branch");
	const repo = r.flag("repo");
	return {
		kind: "task.handoffs",
		...(session ? { session } : {}),
		...(repo === undefined ? {} : { repo: repoArg(repo) }),
		...(raw === undefined ? {} : { limit: Number(raw) }),
	};
}

export function executeHandoffs(
	command: HandoffsCommand,
	client: CodePanelClient,
): Promise<unknown> {
	const { kind: _, ...query } = command;
	return client.request<{ handoffs: Handoff[] }>("GET", "/tasks/handoffs", query);
}

/** Another agent's text with terminal control sequences removed, newlines and tabs kept. */
export const printable = (text: string): string =>
	// biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point
	text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");

/** A delegated task's report (apps/api handoff.ts), when it has one. */
export function reportLines(task: object): string[] {
	const report = (task as { report?: Report }).report;
	if (!report) return [];
	return [
		`Report: ${report.state}. Next: ${report.nextAction}`,
		...(report.verification ? [`Checks: ${report.verification}.`] : []),
		...(report.landing ? [`Landing: ${report.landing}.`] : []),
		...(report.summary ? [`Summary (the cloud agent's words): ${printable(report.summary)}`] : []),
	];
}

export function formatHandoffs(result: unknown): string {
	const { handoffs } = result as { handoffs: Handoff[] };
	if (handoffs.length === 0) return "No handoffs.";
	return handoffs
		.map((h) =>
			[
				`${h.id} ${h.status} on ${h.repo ?? "a removed repository"}: ${printable(h.title)}`,
				...reportLines(h).map((line) => `  ${line}`),
			].join("\n"),
		)
		.join("\n");
}
