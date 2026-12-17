import type { Inbox } from "@codepanel/client/apiTypes";
import {
	agentLabel,
	productionLabel,
	productionUrl,
	summarizeBriefing,
} from "@codepanel/client/briefing";
import { formatSpend } from "@codepanel/client/money";
export function briefingLines({ briefing }: Inbox): string[] {
	if (!briefing) return [];
	const lines = [briefing.more || briefing.cursor ? "Outcomes in this batch" : "Outcomes"];
	const totals = summarizeBriefing(briefing.tasks);
	lines.push(
		`Recorded ${formatSpend(totals.usd)} · ${totals.interruptions} interruptions · ${totals.recovered} recovered · ${totals.merged} merged · ${totals.verified} verified live · ${totals.failed} failed production workflows`,
		`Per merge ${totals.perMerge === null ? "—" : formatSpend(totals.perMerge)} · per verified PR ${totals.perVerified === null ? "—" : formatSpend(totals.perVerified)} · external and subscription costs may be unknown`,
	);
	for (const agent of totals.agents)
		lines.push(
			`${agent.name} · ${agent.attempts} ${agent.attempts === 1 ? "attempt" : "attempts"} · ${formatSpend(agent.usd)}`,
		);
	const seen = new Set<string>();
	for (const task of briefing.tasks) {
		for (const row of task.attempts) {
			if (!row.prNumber) continue;
			const ref = `${row.repo}#${row.prNumber}`;
			lines.push(`  ${ref} · task ${row.taskId} · run ${row.runId} · ${agentLabel(row)}`);
			if (seen.has(ref)) continue;
			seen.add(ref);
			lines.push(`  ${ref} · ${row.pull?.state ?? "status unknown"}`);
			if (row.pull?.state === "merged")
				lines.push(
					`  ${productionLabel(row)} ${productionUrl(row) ?? ""} ${row.pull.production ? new Date(row.pull.production.reportedAt).toISOString() : ""}`.trimEnd(),
				);
		}
	}
	return lines;
}
