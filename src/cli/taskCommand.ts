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
 * `codepanel task delegate <owner/name> --title <t> [--tier|--model]
 * [--base-branch] [--context] [--files a,b] [--constraints] [--done-when]
 * <prompt...>` hands follow-up work to a cloud agent (docs/handoff-plan.md);
 * `task get` then prints its report, and `task retry --tier` climbs.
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
import {
	executeHandoffs,
	formatHandoffs,
	type HandoffsCommand,
	parseHandoffs,
	reportLines,
} from "./handoffsCommand";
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
	| { kind: "task.retry"; taskId: string; host?: TaskHost; tier?: HandoffTier; model?: string }
	| ({ kind: "task.delegate" } & DelegateInput)
	| HandoffsCommand
	| { kind: "task.bulk"; action: BulkVerb; taskIds: string[] };

const HANDOFF_TIERS = ["economy", "balanced", "frontier"] as const;
type HandoffTier = (typeof HANDOFF_TIERS)[number];

interface DelegateInput {
	idempotencyKey?: string;
	acceptanceCommand?: string;
	land?: boolean;
	repo: string;
	title: string;
	prompt: string;
	host: "cloud";
	tier?: HandoffTier;
	model?: string;
	baseBranch?: string;
	context?: string;
	files?: string[];
	constraints?: string;
	doneWhen?: string;
	handoff: { from: string; session?: string; escalate?: false };
}

function tierFlag(r: FlagReader): HandoffTier | undefined {
	const raw = r.flag("tier")?.trim();
	if (raw === undefined) return undefined;
	if (!(HANDOFF_TIERS as readonly string[]).includes(raw))
		throw new UsageError(`--tier must be one of: ${HANDOFF_TIERS.join(", ")}`);
	return raw as HandoffTier;
}

/** The flags set, without the ones left out, so the body carries only what was asked. */
function defined<T extends object>(value: T): T {
	return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

function parseDelegate(first: string | undefined, rest: string[], r: FlagReader): TaskCommand {
	const model = r.flag("model")?.trim();
	const tier = tierFlag(r);
	if (model && tier) throw new UsageError("pass --tier or --model, not both");
	const files = r
		.flag("files")
		?.split(",")
		.map((f) => f.trim())
		.filter(Boolean);
	return defined({
		kind: "task.delegate" as const,
		idempotencyKey: r.flag("idempotency-key"),
		acceptanceCommand: r.flag("acceptance-command"),
		land: r.bool("no-land") ? false : undefined,
		repo: repoArg(first),
		title: required(r.flag("title"), "--title <title>"),
		prompt: required(rest.join(" "), "a prompt saying what to do"),
		host: "cloud" as const,
		tier: model ? undefined : (tier ?? "economy"),
		model: model || undefined,
		baseBranch: r.flag("base-branch"),
		context: r.flag("context"),
		files: files && files.length > 0 ? files : undefined,
		constraints: r.flag("constraints"),
		doneWhen: r.flag("done-when"),
		handoff: defined({
			from: "cli",
			session: r.flag("session")?.trim() || undefined,
			// A failed run climbs one tier on its own unless this says not to.
			escalate: r.bool("no-escalate") ? (false as const) : undefined,
		}),
	});
}

const BULK_VERBS = ["stop", "retry", "pause", "resume", "cheaper"] as const;
type BulkVerb = (typeof BULK_VERBS)[number];
const isBulkVerb = (verb: string | undefined): verb is BulkVerb =>
	(BULK_VERBS as readonly (string | undefined)[]).includes(verb);

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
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
		const model = r.flag("model")?.trim();
		return defined({
			kind: "task.retry" as const,
			taskId: required(first, "a task id"),
			host: rawHost as TaskHost | undefined,
			tier: tierFlag(r),
			model: model || undefined,
		});
	}
	if (verb === "delegate") return parseDelegate(first, rest, r);
	if (verb === "handoffs") {
		noExtra(first === undefined ? [] : [first, ...rest]);
		return parseHandoffs(r);
	}
	if (verb === "bulk") {
		if (!isBulkVerb(first)) throw new UsageError("expected stop, retry, pause or resume");
		if (rest.length === 0) throw new UsageError("expected at least one task id");
		return { kind: "task.bulk", action: first, taskIds: rest };
	}
	if (verb !== "start") {
		throw new UsageError("expected task start, delegate, handoffs, get, stop, retry or bulk");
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
		case "task.delegate": {
			const { kind: _, ...input } = command;
			const created = await client.request<TaskCreated>("POST", "/tasks", input);
			return { ...created, runnerWoken: false } satisfies TaskStarted;
		}
		case "task.handoffs":
			return executeHandoffs(command, client);
		case "task.get":
			return client.request<TaskDetail>("GET", "/tasks/get", { taskId: command.taskId });
		case "task.stop":
			return client.request<TaskCancelled>("POST", "/tasks/cancel", { taskId: command.taskId });
		case "task.retry": {
			const { kind: _, ...input } = command;
			const retried = await client.request<TaskRetried>("POST", "/tasks/retry", input);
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
		case "task.delegate": {
			const { task } = result as TaskStarted;
			const model =
				"routedModel" in task && task.routedModel ? ` on ${String(task.routedModel)}` : "";
			return `Delegated ${task.id} to a cloud agent${model}: ${task.title}.\nReport: codepanel task get ${task.id}. Cancel: codepanel task stop ${task.id}`;
		}
		case "task.handoffs":
			return formatHandoffs(result);
		case "task.get": {
			const { task, runs } = result as TaskDetail;
			const from = task.origin ? `, from ${task.origin}` : "";
			const head = `${task.id} ${task.status} on ${task.repo ?? "a removed repository"}: ${task.title} (${formatSpend(task.usd)}, ${runs.length} runs${from})`;
			return [head, ...runs.map(runLine), ...reportLines(task)].join("\n");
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
