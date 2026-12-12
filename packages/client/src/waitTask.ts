/**
 * Waiting on a task, not one run, for the `wait_for_task` MCP tool: the
 * fallback for an MCP client without the tasks extension, so that the
 * session that started a cloud run still hears its report. A task has no
 * run when it is queued, and a failed run can be followed by another (a
 * handoff climbing a tier, a retry), so the wait reads the task through
 * /api/v1 until the task itself ends or needs its owner. A failed task is
 * read once more a few seconds later before the wait ends: a handoff's
 * climb to the next tier queues it again just after its run ends, so the
 * first read can catch it failed for a moment. Each read is
 * reported as progress, which keeps a client that resets its timeout on
 * progress waiting longer.
 */
import type { TaskDetail } from "./apiTypes";
import type { CodePanelClient } from "./client";

export type WaitTaskStatus = "ended" | "needs_you" | "timeout";

export interface WaitTaskResult {
	status: WaitTaskStatus;
	detail: TaskDetail;
	waitedMs: number;
}

export interface WaitTaskOptions {
	taskId: string;
	timeoutMs: number;
	signal?: AbortSignal;
	progress?: (message: string) => void;
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
}

const POLL_MIN_MS = 2_000;
const POLL_MAX_MS = 10_000;
/** How long after a failed read the task is read again: longer than a run end's climb takes to queue it again. */
const FAILED_CONFIRM_MS = 5_000;

/** A task's ended statuses (agentLiterals TASK_STATUSES): it runs no more unless retried. */
const ENDED: ReadonlySet<string> = new Set(["succeeded", "failed", "stopped"]);

function settled(detail: TaskDetail): WaitTaskStatus | null {
	if (ENDED.has(detail.task.status)) return "ended";
	if (detail.task.status === "needs_you") return "needs_you";
	return null;
}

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

/** Reads the task until it ends, needs its owner, or the timeout passes, waiting longer each time. */
export async function waitForTask(
	client: CodePanelClient,
	o: WaitTaskOptions,
): Promise<WaitTaskResult> {
	const sleep = o.sleep ?? realSleep;
	const now = o.now ?? Date.now;
	const start = now();
	const deadline = start + o.timeoutMs;
	let delay = POLL_MIN_MS;
	for (;;) {
		const detail = await client.request<TaskDetail>("GET", "/tasks/get", { taskId: o.taskId });
		const status = settled(detail);
		if (status && detail.task.status === "failed") {
			// The confirming read waits at most what is left, and a cancelled call makes none.
			const left = deadline - now();
			if (left <= 0 || o.signal?.aborted)
				return { status: "timeout", detail, waitedMs: now() - start };
			await sleep(Math.min(FAILED_CONFIRM_MS, left), o.signal);
			if (o.signal?.aborted) return { status: "timeout", detail, waitedMs: now() - start };
			const again = await client.request<TaskDetail>("GET", "/tasks/get", { taskId: o.taskId });
			const after = settled(again);
			if (after) return { status: after, detail: again, waitedMs: now() - start };
			o.progress?.(`task ${again.task.status}`);
			continue;
		}
		if (status) return { status, detail, waitedMs: now() - start };
		o.progress?.(`task ${detail.task.status}`);
		if (now() + delay > deadline || o.signal?.aborted) {
			return { status: "timeout", detail, waitedMs: now() - start };
		}
		await sleep(delay, o.signal);
		delay = Math.min(delay * 2, POLL_MAX_MS);
	}
}
