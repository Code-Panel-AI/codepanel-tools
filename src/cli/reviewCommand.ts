/**
 * `codepanel review`: show a review, trigger one, or wait for it to finish.
 */
import type {
	CodePanelClient,
	Question,
	ReviewSnapshot,
	TriggerResult,
} from "@codepanel/client/client";
import {
	triggerAndWait,
	type WaitOptions,
	type WaitResult,
	waitForReview,
} from "@codepanel/client/wait";
import type { RequestWaitResult } from "@codepanel/client/waitRequest";
import type { Command } from "./args";
import type { GitRunner } from "./localReview";

export interface ExecuteOptions extends Pick<WaitOptions, "sleep" | "now"> {
	/** Cancels a `review --wait` (e.g. on Ctrl-C). */
	signal?: AbortSignal;
	/** Runs git for `review --local`; tests stand one in. */
	git?: GitRunner;
}

/** `review`, which can also trigger a review and wait for it to finish. */
export function executeReview(
	command: Extract<Command, { kind: "review" }>,
	client: CodePanelClient,
	options: ExecuteOptions,
): Promise<unknown> {
	const target = { repo: command.repo, pr: command.pr };
	const wait = {
		signal: options.signal,
		sleep: options.sleep,
		now: options.now,
		timeoutMs: command.timeoutSeconds === undefined ? undefined : command.timeoutSeconds * 1000,
		headSha: command.sha,
		surface: "cli" as const,
	};
	const trigger = { ...target, panelId: command.panelId, traceparent: command.traceparent };
	if (command.trigger && command.wait) return triggerAndWait(client, trigger, wait);
	if (command.wait) return waitForReview(client, target, wait);
	return command.trigger
		? client.triggerReview(trigger)
		: client.getReview(command.repo, command.pr);
}

export const loc = (f: { file: string; line?: number | null }) =>
	f.line == null ? f.file : `${f.file}:${f.line}`;

type Payload = NonNullable<ReviewSnapshot["payload"]>;

/** One line per open finding, from payload.findings and its shared vocabulary when present. */
function findingLines(r: ReviewSnapshot): string[] {
	const findings = r.payload?.findings ?? r.findings;
	return findings.map((f) => {
		const state = f.state ?? f.status;
		const instances = ("instances" in f ? f.instances : undefined) ?? [];
		return `${f.ref ? `${f.ref} ` : ""}[${f.severity}] ${loc(f)} — ${f.message}  (${state}${f.answered ? ", answered" : ""}, id ${f.id})${alsoAt(instances)}`;
	});
}

/** The finding's other places with the same defect, each to fix (REVIEW_FINDING_INSTANCES). */
export function alsoAt(instances: ReadonlyArray<{ file: string; line: number | null }>): string {
	return instances.length > 0 ? `\n    also at: ${instances.map(loc).join(", ")}` : "";
}

export function formatReview(r: ReviewSnapshot): string {
	if (!r.found) return "No review for that pull request yet.";
	const head = `Status ${r.status}, round ${r.round ?? 0}: ${r.open.critical} critical, ${r.open.warning} warning, ${r.open.suggestion} suggestion`;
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

/** `review --trigger`: scheduled now, or queued behind the run that holds the pull request. */
export function formatTrigger(repo: string, pr: number, r: TriggerResult): string {
	const follow = r.requestId
		? `Follow it with: codepanel request ${r.requestId} --wait`
		: `Follow it with: codepanel review ${repo}#${pr} --wait`;
	if (!r.queued) return `Review scheduled. ${follow}`;
	const behind = r.queuedBehind === "dispute" ? "a dispute run" : "a review round";
	return `Review queued behind ${behind} already running on this pull request; it starts when that run ends. ${follow}`;
}

export function formatWait(result: WaitResult): string {
	switch (result.status) {
		case "finished": {
			const seconds = Math.round(result.waitedMs / 1000);
			const head =
				result.outcome === "failed"
					? `Review failed after ${seconds}s: ${result.session.error ?? "unknown error"}`
					: `Review finished after ${seconds}s.`;
			return `${head}\n${formatReview(result.review)}`;
		}
		case "timeout":
		case "no_review":
		case "refused":
			return result.message;
		case "aborted":
			return "Stopped waiting.";
	}
}

/** `review --wait` and `ask` exit codes; the docs (cli.md) list the same. */
export const REVIEW_EXIT = {
	done: 0,
	failed: 1,
	timeout: 3,
	gateBlocking: 4,
	/** CodePanel refused to review the head: review it locally and carry on. */
	refused: 5,
	interrupted: 130,
} as const;

/** An unanswered question: 1 when it failed, 3 when it is still pending, like a `--wait` timeout. */
function questionExitCode(q: Question): number {
	if (q.status === "failed") return REVIEW_EXIT.failed;
	return q.status === "pending" ? REVIEW_EXIT.timeout : REVIEW_EXIT.done;
}

/**
 * 0 for a finished review the gate passes, 4 when the gate still blocks, 1
 * for a failed round or none, 3 for a timeout, 5 when CodePanel refused to
 * review the head (review it locally), 130 for Ctrl-C. `ask` exits 1
 * when the question failed and 3 while it is still pending.
 */
export function exitCodeFor(command: Command, result: unknown): number {
	if (command.kind === "ask") return questionExitCode(result as Question);
	if (command.kind === "request" && command.wait) {
		const { status } = result as RequestWaitResult;
		if (status === "aborted") return REVIEW_EXIT.interrupted;
		return status === "timeout" ? REVIEW_EXIT.timeout : REVIEW_EXIT.done;
	}
	if (command.kind !== "review" || !command.wait) return REVIEW_EXIT.done;
	const r = result as WaitResult;
	switch (r.status) {
		case "finished":
			if (r.outcome !== "completed") return REVIEW_EXIT.failed;
			return r.review.gate.blocking ? REVIEW_EXIT.gateBlocking : REVIEW_EXIT.done;
		case "timeout":
			return REVIEW_EXIT.timeout;
		case "refused":
			return REVIEW_EXIT.refused;
		case "aborted":
			return REVIEW_EXIT.interrupted;
		default:
			return REVIEW_EXIT.failed;
	}
}
