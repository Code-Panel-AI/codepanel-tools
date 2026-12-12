/**
 * The fleet (GET /fleet/swarms and POST /tasks/bulk): the account's team
 * runs as swarms, each with its subtasks' progress and spend against the
 * team's cap, and stopping, retrying, pausing or resuming many tasks in one
 * call. Every task
 * as a row is list_tasks (autopilotTaskTools.ts).
 */
import { z } from "zod";
import type { Swarms, TasksBulked } from "../../client/src/apiTypes";
import { BULK_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

/** The most tasks one bulk_tasks call takes (convex/autopilot/fleetCore.ts). */
const MAX_BULK_TASKS = 100;

const swarm = z.object({
	runId: z.string().describe("The team run; read it with get_run"),
	taskId: z.string(),
	title: z.string(),
	team: z.string().describe("The team's name"),
	repo: z.string().nullable(),
	status: z.string().describe("The run's status"),
	live: z.boolean().describe("The run has not ended"),
	pauseRequested: z
		.boolean()
		.describe("A pause stands (pause_run); status reads paused once the runner parked it"),
	total: z.number().describe("Subtasks started"),
	merged: z.number().describe("Subtasks done whose review did not block them"),
	running: z.number(),
	failed: z.number(),
	usd: z.number().describe("What the run has spent"),
	capUsd: z.number().describe("The team's cap on one run's spend"),
	startedAt: z.number().describe("Epoch ms"),
});

export const FLEET_TOOLS = [
	tool({
		name: "list_swarms",
		title: "List swarms",
		description:
			"Use it to see how the account's team runs are going at a glance: each swarm (one team run) with its team, task title, repo, status, live (not ended), subtasks total, merged, running and failed, and usd spent against capUsd, the team's cap per run. Live swarms first, then ended ones, newest first. Filter before paging. Pass nextCursor as cursor with the same filters for more. Read one in full with get_run (runId); stop or retry many tasks at once with bulk_tasks.",
		input: {
			repo: z.string().optional().describe("Repository owner/name"),
			state: z.enum(["all", "live", "ended"]).optional(),
			search: z
				.string()
				.max(120)
				.optional()
				.describe("Match all words across team, task title and repository. Up to 16 words."),
			limit: z.number().int().min(1).max(100).optional().describe("Default 12"),
			cursor: z.string().optional().describe("Pass nextCursor with unchanged filters"),
		},
		output: { swarms: z.array(swarm), nextCursor: z.string().nullable().optional() },
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request<Swarms>("GET", "/fleet/swarms", a),
	}),
	tool({
		name: "bulk_tasks",
		title: "Bulk stop, retry, pause or resume tasks",
		description: `Use it to act on many tasks in one call instead of one call each: taskIds (1 to ${MAX_BULK_TASKS}, from list_tasks) and action stop, retry, pause, resume or cheaper. stop and retry act as cancel_task and retry_task; pause and resume act as pause_run and resume_run on each task's run still going, which parks at its next turn and keeps its worktree; cheaper acts as switch_model with cheaper: true, moving each run going to the agent one step cheaper at its next turn. Each task is handled on its own: one refused (not found, already ended for stop, cancelled or succeeded or running for retry, no run going or an external agent CLI for pause) leaves the others done and says why in its result's error. A runner on this machine is woken to act at once. Needs tasks:write. Returns { done, failed, results }, each result { taskId, ok, error }.`,
		input: {
			taskIds: z
				.array(z.string())
				.min(1)
				.max(MAX_BULK_TASKS)
				.describe("Ids of tasks, from list_tasks"),
			action: z.enum(["stop", "retry", "pause", "resume", "cheaper"]),
		},
		output: {
			done: z.number(),
			failed: z.number(),
			results: z.array(
				z.object({
					taskId: z.string(),
					ok: z.boolean(),
					error: z.string().nullable().describe("Why not, when ok is false"),
				}),
			),
		},
		writes: true,
		recover: BULK_RECOVERY,
		run: async (c, a, context) => {
			const bulked = await c.request<TasksBulked>("POST", "/tasks/bulk", a);
			// The tasks are recorded; a wake that fails only leaves the runner to its next check.
			await context?.localRunner?.wake().catch(() => false);
			return bulked;
		},
	}),
];
