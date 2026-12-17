import type { RunDetail } from "@codepanel/client/apiTypes";
import { formatSpend } from "@codepanel/client/money";
import { problemLines } from "./problemText";

export function detailText(d: RunDetail): string {
	const r = d.run;
	const head = `${r.id} ${r.status}${r.outcome ? ` (${r.outcome})` : ""} on ${d.task.repo ?? "a removed repository"}: ${d.task.title}`;
	const waiting = d.waiting.map((i) => `  waiting ${i.interruptId}: ${i.summary}`);
	const diff = d.diff
		? [
				`  diff ${d.diff.branch}: ${d.diff.filesChanged} files, +${d.diff.insertions} -${d.diff.deletions}`,
			]
		: [];
	const problem = r.problem ? problemLines(r.problem, "  ") : [];
	const rest = [...publishLines(d), ...agentLines(d), ...runnerLine(d)];
	const ws = r.sandbox?.workspace;
	if (ws && d.task.repo && ws.expiresAt > Date.now())
		rest.push(
			`  workspace ${ws.baseBranch}@${ws.baseSha.slice(0, 8)} until ${new Date(ws.expiresAt).toISOString()} · codepanel task delegate ${d.task.repo} --fork-run ${r.id} --title <title> <prompt>`,
		);
	return [head, ...problem, ...waiting, ...diff, ...rest].join("\n");
}

/** What the runner's publish step did: the pull request, the branch alone, or why nothing went up. */
function publishLines(d: RunDetail): string[] {
	const p = d.run.publish;
	if (!p) return [];
	const pr = d.run.prNumber === null ? "" : ` #${d.run.prNumber}`;
	const what = p.state === "failed" ? "not pushed" : `${p.state.replace(/_/g, " ")}${pr}`;
	const where = p.prUrl ?? p.branch;
	const lines = [`  publish ${what}${where === null ? "" : `: ${where}`}`];
	if (p.reason !== null) lines.push(`    why: ${p.reason}`);
	if (p.nextAction !== null) lines.push(`    next: ${p.nextAction}`);
	return lines;
}

/** A team run's subagents: model and spend, and each review's verdict, cost and why. */
function agentLines(d: RunDetail): string[] {
	return d.agents.flatMap((a) => {
		const line = `  agent ${a.nodeId} ${a.provider}/${a.modelId} ${formatSpend(a.usd)}`;
		const r = a.review;
		if (!r) return [line];
		const why = r.note ? `: ${r.note}` : "";
		return [line, `    review ${r.verdict} ${formatSpend(r.usd)}${why}`];
	});
}

/** Said only while the run is unfinished and its runner has stopped checking in: no one is working it. */
function runnerLine(d: RunDetail): string[] {
	if (d.run.endedAt !== null || d.runner.state !== "offline") return [];
	const seen =
		d.runner.lastSeenAt === null ? "" : ` since ${new Date(d.runner.lastSeenAt).toISOString()}`;
	return [`  runner offline${seen}: start the desktop app or \`bun run runner\` to resume`];
}
