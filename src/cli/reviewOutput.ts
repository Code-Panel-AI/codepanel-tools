import type { ReviewSnapshot, ReviewStatus } from "@codepanel/client/client";

export const loc = (f: { file: string; line?: number | null }) =>
	f.line == null ? f.file : `${f.file}:${f.line}`;

type Payload = NonNullable<ReviewSnapshot["payload"]>;

/** One line per open finding, from payload.findings and its shared vocabulary when present. */
function findingLines(r: ReviewSnapshot, needed?: Set<string>): string[] {
	const findings = r.payload?.findings ?? r.findings;
	const ordered = needed
		? [...findings].sort(
				(a, b) => Number(needed.has(b.ref ?? b.id)) - Number(needed.has(a.ref ?? a.id)),
			)
		: findings;
	return ordered.map((f) => {
		const state = f.state ?? f.status;
		const instances = ("instances" in f ? f.instances : undefined) ?? [];
		if (needed)
			return `${f.ref ? `${f.ref} ` : ""}${f.id} [${f.severity}] ${loc(f)} — ${f.message}${f.answered ? " (answered)" : ""}${alsoAt(instances)}`;
		return `${f.ref ? `${f.ref} ` : ""}[${f.severity}] ${loc(f)} — ${f.message}  (${state}${f.answered ? ", answered" : ""}, id ${f.id})${alsoAt(instances)}`;
	});
}

/** The finding's other places with the same defect, each to fix (REVIEW_FINDING_INSTANCES). */
export function alsoAt(instances: ReadonlyArray<{ file: string; line: number | null }>): string {
	return instances.length > 0 ? `\n    also at: ${instances.map(loc).join(", ")}` : "";
}

export function formatStatus(s: ReviewStatus): string {
	if (s.prState === "merged" || s.prState === "closed") {
		return `${s.prState} · head ${shortOf(s.headSha)} · reviewed ${shortOf(s.lastReviewedSha)}`;
	}
	const state = s.refused
		? "refused"
		: s.queued
			? "queued"
			: (s.outcome ?? s.status ?? "not started");
	return [
		`${state} · head ${shortOf(s.headSha)} · reviewed ${shortOf(s.lastReviewedSha)}`,
		s.queued && `Queued ${shortOf(s.queued.headSha)}`,
		s.error,
		s.refused?.nextAction ?? s.nextAction,
		s.publishError,
		s.activity,
		s.disputes.pending ? `${s.disputes.pending} disputes pending` : null,
	]
		.filter(Boolean)
		.join("\n");
}

export function formatReview(r: ReviewSnapshot, detail = false): string {
	if (!r.found) return "No review for that pull request yet.";
	const head = `Status ${r.status}, round ${r.round ?? 0}: ${r.open.critical} critical, ${r.open.warning} warning, ${r.open.suggestion} suggestion`;
	if (!detail && r.payload) return briefReview(r, r.payload);
	const verdict = r.payload ? [verdictSummary(r.payload)] : [];
	const next = r.payload?.nextAction ? [nextActionLine(r.payload.nextAction)] : [];
	const stepBack = r.payload?.stepBack ? [stepBackLine(r.payload.stepBack)] : [];
	const convergence = r.payload?.convergence ? [convergenceLine(r.payload.convergence)] : [];
	const failing = (r.payload?.failingReviewers ?? []).map(failingLine);
	return [
		head,
		formatRounds(r.rounds, r.payload?.nextRound),
		...resourceLines(r.payload?.resources),
		formatGate(r.gate),
		...verdict,
		...next,
		...failing,
		...stepBack,
		...convergence,
		...findingLines(r),
	].join("\n");
}

function briefReview(r: ReviewSnapshot, p: Payload): string {
	const next = p.nextAction;
	const needed = new Set([...p.blockedBy, ...(next?.refs ?? [])]);
	const count = r.open.critical + r.open.warning + r.open.suggestion;
	const label = p.verdict === "blocked" ? `blocked by ${p.blockedBy.join(", ")}` : p.verdict;
	const gate = r.gate;
	const showGate =
		gate.noVerdictReason ||
		gate.level === "off" ||
		(gate.mode && gate.mode !== "enforce") ||
		(gate.status && gate.status !== "posted") ||
		gate.blocking !== (p.verdict === "blocked");
	const rows = findingLines(r, needed);
	const closed = p.pullRequest && p.pullRequest.state !== "open" ? p.pullRequest.state : null;
	const reviewed = shortOf(r.lastReviewedSha ?? null);
	const commit =
		r.headSha && r.headSha !== r.lastReviewedSha
			? `head ${shortOf(r.headSha)} · reviewed ${reviewed}`
			: reviewed;
	const remaining = r.rounds.limit === undefined ? "" : `/${r.rounds.limit}`;
	const lines = [
		`${closed ?? label} · round ${r.round ?? 0} · ${commit} · ${count} open · ${r.status}${closed ? "" : ` · ${r.rounds.completed}${remaining} automatic · ${NEXT_PUSH[p.nextRound]}`}`,
		!closed && p.verdictReason,
		showGate && formatGate(gate),
		r.failure?.error,
		...(p.failingReviewers ?? []).map(failingLine),
		...rows,
		next && !closed && nextActionLine(next),
	];
	if (p.resources?.queued || p.resources?.defaultBranch?.status === "red")
		lines.push(...resourceLines(p.resources));
	return lines.filter(Boolean).join("\n");
}

const usd = (amount: number) => `USD ${amount.toFixed(2)}`;
export function nextRoundLine(amount: number, sample: number) {
	const price = amount > 0 && amount < 0.01 ? "under USD 0.01" : usd(amount);
	return (
		"Similar round estimate " +
		price +
		" (mean of " +
		sample +
		" fully priced review" +
		(sample === 1 ? "" : "s") +
		" on this PR)"
	);
}
const shortOf = (value: string | null) => value?.slice(0, 7) ?? "none";

/** payload.resources: the commit judged, what is pending and what is left to spend. */
function resourceLines(res: Payload["resources"]): string[] {
	if (!res) return [];
	const pushed = res.headPushedAt ? `, received ${res.headPushedAt}` : "";
	const cost = res.lastRoundCostUsd === null ? "" : ` Last round ${usd(res.lastRoundCostUsd)}.`;
	const left = res.budget?.remainingUsd ?? null;
	const budget = left === null ? "" : ` Budget left this month ${usd(left)}.`;
	const lines = [
		`Head ${shortOf(res.headSha)}${pushed}; reviewed ${shortOf(res.reviewedSha)}.${cost}${budget}`,
	];
	if (res.nextRoundEstimate) {
		const { usd: amount, sample } = res.nextRoundEstimate;
		lines.push(nextRoundLine(amount, sample));
	}
	if (res.queued) {
		const start = res.queued.expectedStartAt
			? `starts by ${res.queued.expectedStartAt}`
			: "waits behind the run ahead of it";
		lines.push(`Queued: ${shortOf(res.queued.headSha)} ${start}.`);
	}
	const { disputes, fixes } = res.settlesBy;
	if (disputes) lines.push(`Disputes count by ${disputes} whatever the answer.`);
	if (fixes) lines.push(`Ratings of fixed count at ${fixes} if no newer commit arrives.`);
	if (res.defaultBranch) {
		const db = res.defaultBranch;
		if (db.status === "red") {
			const checks = db.failingChecks.length > 0 ? `: ${db.failingChecks.join(", ")}` : "";
			const pause = db.timedOut
				? "paused >4h (main_red_timeout)"
				: db.paused
					? "paused"
					: "manual resume active";
			lines.push(`Default branch ${db.branch} is red (${pause}${checks}).`);
		} else {
			lines.push(`Default branch ${db.branch}: ${db.status}.`);
		}
	}
	return lines;
}

/** The server's next step, so the CLI never rebuilds it from the gate and verdict. */
function nextActionLine(next: NonNullable<Payload["nextAction"]>): string {
	const refs = next.refs.length > 0 ? ` ${next.refs.join(", ")}` : "";
	return `Next: ${next.action}${refs} (${next.reason}).`;
}

/** As the review comment clips a provider's error. */
const MAX_REASON_CHARS = 200;

/** payload.failingReviewers: a seat that keeps failing, and who can fix it. */
function failingLine(s: NonNullable<Payload["failingReviewers"]>[number]): string {
	const off = s.keyTurnedOffAt === null ? "" : ", now skipped";
	const reason = s.reason.replace(/\s+/g, " ").trim().slice(0, MAX_REASON_CHARS);
	return `Failing: ${s.name} (${s.modelId}) ${s.consecutiveFailures} rounds in a row${off}: ${reason}. Fix: ${s.fix}.`;
}

/** payload.stepBack: advice only; the Next line is still what to do. */
function stepBackLine(s: NonNullable<Payload["stepBack"]>): string {
	return `Step back: round ${s.rounds}, ${s.findingsAfterRound1} of ${s.totalFindings} findings first reported after round 1; ${s.reason}. Off with: codepanel repos set <repo> --step-back-after-rounds 0.`;
}

/** payload.convergence: why a pull request has the rounds it has. Facts only; the Next line is still what to do. */
function convergenceLine(c: NonNullable<Payload["convergence"]>): string {
	const byTrigger = (rows: ReadonlyArray<{ trigger: string; rounds: number }>) =>
		rows.map((r) => `${r.rounds} ${r.trigger}`).join(", ");
	const green =
		c.firstGreen === null ? "gate not yet green" : `gate first green after round ${c.firstGreen}`;
	const later =
		c.afterGreen.rounds === 0
			? "no rounds after green"
			: `${c.afterGreen.rounds} after green (${byTrigger(c.afterGreen.byTrigger)}; ${c.afterGreen.reBlocked} re-blocked)`;
	return `Rounds: ${c.rounds} (${byTrigger(c.roundsByTrigger)}); ${green}; ${later}.`;
}

const STATUS_PROBLEM = {
	missing_permission: "The CodePanel GitHub App lacks the Commit statuses permission",
	refused: "GitHub refused the CodePanel commit status",
} as const;

/** Whether the pull request is blocked, and on what, so an agent knows when it is done. */
function formatGate(gate: ReviewSnapshot["gate"]): string {
	if (gate.level === "off") return "Gate: off.";
	const settling = gate.settling ?? [];
	const line = gate.noVerdictReason
		? `Gate: ${gate.noVerdictReason}.`
		: gate.blocking && gate.unanswered.length === 0 && settling.length > 0
			? `Gate: pending until the fix rated fixed is pushed: ${settling.join(", ")}.`
			: gate.blocking
				? `Gate: blocking until fixed or answered with /feedback: ${gate.unanswered.join(", ")}.`
				: "Gate: passing; every gated finding is fixed or answered.";
	const mode =
		gate.mode === "advisory"
			? " Advisory: the CodePanel status never blocks the merge."
			: gate.mode === "external"
				? " The repository's own gate decides the merge from this verdict."
				: "";
	if (gate.status === undefined || gate.status === "posted") return `${line}${mode}`;
	return `${line}${mode} ${STATUS_PROBLEM[gate.status]}, so this is the only gate.`;
}

/** One line on what to do next; `--json` prints the whole payload. */
function verdictSummary(p: Payload): string {
	const verdict = p.verdict === "blocked" ? `blocked by ${p.blockedBy.join(", ")}` : p.verdict;
	const reason = p.verdictReason ? ` (${p.verdictReason})` : "";
	return `Verdict: ${verdict}${reason}; next round: ${p.nextRound}`;
}

type NextRound = Payload["nextRound"];

/** The payload's nextRound in words; it also weighs auto-review and trigger settings. */
const NEXT_PUSH: Record<NextRound, string> = {
	"will-run-on-push": "the next push will be reviewed",
	"cap-reached": "the next push will not be reviewed",
	disabled: "pushes are not reviewed automatically",
};

/**
 * Where the PR stands against its automatic round limit. What the next push
 * does comes from the payload's nextRound when there is one, so this line
 * and the verdict line never disagree; without one, only the limit is told.
 */
function formatRounds(
	{ limit, perPr, completed, limitReached }: ReviewSnapshot["rounds"],
	nextRound?: NextRound,
): string {
	const own = perPr ? " (this pull request's own limit)" : "";
	const standing = limit === undefined ? "no limit" : `${completed} of ${limit}${own}`;
	// A server older than limitReached omits it; work it out the same way.
	// Drop this fallback once no such server is supported.
	const atLimit = limitReached ?? (limit !== undefined && completed >= limit);
	const reached = atLimit ? "; the limit is reached" : "";
	const next = nextRound ? `; ${NEXT_PUSH[nextRound]}` : reached;
	return `Automatic rounds: ${standing}${next}.`;
}
