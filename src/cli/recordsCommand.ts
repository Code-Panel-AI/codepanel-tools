/**
 * `codepanel records [--days 30|90] [--source all|own|external] [--detail] [--limit n] [--cursor c]`:
 * each coding agent's record (GET /api/v1/autopilot/records), the figures
 * /autopilot/records shows: external agents by their review, ours by their
 * runs as well. The server checks the values, so a bad one comes
 * back with the call to make instead.
 */
import type { AgentRecords } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";

export interface RecordsCommand {
	kind: "records";
	days?: string;
	source?: string;
	detail: boolean;
	limit?: string;
	cursor?: string;
}

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

const PERCENT = 100;

export function parseRecords(rest: string[], r: FlagReader): RecordsCommand {
	noExtra(rest);
	return {
		kind: "records",
		days: r.flag("days"),
		source: r.flag("source"),
		detail: r.bool("detail"),
		limit: r.flag("limit"),
		cursor: r.flag("cursor"),
	};
}

export function executeRecords(command: RecordsCommand, client: CodePanelClient): Promise<unknown> {
	const { kind: _, detail, ...rest } = command;
	return client.request<AgentRecords>("GET", "/autopilot/records", {
		...rest,
		detail: detail || undefined,
	});
}

type Figure = AgentRecords["account"]["fixed"];
type Agent = AgentRecords["agents"][number];
type Runs = NonNullable<Agent["runs"]>;
const MS_PER_MINUTE = 60_000;

function share(f: Figure): string {
	if (f.value === null) return "-";
	return `${Math.round(f.value * PERCENT)}%${f.low ? "?" : ""} (n=${f.n})`;
}

function mean(f: Figure, prefix = ""): string {
	if (f.value === null) return "-";
	return `${prefix}${f.value.toFixed(2)}${f.low ? "?" : ""}`;
}

function line(name: string, f: AgentRecords["account"]): string {
	return `  ${name}: ${f.prs} PRs, ${f.merged} merged, ${f.findings} findings; fixed ${share(f.fixed)}, disputed ${share(f.disputed)}, rounds ${mean(f.rounds)}, green after round 1 ${share(f.greenAfterRound1)}, spend/PR ${mean(f.spendPerPr, "$")}`;
}

/** Our agent's runs: "Worker (own, worker, <id>): 4 tasks, 3 changes ...". */
function runsLine(a: Agent, runs: Runs): string {
	const ms = runs.msPerChange;
	const time =
		ms.value === null ? "-" : `${(ms.value / MS_PER_MINUTE).toFixed(1)}${ms.low ? "?" : ""}`;
	const name = `${a.name ?? "removed agent"} (own${a.role ? `, ${a.role}` : ""}, ${a.agent})`;
	return `  ${name}: ${runs.tasks} tasks, ${runs.changes} changes (${runs.merged} by merged PR); first try ${share(runs.firstTry)}, ${mean(runs.usdPerChange, "$")}/change, ${time} min/change, ${runs.ownerInterrupts} owner interrupts`;
}

function agentLines(a: Agent): string[] {
	if (!a.runs) return [line(a.agent, a.figures)];
	const review = a.figures.prs > 0 ? [line("    review", a.figures)] : [];
	return [runsLine(a, a.runs), ...review];
}

/** The command for the next page: the same window, detail and limit, from the cursor. */
function nextPage(command: RecordsCommand, r: AgentRecords, cursor: string): string {
	const detail = command.detail ? " --detail" : "";
	const source = r.source === "all" ? "" : ` --source ${r.source}`;
	const limit = command.limit ? ` --limit ${command.limit}` : "";
	return `codepanel records --days ${r.days}${source}${detail}${limit} --cursor ${cursor}`;
}

export function formatRecords(command: RecordsCommand, result: unknown): string {
	const r = result as AgentRecords;
	const lines = [
		`Agent records, last ${r.days} days (? marks a sample under ${r.minFindings} findings or ${r.minPrs} merged PRs):`,
		line("account", r.account),
		...r.agents.flatMap(agentLines),
	];
	if (r.agents.length === 0) lines.push("  No agent rated a finding or ended a run in the window.");
	if (r.agents.some((a) => a.runs)) {
		lines.push(
			"A change is a task whose pull request merged or, for a task that opened none, whose run succeeded with a commit.",
		);
	}
	if (r.nextCursor) lines.push(`More: ${nextPage(command, r, r.nextCursor)}`);
	if (r.truncated) lines.push("Only the newest pull requests were read.");
	return lines.join("\n");
}
