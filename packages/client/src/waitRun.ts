/**
 * Waiting on an agent app run until it ends or needs its owner, for the
 * `wait_for_run` MCP tool and `codepanel run wait`. When the run is on this
 * machine's runner, the wait follows its event socket from a `seq`, so it
 * is driven by the run's own events, reports each status as progress, and
 * resumes from the cursor it returns. Otherwise it reads the run through
 * /api/v1 with a growing interval. Either way the answer is the run as
 * `get_run` shows it, with why the wait ended. The socket hears a run end
 * before the runner's last update reaches the API, so after it does the
 * wait reads the API, briefly and with backoff, until the two agree: the
 * answer then carries the run's final state (its pull request, for one).
 * `reason` is what the run's own events said; when the API has not caught
 * up within that bound (a runner whose last update failed), `detail` is
 * the API's latest read and can still trail it.
 */
import type { RunDetail } from "./apiTypes";
import type { CodePanelClient } from "./client";
import { followRun, type RunEventLite, type SocketLike } from "./runSocket";

/** This machine's runner: its socket and a ticket for a run (packages/client/src/localRunner.ts). */
export interface LocalRunnerHandle {
	url: string;
	ticket(runId: string): string;
}

export type WaitUntil = "attention" | "end";
export type WaitRunReason = "ended" | "needs_you" | "timeout";

export interface WaitRunResult {
	reason: WaitRunReason;
	/** Pass back as afterSeq to resume from here; null when the run is not on this machine. */
	cursor: number | null;
	source: "local" | "api";
	detail: RunDetail;
}

export interface WaitRunOptions {
	runId: string;
	/** Stop on an interrupt waiting for the owner too ("attention"), or only at the end. */
	until: WaitUntil;
	afterSeq: number;
	timeoutMs: number;
	signal?: AbortSignal;
	progress?: (message: string) => void;
	/**
	 * This machine's runner, or how to pick it once the run is read: by the
	 * runner that claimed it (get_run's runner.runnerId), on a machine with several.
	 */
	local: LocalRunnerHandle | ((runnerId: string | null) => LocalRunnerHandle | null) | null;
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
	createSocket?: (url: string) => SocketLike;
}

const POLL_MIN_MS = 1_000;
const POLL_MAX_MS = 8_000;
/** How long the API may trail the socket once it has seen the wait settle, and the reads in between. */
const CATCH_UP_MS = 15_000;
const CATCH_UP_FIRST_MS = 250;
const CATCH_UP_MAX_MS = 4_000;

/** A run's ended statuses, as packages/agent/src/run/events.ts TERMINAL_STATUSES lists them. */
const TERMINAL: ReadonlySet<string> = new Set(["stopped", "succeeded", "failed"]);
const ended = (d: RunDetail): boolean => TERMINAL.has(d.run.status);

function settled(d: RunDetail, until: WaitUntil): WaitRunReason | null {
	if (ended(d)) return "ended";
	if (until === "attention" && d.waiting.length > 0) return "needs_you";
	return null;
}

const getRun = (client: CodePanelClient, runId: string) =>
	client.request<RunDetail>("GET", "/tasks/runs/get", { runId });

const realSleep = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		signal?.addEventListener("abort", done, { once: true });
	});

/** Reads the run through /api/v1 until it settles, waiting longer each time. */
async function pollRun(client: CodePanelClient, o: WaitRunOptions): Promise<WaitRunResult> {
	const sleep = o.sleep ?? realSleep;
	const now = o.now ?? Date.now;
	const deadline = now() + o.timeoutMs;
	let delay = POLL_MIN_MS;
	for (;;) {
		const detail = await getRun(client, o.runId);
		const reason = settled(detail, o.until);
		if (reason) return { reason, cursor: null, source: "api", detail };
		o.progress?.(detail.run.status);
		if (now() + delay > deadline || o.signal?.aborted) {
			return { reason: "timeout", cursor: null, source: "api", detail };
		}
		await sleep(delay, o.signal);
		delay = Math.min(delay * 2, POLL_MAX_MS);
	}
}

/**
 * Follows the local runner's socket until a status event settles the
 * wait, the timeout passes, the call is cancelled or the socket closes.
 * Resolves with the last `seq` seen and what the events said, which can be
 * ahead of /api/v1; `lost` when the socket closed first (a refused ticket,
 * a runner that is gone), so the caller reads the API instead.
 */
function followSocket(
	o: WaitRunOptions,
	local: LocalRunnerHandle,
): Promise<{ cursor: number; saw: WaitRunReason; lost: boolean }> {
	return new Promise((resolve) => {
		let cursor = o.afterSeq;
		let saw: WaitRunReason = "timeout";
		let lost = false;
		let stop = () => {};
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = () => {
			clearTimeout(timer);
			stop();
			resolve({ cursor, saw, lost });
		};
		const onEvents = (batch: readonly RunEventLite[]) => {
			for (const e of batch) {
				cursor = Math.max(cursor, e.seq);
				if (e.type !== "status" || e.status === undefined) continue;
				o.progress?.(e.status);
				if (TERMINAL.has(e.status)) saw = "ended";
				else if (o.until === "attention" && e.status === "waiting") saw = "needs_you";
				else continue;
				return finish();
			}
		};
		stop = followRun({
			url: local.url,
			runId: o.runId,
			afterSeq: o.afterSeq,
			ticket: local.ticket(o.runId),
			onEvents,
			onClose: () => {
				lost = true;
				finish();
			},
			createSocket: o.createSocket,
		});
		timer = setTimeout(finish, o.timeoutMs);
		o.signal?.addEventListener("abort", finish, { once: true });
	});
}

export async function waitForRun(
	client: CodePanelClient,
	o: WaitRunOptions,
): Promise<WaitRunResult> {
	const first = await getRun(client, o.runId);
	const local = typeof o.local === "function" ? o.local(first.runner?.runnerId ?? null) : o.local;
	const already = settled(first, o.until);
	if (already) {
		return { reason: already, cursor: local ? o.afterSeq : null, source: "api", detail: first };
	}
	if (local === null) return pollRun(client, { ...o, local });
	const now = o.now ?? Date.now;
	const started = now();
	const { cursor, saw, lost } = await followSocket(o, local);
	if (lost && saw === "timeout") {
		const left = Math.max(0, o.timeoutMs - (now() - started));
		return pollRun(client, { ...o, local: null, timeoutMs: left });
	}
	const deadline = Math.min(now() + CATCH_UP_MS, started + o.timeoutMs);
	const detail =
		saw === "timeout" ? await getRun(client, o.runId) : await catchUp(client, o, deadline);
	return { reason: settled(detail, o.until) ?? saw, cursor, source: "local", detail };
}

/**
 * Reads the run until the API settles too, as the socket already has (an
 * end, or an interrupt whose id the caller needs to answer it), so the
 * answer is the run's final state. Past `deadline`, CATCH_UP_MS after the
 * socket settled and never past the caller's timeout, the latest read is
 * returned as it stands.
 */
async function catchUp(
	client: CodePanelClient,
	o: WaitRunOptions,
	deadline: number,
): Promise<RunDetail> {
	const sleep = o.sleep ?? realSleep;
	const now = o.now ?? Date.now;
	let delay = CATCH_UP_FIRST_MS;
	for (;;) {
		const detail = await getRun(client, o.runId);
		if (settled(detail, o.until) !== null) return detail;
		o.progress?.(detail.run.status);
		if (now() + delay > deadline || o.signal?.aborted) return detail;
		await sleep(delay, o.signal);
		delay = Math.min(delay * 2, CATCH_UP_MAX_MS);
	}
}
