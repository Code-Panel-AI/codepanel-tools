/**
 * `codepanel precision-audit owner/name [--week 2026-W43]`: the repository's
 * random-sample precision audit (GET /api/v1/precision-audit). The target
 * reading over the latest audited findings, each targeted bucket apart, then
 * one week's draw with the review page each finding is rated on. Read-only:
 * only a person's rating on that page, or a `/feedback` reply without
 * `--agent`, records an audit verdict.
 */
import type { PrecisionAudit } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { repoArg } from "./knowledgeArgs";
import { UsageError } from "./usageError";

export type PrecisionAuditCommand = { kind: "precision-audit"; repo: string; week?: string };

interface FlagReader {
	flag(name: string): string | undefined;
}

const PERCENT = 100;
const WEEK = /^\d{4}-W\d{2}$/;

export function parsePrecisionAudit(positionals: string[], r: FlagReader): PrecisionAuditCommand {
	const week = r.flag("week");
	if (week !== undefined && !WEEK.test(week)) {
		throw new UsageError("--week must be an ISO week such as 2026-W43");
	}
	return { kind: "precision-audit", repo: repoArg(positionals[0]), week };
}

export function executePrecisionAudit(
	command: PrecisionAuditCommand,
	client: CodePanelClient,
): Promise<PrecisionAudit> {
	return client.request<PrecisionAudit>("GET", "/precision-audit", {
		repo: command.repo,
		week: command.week,
	});
}

type Reading = PrecisionAudit["judged"];

function pct(rate: number): string {
	return `${Math.round(rate * PERCENT)}%`;
}

function precision(r: Pick<Reading, "precision" | "interval" | "audited">): string {
	if (r.precision === null || r.interval === null) return "no verdicts yet";
	return `${pct(r.precision)} [${Math.round(r.interval.low * PERCENT)}-${pct(r.interval.high)}]`;
}

function judgedLine(a: PrecisionAudit): string {
	const j = a.judged;
	const status =
		j.met === null
			? `not judged until ${a.target.sample} are audited`
			: j.met
				? "target met"
				: "target not met";
	return `Judged: ${j.audited} audited of ${a.target.sample}, precision ${precision(j)}; ${status}. ${j.awaitingAudit} drawn findings await a person.`;
}

function itemLine(i: PrecisionAudit["items"][number]): string {
	const name = [i.ref, i.prNumber === null ? null : `#${i.prNumber}`].filter(Boolean).join(" ");
	const where = i.line === null ? i.file : `${i.file}:${i.line}`;
	const verdict = i.verdict === null ? "awaiting" : i.verdict.replace("_", " ");
	const kind = i.kind === "targeted" ? " (targeted)" : "";
	const revised = i.bucket.startsWith(`${i.severity}/`) ? "" : ` (now ${i.severity})`;
	return `  ${name} ${i.bucket}${kind}${revised} ${where}: ${verdict}\n    ${i.message}\n    ${i.reviewUrl ?? "no review page"}`;
}

export function formatPrecisionAudit(a: PrecisionAudit): string {
	const capped =
		a.ratingsCapped > 0
			? ` ${a.ratingsCapped} drawn findings have too many raters to read and get no verdict.`
			: "";
	const cut = `${a.truncated ? " Only the newest draws were read." : ""}${capped}`;
	const lines = [
		`${a.repo} precision audit. Target: ${pct(a.target.precision)} at the 95% interval's lower bound over the latest ${a.target.sample} audited findings of the weekly draw.${cut}`,
		judgedLine(a),
	];
	if (a.targeted.length > 0) {
		lines.push("Targeted draws (reported apart, never in the target):");
		for (const t of a.targeted)
			lines.push(`  ${t.bucket}: ${t.audited} of ${t.drawn} audited, ${precision(t)}`);
	}
	if (a.week === null) {
		lines.push("Nothing drawn yet: the daily job draws each completed week.");
		return lines.join("\n");
	}
	lines.push(
		`Week ${a.week}. Rate each on its review page; an agent's rating does not count:`,
		...a.items.map(itemLine),
	);
	return lines.join("\n");
}
