/**
 * The agent app's tasks: work queued for a coding agent on a repository
 * (GET /tasks and the tasks:write POSTs next to it). A local runner
 * (apps/runner/) claims a queued task and records its runs; only the
 * runner writes runs, so no tool here does. start_task and the run tools
 * are in autopilotRunTools.ts.
 */

import { followTask, taskUrl } from "./followTask";
import { z } from "zod";
import { TASK_HOSTS, TASK_STATUSES } from "../../client/src/agentLiterals";
import type { TaskCancelled, TaskDetail, TaskList, TaskRetried } from "../../client/src/apiTypes";
import {
	READ_RECOVERY,
	RETRY_RECOVERY,
	TASK_LIST_RECOVERY,
	TASK_RECOVERY,
} from "./agentAppRecovery";
import { compactRun, compactTask, runItem, taskItem, taskView } from "./autopilotRunSchemas";
import { repo, tool } from "./define";
import { detailInput, nextCursor, PAGE_DEFAULT, pageInput } from "./listPage";

const taskId = z.string().describe("Id of a task, from list_tasks or start_task");
const status = z.enum(TASK_STATUSES).describe("Only tasks in this status");

export const AUTOPILOT_TASK_TOOLS = [
	tool({
		name: "list_tasks",
		title: "List tasks",
		description:
			"Use it to find a task you or another agent started, or what is queued, running or waiting on you (status needs_you). Lists the account's agent app tasks, newest first. Compact by default: id, repo (owner/name), title, status (queued|running|needs_you|succeeded|failed|stopped), agentName, runCount, usd, createdAt and endedAt (epoch ms or null); detail: true adds the agent ({ id, name, provider, modelId }), activeMs, startedAt and updatedAt. Filter with status and with repo (owner/name); oldestFirst lists oldest first. Paged: limit (default 20, at most 100) and cursor (nextCursor from the page before, with the same filters). get_task reads one task's runs.",
		input: {
			status: status.optional(),
			repo: repo.optional().describe("Only this repository's tasks (owner/name)"),
			oldestFirst: z.boolean().optional().describe("List oldest first instead of newest first"),
			detail: detailInput("each task's agent, activeMs, startedAt and updatedAt"),
			limit: z
				.number()
				.int()
				.min(1)
				.max(100)
				.optional()
				.describe("Tasks per page, default 20, at most 100"),
			cursor: pageInput.cursor,
		},
		output: { tasks: z.array(taskItem), nextCursor },
		writes: false,
		recover: TASK_LIST_RECOVERY,
		run: async (c, { detail, limit, ...filters }) => {
			const listed = await c.request<TaskList>("GET", "/tasks", {
				...filters,
				limit: limit ?? PAGE_DEFAULT,
			});
			return detail ? listed : { ...listed, tasks: listed.tasks.map(compactTask) };
		},
	}),
	tool({
		name: "get_task",
		title: "Get task",
		description:
			"Use it to see how each attempt at a task went. Reads one task with its runs, newest last; a task with no runs is still queued, waiting for a runner to claim it. A task routed because no worker was named also has routedModel (provider/modelId) and routeReason. Each run: each run's id, attempt, status, outcome (pr_opened|no_change|failed|stopped|budget_cap|timed_out, or null while it runs), modelId, usd, checksPassed (null until checks ran), prNumber, startedAt and endedAt. detail: true adds the task's prompt and each run's provider, mode, tokens, activeMs, ownerInterrupts, unansweredQuestions (questions for the owner no one answered; a run with any is no first-try pass) and timings. A pull request's review and merge are read with get_review by repo and prNumber; landing says if its pull request landed.",
		input: { taskId, detail: detailInput("the prompt and every run field") },
		output: {
			taskUrl: z.string(),
			task: taskItem.extend({ report: z.looseObject({ state: z.string() }).optional(), prompt: z.string().optional().describe("With detail") }),
			runs: z.array(runItem),
		},
		writes: false,
		recover: { ...READ_RECOVERY, not_found: TASK_RECOVERY.not_found },
		run: async (c, { detail, ...args }) => {
			const found = await c.request<TaskDetail>("GET", "/tasks/get", args);
			const url = taskUrl(found.task.id, c.siteOrigin);
			if (detail) return { ...found, taskUrl: url };
			const report = found.task.report;
			return { taskUrl: url, task: { ...compactTask(found.task), ...(report ? { report } : {}) }, runs: found.runs.map(compactRun) };
		},
	}),
	tool({
		name: "cancel_task",
		title: "Cancel task",
		description:
			"Use it to drop a task for good (stop_run stops only the current attempt and keeps the task). Stops a task that has not ended (queued, running or needs_you); its status becomes stopped and its runs keep their records. An ended task is refused. Needs the tasks:write scope. Returns { before, after }, each the task as get_task shows it.",
		input: { taskId },
		output: { before: taskView, after: taskView },
		writes: true,
		recover: TASK_RECOVERY,
		run: (c, a) => c.request<TaskCancelled>("POST", "/tasks/cancel", a),
	}),
	tool({
		name: "retry_task",
		title: "Retry task",
		description:
			"Use it to run a failed or stopped task again, such as a get_inbox budget_stop or owner_end item once its cause is fixed (to change the prompt, start a new task instead). Pass optional host (local or cloud) to hand off the retry between your local runner and CodePanel Cloud, and for a routed or delegated task a tier (economy, balanced, frontier) or model (provider/modelId) to run it on next: a delegated task's report names the next tier when its run fails. Queues the task again, so a runner claims it as its next attempt, and its earlier runs leave the inbox. A task already queued is left as it is, so the same call again changes nothing; a cancelled or succeeded task, one with a run in progress or one at its run limit is refused. Undo with cancel_task. Needs tasks:write. Returns { before, after }, each the task as get_task shows it.",
		input: {
			taskId,
			host: z
				.enum(TASK_HOSTS)
				.optional()
				.describe("Optional host override to hand off the retry between local and cloud"),
			tier: z
				.enum(["economy", "balanced", "frontier"])
				.optional()
				.describe("The tier its next run is on; a routed task only"),
			model: z
				.string()
				.optional()
				.describe("provider/modelId its next run is on, instead of a tier"),
			prefer: z
				.enum(["open_weight", "any"])
				.optional()
				.describe("With tier: open_weight (default) ranks open-weight coding models first"),
		},
		output: { before: taskView, after: taskView, taskUrl: z.string(), nextAction: z.string() },
		writes: true,
		idempotent: true,
		recover: RETRY_RECOVERY,
		run: async (c, a, context) => {
			const retried = await c.request<TaskRetried>("POST", "/tasks/retry", a);
			// The task is queued; wake local runner only when the effective host is not cloud.
			if (retried.after.host !== "cloud") await context?.localRunner?.wake().catch(() => false);
			return { ...retried, ...followTask(retried.after.id, c.siteOrigin) };
		},
	}),
];
