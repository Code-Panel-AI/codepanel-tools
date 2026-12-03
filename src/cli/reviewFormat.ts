/** Text for the review commands' results: findings, sessions and questions. */
import type {
	FindingList,
	Question,
	SessionDetail,
	SessionSummary,
} from "@codepanel/client/client";
import { alsoAt, loc } from "./reviewCommand";

const when = (ms: number | null) => (ms === null ? "—" : new Date(ms).toISOString().slice(0, 16));
export function formatFindings(list: FindingList): string {
	if (!list.found) return "No review for that pull request yet.";
	if (list.findings.length === 0) return "No findings.";
	return list.findings
		.map((f) => {
			const state = f.dismissed ? "dismissed" : f.status;
			const fix = f.suggestion ? `\n    fix: ${f.suggestion.split("\n").join("\n    ")}` : "";
			const name = f.ref ? `${f.ref} ` : "";
			return `${name}[${f.severity}] ${loc(f)} — ${f.message}  (${state}, id ${f.id})${alsoAt(f.instances ?? [])}${fix}`;
		})
		.join("\n");
}

export function formatSession(s: SessionSummary): string {
	const target = s.repo ? `${s.repo}#${s.prNumber ?? "?"}` : "—";
	const why = s.error ?? s.publishError ?? s.activity;
	return `${s.id}  ${s.status.padEnd(12)} ${target}  ${when(s.createdAt)}${why ? `  ${why}` : ""}`;
}

export function formatSessionDetail(s: SessionDetail): string {
	return [
		formatSession(s),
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
