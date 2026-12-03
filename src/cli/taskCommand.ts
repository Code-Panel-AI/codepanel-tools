/**
 * `codepanel task start <owner/name> --coding-agent <id> [--ticket <key>] --title <t> <prompt...>`
 * queues an agent app task (POST /api/v1/tasks, tasks:write) and wakes a
 * local runner on this machine, if one is listening, so it claims the task
 * now rather than at its next check. `codepanel task get <taskId>` prints
 * it with its runs; `codepanel task stop <taskId>` cancels it (POST
 * /tasks/cancel), and a local run on it stops at its next step.
 * `codepanel task retry <taskId>` queues a failed or stopped task again
 * (POST /tasks/retry) and wakes the local runner the same way.
 * `codepanel task bulk stop|retry|pause|resume <taskId...>` does one of
 * them to many tasks in one call (POST /tasks/bulk), each task on its own.
 */

import { TASK_HOSTS, type TaskHost } from "@codepanel/client/agentLiterals";
import type {
	TaskCancelled,
	TaskCreated,
	TaskDetail,
	TaskRetried,
	TasksBulked,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { wakeLocalRunner } from "@codepanel/client/localRunner";
import { formatSpend } from "@codepanel/client/money";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type TaskCommand =
	| {
			kind: "task.start";
			repo: string;
			codingAgentId?: string;
			teamId?: string;
			ticket?: string;
			title: string;
			prompt: string;
			host?: TaskHost;
	  }
	| { kind: "task.get"; taskId: string }
	| { kind: "task.stop"; taskId: string }
	| { kind: "task.retry"; taskId: string; host?: TaskHost }
	| { kind: "task.bulk"; action: BulkVerb; taskIds: string[] };

const BULK_VERBS = ["stop", "retry", "pause", "resume", "cheaper"] as const;
type BulkVerb = (typeof BULK_VERBS)[number];
const isBulkVerb = (verb: string | undefined): verb is BulkVerb =>
	(BULK_VERBS as readonly (string | undefined)[]).includes(verb);

interface FlagReader {
	flag(name: string): string | undefined;
}

function required(value: string | undefined, what: string): string {
	if (!value?.trim()) throw new UsageError(`expected ${what}`);
	return value;
}

/** `positionals` are what follows `task`. */
export function parseTask(positionals: string[], r: FlagReader): TaskCommand {
	const [verb, first, ...rest] = positionals;
	if (verb === "get" || verb === "stop") {
		noExtra(rest);
		return { kind: `task.${verb}`, taskId: required(first, "a task id") };
	}
	if (verb === "retry") {
		noExtra(rest);
		const rawHost = r.flag("host")?.trim();
		if (rawHost !== undefined && !(TASK_HOSTS as readonly string[]).includes(rawHost)) {
			throw new UsageError(`--host must be one of: ${TASK_HOSTS.join(", ")}`);
		}
		return {
			kind: "task.retry",
			taskId: required(first, "a task id"),
			...(rawHost === undefined ? {} : { host: rawHost as TaskHost }),
		};
	}
	if (verb === "bulk") {
		if (!isBulkVerb(first)) throw new UsageError("expected stop, retry, pause or resume");
		if (rest.length === 0) throw new UsageError("expected at least one task id");
		return { kind: "task.bulk", action: first, taskIds: rest };
	}
	if (verb !== "start") {
		throw new UsageError("expected task start, get, stop, retry or bulk");
	}
	const rawHost = r.flag("host");
	if (rawHost !== undefined && !(TASK_HOSTS as readonly string[]).includes(rawHost)) {
		throw new UsageError(`--host must be one of: ${TASK_HOSTS.join(", ")}`);
	}
	return {
		kind: "task.start",
		repo: repoArg(first),
		codingAgentId: r.flag("coding-agent"),
		teamId: r.flag("team"),
		ticket: r.flag("ticket"),
		title: required(r.flag("title"), "--title <title>"),
		prompt: required(rest.join(" "), "a prompt saying what to do"),
		...(rawHost === undefined ? {} : { host: rawHost as TaskHost }),
	};
}

export interface TaskStarted extends TaskCreated {
	runnerWoken: boolean;
}

export async function executeTask(
	command: TaskCommand,
	client: CodePanelClient,
	wake: () => Promise<boolean> = () => wakeLocalRunner(),
): Promise<unknown> {
	switch (command.kind) {
		case "task.start": {
			const { kind: _, ...input } = command;
			const created = await client.request<TaskCreated>("POST", "/tasks", input);
			const runnerWoken = command.host === "cloud" ? false : await wake();
			return { ...created, runnerWoken } satisfies TaskStarted;
		}
		case "task.get":
			return client.request<TaskDetail>("GET", "/tasks/get", { taskId: command.taskId });
		case "task.stop":
			return client.request<TaskCancelled>("POST", "/tasks/cancel", { taskId: command.taskId });
		case "task.retry": {
			const retried = await client.request<TaskRetried>("POST", "/tasks/retry", {
				taskId: command.taskId,
				...(command.host !== undefined ? { host: command.host } : {}),
			});
			// The task is queued; wake local runner only when the effective host is not cloud.
			if (retried.after.host !== "cloud") await wake().catch(() => false);
			return retried;
		}
		case "task.bulk": {
			const { kind: _, ...input } = command;
			const bulked = await client.request<TasksBulked>("POST", "/tasks/bulk", input);
			// The tasks are recorded; a wake that fails only leaves the runner to its next check.
			if (command.action !== "stop") await wake().catch(() => false);
			return bulked;
		}
	}
}

type Run = TaskDetail["runs"][number];

const seconds = (ms: number | null): string => (ms === null ? "—" : `${(ms / 1000).toFixed(1)}s`);

function runLine(r: Run): string {
	const outcome = r.outcome ? ` ${r.outcome}` : "";
	const checks =
		r.checksPassed === null ? "" : r.checksPassed ? ", checks passed" : ", checks failed";
	const time = `model ${seconds(r.modelMs)}, tools ${seconds(r.toolMs)}, waiting on you ${seconds(r.ownerWaitMs)}`;
	const work = `${r.turns ?? "—"} turns, ${r.toolCalls ?? "—"} tool calls`;
	const pr = r.prNumber === null ? "" : `, PR #${r.prNumber}`;
	return `  run ${r.attempt} ${r.id}: ${r.status}${outcome}${checks}${pr}; ${r.provider}/${r.modelId}; ${work}; ${time}; ${formatSpend(r.usd)}`;
}

export function formatTask(command: TaskCommand, result: unknown): string {
	switch (command.kind) {
		case "task.start": {
			const { task, runnerWoken } = result as TaskStarted;
			const who = runnerWoken
				? "A local runner on this machine was told to claim it."
				: "No local runner answered here; one claims it on its next check.";
			return `Queued ${task.id} on ${task.repo}: ${task.title}. ${who}\nFollow: codepanel task get ${task.id}. Cancel: codepanel task stop ${task.id}`;
		}
		case "task.get": {
			const { task, runs } = result as TaskDetail;
			const from = task.origin ? `, from ${task.origin}` : "";
			const head = `${task.id} ${task.status} on ${task.repo ?? "a removed repository"}: ${task.title} (${formatSpend(task.usd)}, ${runs.length} runs${from})`;
			return [head, ...runs.map(runLine)].join("\n");
		}
		case "task.stop": {
			const { before, after } = result as TaskCancelled;
			return `${after.id} was ${before.status}; now ${after.status}.`;
		}
		case "task.retry": {
			const { before, after } = result as TaskRetried;
			return `${after.id} was ${before.status}; now ${after.status}. Follow: codepanel task get ${after.id}`;
		}
		case "task.bulk": {
			const { done, failed, results } = result as TasksBulked;
			const verb = command.action === "stop" ? "stopped" : "queued again";
			const refused = results
				.filter((r) => !r.ok)
				.map((r) => `  ${r.taskId}: ${r.error ?? "refused"}`);
			return [`${done} ${verb}, ${failed} refused.`, ...refused].join("\n");
		}
	}
}
