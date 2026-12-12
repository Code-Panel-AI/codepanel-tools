/** Text for the review commands' results: findings, rounds and questions. */
import type { FindingList, Question, RoundDetail, RoundSummary } from "@codepanel/client/client";
import { alsoAt, loc, nextRoundLine } from "./reviewCommand";

const when = (ms: number | null) => (ms === null ? "—" : new Date(ms).toISOString().slice(0, 16));
function progressLines(p: FindingList["progress"]) {
	if (!p) return [];
	const estimate = p.nextRoundEstimate;
	return [
		`Latest round ${p.sessionId} · ${p.status}`,
		...p.reviewers.map((r) => `  ${r.name}${r.modelId ? ` (${r.modelId})` : ""} · ${r.status}`),
		estimate ? nextRoundLine(estimate.usd, estimate.sample) : "Similar round estimate unavailable",
	];
}

function evidence(f: FindingList["findings"][number]) {
	if (!f.lineSha) return "";
	const lines = [`Raised by ${f.agentNames.join(", ") || "the orchestrator"}`];
	if (f.peerCheck) {
		const { keep, reject, forReason, againstReason } = f.peerCheck;
		lines.push(`Peer votes ${keep} keep, ${reject} reject`);
		if (forReason) lines.push(`Keep · ${forReason}`);
		if (againstReason) lines.push(`Reject · ${againstReason}`);
	}
	if (f.excerpt) {
		const { firstLine, lines: code } = f.excerpt;
		lines.push(
			`Reviewed at ${f.lineSha.slice(0, 8)}`,
			...code.map((text, i) => `${String(firstLine + i)}  ${text}`),
		);
	}
	return `\n    ${lines.join("\n    ")}`;
}

export function formatFindings(list: FindingList): string {
	if (!list.found) return "No review for that pull request yet.";
	const findings = list.findings
		.map((f) => {
			const state = f.dismissed
				? "dismissed"
				: f.status === "resolved"
					? "resolved"
					: f.answered
						? "answered"
						: f.status;
			const fix = f.suggestion ? `\n    fix: ${f.suggestion.split("\n").join("\n    ")}` : "";
			const name = f.ref ? `${f.ref} ` : "";
			return `${name}[${f.severity}] ${loc(f)} — ${f.message}  (${state}, id ${f.id})${alsoAt(f.instances ?? [])}${fix}${evidence(f)}`;
		})
		.join("\n");
	return [
		...progressLines(list.progress),
		findings || "No matching findings.",
		...(list.truncated
			? ["Only part of this review was returned. Filters apply to that subset."]
			: []),
	].join("\n");
}

export function formatRound(s: RoundSummary): string {
	const target = s.repo ? `${s.repo}#${s.prNumber ?? "?"}` : "—";
	const why = s.error ?? s.publishError ?? s.activity;
	return `${s.id}  ${s.status.padEnd(12)} ${target}  ${when(s.createdAt)}${why ? `  ${why}` : ""}`;
}

export function formatRoundDetail(s: RoundDetail): string {
	return [
		formatRound(s),
		...s.agents.map((a) => `  ${a.name}: ${a.status}${a.error ? ` — ${a.error}` : ""}`),
	].join("\n");
}

export function formatQuestion(q: Question): string {
	if (q.status === "failed") return `Not answered: ${q.error ?? "unknown error"}`;
	if (q.status === "pending") {
		// The CLI has no flag for resuming a question; running `ask` again asks a new one.
		return `Still waiting for the answer (question ${q.id}); exit code 3. Rerunning codepanel ask would ask a new question. To wait for this one: raise --timeout next time, or call ask_reviewer with questionId ${q.id} over MCP, or GET /api/v1/reviews/ask?id=${q.id} with your token.`;
	}
	const withdrawn = q.concedes ? `\n\n${q.ref} is withdrawn.` : "";
	return `${q.answer ?? ""}${withdrawn}\n\n(${q.model})`;
}
