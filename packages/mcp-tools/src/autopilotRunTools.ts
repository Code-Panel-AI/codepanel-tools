/**
 * The agent app's runs (GET /tasks/runs/get and the routes next to it): start a task,
 * read a run, wait on it, answer what it asks, read its diff, stop it. Every tool
 * lists an outputSchema and returns structuredContent; reads are compact unless
 * `detail` is set; a refusal carries a stable `reason` and the `nextAction` to take.
 */

import { z } from "zod";
import { RUN_MESSAGE_MODES, TASK_HOSTS } from "../../client/src/agentLiterals";
import type {
	BudgetStopRecovered,
	InterruptAnswered,
	ModelSwitched,
	RunDetail,
	RunDiff,
	RunEvidence,
	RunMessageSent,
	RunPaused,
	RunResumed,
	RunStopped,
	TaskCreated,
} from "../../client/src/apiTypes";
import { REPLY_MAX_CHARS } from "../../client/src/sessionLiterals";
import { waitForRun } from "../../client/src/waitRun";
import { RUN_RECOVERY, START_TASK_RECOVERY } from "./agentAppRecovery";
import {
	BEFORE_AFTER_INTERRUPT,
	BEFORE_AFTER_RUN,
	compactRunDetail,
	RUN_DETAIL_OUTPUT,
	RUN_DIFF_OUTPUT,
	RUN_MESSAGE_OUTPUT,
	TASK_STARTED_OUTPUT,
	WAIT_RUN_OUTPUT,
} from "./autopilotRunSchemas";
import { repo, type ToolContext, tool } from "./define";
import { evidencePage } from "./evidencePage";
import { followTask } from "./followTask";
import { machineArg } from "./machineTools";
import { CALL_LIMIT } from "./waitTools";

const runId = z.string().describe("Id of a run, from get_task's runs");
const detail = z.boolean().optional();
const MS = 1000;
/** A run or inbox wait returns within this by default, and never past the host's cap. */
export const DEFAULT_WAIT_SECONDS = 45;
export const MAX_WAIT_SECONDS = 600;

/** A wait's timeout: the seconds asked (or the default), held to what the host allows. */
export function cappedWaitMs(
	context: ToolContext | undefined,
	seconds: number | undefined,
): number {
	// Unasked, a call waits as long as the client allows, so one call usually sees the end.
	const asked =
		seconds === undefined ? (context?.maxWaitMs ?? DEFAULT_WAIT_SECONDS * MS) : seconds * MS;
	return context?.maxWaitMs === undefined ? asked : Math.min(asked, context.maxWaitMs);
}

export const START_TASK_TOOL = "start_task";

export const AUTOPILOT_RUN_TOOLS = [
	tool({
		name: START_TASK_TOOL,
		title: "Start task",
		description:
			"Use it when the user wants work handed to a CodePanel coding agent, such as \"start a cloud session in CodePanel\": it queues a task on a connected repository, and by default it runs in CodePanel's cloud (a sandbox with a shell and the repository checked out), uses nothing on this machine, and opens a pull request that CodePanel reviews and lands. To pick the model (any provider/modelId from list_models, or a tier) or hand off follow-up work with a brief, use delegate_task. Pass repo (owner/name), title (one line) and prompt (up to 20,000 characters), and optionally who works it (codingAgentId from list_coding_agents, or teamId from list_teams; with neither, the repository's team or the account's default; with no team either, CodePanel routes it: a cheap call sizes the prompt to a list_models tier (small economy, medium balanced, large frontier; balanced if it fails), and an agent whose record here clears routing's bar wins; task.routedModel and task.routeReason say which and why), host, machine (a bigger size or a GPU; list_machines), prNumber and ticket. host: cloud is the default (the repository's environment can set another); local only when the user asks for their own machine, for a CodePanel runner there to claim (runnerWoken: true when one on this machine was woken).  In a client that takes MCP tasks (Claude Code), the call runs in the background and its answer is the run's report, delivered to this session when the run ends; in any other client (the Claude desktop app, ChatGPT, Gemini), call wait as nextAction says, to hear the report in this conversation. Needs tasks:write. Returns { task, runnerWoken, nextAction }; task.host says where it runs. Undo with cancel_task.",
		input: {
			repo,
			idempotencyKey: z
				.string()
				.max(128)
				.optional()
				.describe("Use a fresh UUID per launch and reuse it unchanged on transport retries."),
			codingAgentId: z
				.string()
				.optional()
				.describe(
					"Id of a coding agent, from list_coding_agents; overrides routing. Leave out for a team or to route",
				),
			teamId: z
				.string()
				.optional()
				.describe(
					"Id of a team, from list_teams; with neither id, the repository's or default team",
				),
			title: z.string().describe("One line naming the work"),
			prompt: z.string().describe("What the agent should do, with whatever context it needs"),
			host: z
				.enum(TASK_HOSTS)
				.optional()
				.describe(
					"Where it runs: cloud (default: CodePanel's cloud sandbox) or local (a CodePanel runner on the user's machine, only when they ask)",
				),
			machine: machineArg.optional(),
			prNumber: z
				.number()
				.int()
				.positive()
				.optional()
				.describe("Optional pull request number this task acts on"),
			ticket: z
				.string()
				.optional()
				.describe(
					"The tracker ticket it works, such as TKT-008398: sent to the account's AI Gateway as metadata and held to the per-ticket cap",
				),
			land: z
				.boolean()
				.optional()
				.describe(
					"Land its pull request once the gate passes on the head: merge queue, else squash auto-merge (default: host cloud); see task.landing",
				),
			artifactId: z
				.string()
				.optional()
				.describe(
					"Approved design artifact id. Coordinate mode requires an owner-approved repository revision, writeScope and acceptanceCommand. Check preview_governance first.",
				),
			lane: z
				.string()
				.max(80)
				.optional()
				.describe("Domain lane this task operates in (e.g. billing, reviews, web)"),
			writeScope: z
				.array(z.string().min(1).max(300))
				.max(50)
				.optional()
				.describe(
					"Repo-relative path prefixes this task may edit; checked against active ticket leases, presence, and congestion hotspots",
				),
			acceptanceCommand: z
				.string()
				.max(500)
				.optional()
				.describe("Deterministic command proving this task's acceptance criteria"),
			maxDiffLines: z
				.number()
				.int()
				.min(1)
				.max(10_000)
				.optional()
				.describe("Per-task diff-line blast-radius cap for anti-slop checks"),
			allowSurfaceGrowth: z
				.boolean()
				.optional()
				.describe("Explicit opt-in permitting net-new workflows, scripts, or rule docs"),
		},
		output: TASK_STARTED_OUTPUT,
		writes: true,
		recover: START_TASK_RECOVERY,
		run: async (c, a, context) => {
			const created = await c.request<TaskCreated>("POST", "/tasks", a);
			const runnerWoken =
				created.task.host === "local" ? ((await context?.localRunner?.wake()) ?? false) : false;
			return { ...created, runnerWoken, ...followTask(created.task.id) };
		},
	}),
	tool({
		name: "get_run",
		title: "Get run",
		description:
			"Use it to read a run once, such as the interruptId to answer. It returns: status (starting, working, waiting, checking, then succeeded, failed or stopped), outcome, model, measures and checks; the interrupts waiting for an answer (waiting, each with its interruptId and what it asks); the committed branch's diff summary; and, once it ends, run.prNumber and run.publish, which name the pull request the runner opened (its review: get_review) or why there is none. To wait for a change, wait (kind run) blocks instead of a polling loop. Compact by default, with the task's id, repo, title and status; detail: true adds settled interrupts and the whole task.",
		input: { runId, detail: detail.describe("Add settled interrupts and the whole task") },
		output: RUN_DETAIL_OUTPUT,
		writes: false,
		recover: RUN_RECOVERY,
		run: async (c, a) => {
			const found = await c.request<RunDetail>("GET", "/tasks/runs/get", a);
			return a.detail ? found : compactRunDetail(found);
		},
	}),
	tool({
		name: "wait_for_run",
		title: "Wait for run",
		description: `Use it after start_task once the task has a run, and after each answer_interrupt: it blocks until the run ends or an interrupt needs an answer, in one call. Returns { reason, cursor, source, detail }: reason ended, needs_you (an interrupt waits; answer_interrupt answers it) or timeout (still running; calling again resumes); detail is get_run's compact view; get_run_diff reads the patch. One call blocks as long as the server allows the client (${CALL_LIMIT}), or timeoutSeconds when shorter. On this machine's runner it follows the run's events and reports each status as progress; pass cursor back as afterSeq to resume there.`,
		input: {
			runId,
			until: z
				.enum(["attention", "end"])
				.optional()
				.describe(
					"attention (default): also return when an interrupt waits; end: only when the run ends",
				),
			afterSeq: z.number().int().min(0).optional().describe("The cursor a previous call returned"),
			timeoutSeconds: z
				.number()
				.int()
				.positive()
				.max(MAX_WAIT_SECONDS)
				.optional()
				.describe("Seconds to wait, default your client's limit; that limit wins when shorter"),
		},
		output: WAIT_RUN_OUTPUT,
		writes: false,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const waited = await waitForRun(c, {
				runId: a.runId,
				until: a.until ?? "attention",
				afterSeq: a.afterSeq ?? 0,
				timeoutMs: cappedWaitMs(context, a.timeoutSeconds),
				signal: context?.signal,
				progress: context?.progress,
				sleep: context?.sleep,
				now: context?.now,
				local: context?.localRunner ? (id) => context.localRunner?.find(id) ?? null : null,
			});
			return { ...waited, detail: compactRunDetail(waited.detail) };
		},
	}),
	tool({
		name: "answer_interrupt",
		title: "Answer interrupt",
		description:
			"Use it when wait (kind run) returns needs_you, to answer what the run is waiting on: runId, interruptId (from get_run's or wait's waiting) and answer allow or deny. A question (kind question) can instead get answer reply with text (up to 4,000 characters), which goes back to the agent as the owner's reply; the app's Let it decide sends \"Use your judgment: choose what you think is best, go on, and say in your final reply what you chose and why.\" The run goes on at once on this machine's runner, elsewhere within 10 seconds; a denied action is not taken and the agent is told why. The same answer again changes nothing; a reply to a permission, a settled or expired interrupt, or an ended run is refused with reason and nextAction. Needs interrupts:answer, which an agent's token has only when the owner ticked it; without it the call is refused (missing_scope). Returns { before, after }.",
		input: {
			runId,
			interruptId: z.string().describe("From get_run's waiting"),
			answer: z.enum(["allow", "deny", "reply"]),
			text: z
				.string()
				.trim()
				.max(REPLY_MAX_CHARS)
				.optional()
				.describe("With answer reply: what the agent should do, up to 4,000 characters"),
			agent: z.string().optional().describe("Your name, recorded as who answered"),
		},
		output: BEFORE_AFTER_INTERRUPT,
		writes: true,
		idempotent: true,
		recover: RUN_RECOVERY,
		// A runner on this machine reads the answer now rather than at its next check.
		run: async (c, a, context) => {
			const answered = await c.request<InterruptAnswered>("POST", "/tasks/runs/answer", a);
			// The answer is recorded; a wake that fails only leaves the runner to its next check.
			await context?.localRunner?.wake().catch(() => false);
			return answered;
		},
	}),
	tool({
		name: "get_run_evidence",
		title: "Get cloud browser evidence",
		description:
			"Read the latest recorded browser check for a cloud run, its viewport, step and expiry. Detail returns bounded JPEG and WebM fragments. Append each field separately until nextCursor is null. Prefer CLI for full files. Check get_run separately for overall verification. Requires read.",
		input: {
			runId,
			detail: detail.describe("Return base64 fragments"),
			cursor: z.string().max(64).optional().describe("nextCursor for this run"),
		},
		output: {
			nextCursor: z.string().nullable().optional(),
			evidence: z
				.object({
					viewport: z.enum(["desktop", "mobile"]),
					result: z.enum(["passed", "failed"]),
					step: z.number(),
					capturedAt: z.number(),
					expiresAt: z.number(),
					screenshot: z.string().optional(),
					video: z.string().optional(),
				})
				.nullable(),
			nextAction: z.string(),
		},
		writes: false,
		recover: RUN_RECOVERY,
		run: async (c, { runId, detail, cursor }) =>
			evidencePage(
				await c.request<RunEvidence>("GET", "/tasks/runs/evidence", {
					runId,
					fragment: cursor ?? (detail ? "start" : undefined),
				}),
				cursor !== undefined || detail === true,
			),
	}),
	tool({
		name: "get_run_diff",
		title: "Get run diff",
		description:
			"Use it to check a run's work before merging or rerunning it. It reads what the run changed: its branch, base and head commits, files changed, insertions and deletions, and the diffstat. Whether the branch was pushed or opened as a pull request is get_run's run.publish. Compact by default; detail: true adds the patch, cut at 200,000 characters (truncated says so). diff is null until the run has committed.",
		input: { runId, detail: detail.describe("Add the patch") },
		output: RUN_DIFF_OUTPUT,
		writes: false,
		recover: RUN_RECOVERY,
		run: (c, a) => c.request<RunDiff>("GET", "/tasks/runs/diff", a),
	}),
	tool({
		name: "stop_run",
		title: "Stop run",
		description:
			"Use it to halt an attempt going the wrong way: it stops a run that has not ended, which ends as stopped, its waiting interrupts are denied, and its runner stops it at the next step. The task stays, so it can run again (retry_task); cancel_task drops the task too. An ended run is refused (reason run_ended). Needs tasks:write. Returns { before, after }.",
		input: { runId },
		output: BEFORE_AFTER_RUN,
		writes: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const stopped = await c.request<RunStopped>("POST", "/tasks/runs/stop", a);
			await context?.localRunner?.wake().catch(() => false);
			return stopped;
		},
	}),
	tool({
		name: "pause_run",
		title: "Pause run",
		description:
			"Use it to hold a run without losing its place, such as to look at its work or change its model. Every agent in the run (a swarm's children too) finishes the turn it is in and holds before the next: no model call, no new subagent, and the worktree stays. Status reads paused once the runner has parked it (pausedAt, and pauseLatencyMs from the request); until then pauseRequestedAt is set. A runner on this machine acts at once, one elsewhere within its next check. Pausing again changes nothing. An ended run is refused (run_ended), and so is a run on an external agent CLI (pause_unsupported: use stop_run). Needs tasks:write. Returns { before, after }. Undo with resume_run.",
		input: { runId },
		output: BEFORE_AFTER_RUN,
		writes: true,
		idempotent: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const paused = await c.request<RunPaused>("POST", "/tasks/runs/pause", a);
			await context?.localRunner?.wake().catch(() => false);
			return paused;
		},
	}),
	tool({
		name: "switch_model",
		title: "Switch model",
		description:
			"Use it to move a run to another model without losing its place, such as when it is spending too fast. Give runId and either codingAgentId (an agent on CodePanel's loop, from list_coding_agents) or cheaper: true, which picks your agent one step cheaper for the same work. The runner switches at the run's next turn: the history carries over, reasoning the old model wrote is not sent to the new one, and the run's caps still hold. switchTo shows the switch asked for; lastSwitch, once made, the models before and after and the reason. A team run switches its orchestrator; subagents keep their own. An ended run is refused (run_ended), and so is an external agent CLI (switch_unsupported). Needs tasks:write. Returns { before, after }.",
		input: {
			runId,
			codingAgentId: z.string().optional().describe("The agent whose model to switch to"),
			cheaper: z.boolean().optional().describe("Pick the agent one step cheaper instead"),
			reason: z.string().optional().describe("Why, kept with the switch (up to 200 characters)"),
		},
		output: BEFORE_AFTER_RUN,
		writes: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const switched = await c.request<ModelSwitched>("POST", "/tasks/runs/switch", a);
			await context?.localRunner?.wake().catch(() => false);
			return switched;
		},
	}),
	tool({
		name: "recover_budget_stop",
		title: "Recover budget stop",
		description:
			"Use it on a get_inbox budget_stop item to get the work going again. action raise with usd adds that much to the cap that stopped it (the run's agent's budget, or its team's cap per run, as update_coding_agent or update_team would; it needs agents:write too), then queues the task again; action cheaper moves the task to your agent one step cheaper for the same work and queues it again (not for a team's task). The stopped run has ended, so the task runs again as its next attempt. A run that did not stop at its budget is refused. Needs tasks:write. Returns { taskId, action, capUsd, modelId }.",
		input: {
			runId,
			action: z.enum(["raise", "cheaper"]),
			usd: z.number().positive().max(1000).optional().describe("With raise: dollars to add"),
		},
		output: {
			taskId: z.string(),
			action: z.string(),
			capUsd: z.number().nullable().describe("The cap per run after a raise"),
			modelId: z.string().nullable().describe("The model the task moved to"),
		},
		writes: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const done = await c.request<BudgetStopRecovered>("POST", "/tasks/runs/recover", a);
			await context?.localRunner?.wake().catch(() => false);
			return done;
		},
	}),
	tool({
		name: "resume_run",
		title: "Resume run",
		description:
			"Use it to let a paused run go on: its agents continue from the history they hold, on the same worktree. pauseRequestedAt clears at once; status reads paused until the runner reports it working again (at once on this machine's runner). A run not paused changes nothing; an ended run is refused (run_ended). Needs tasks:write. Returns { before, after }.",
		input: { runId },
		output: BEFORE_AFTER_RUN,
		writes: true,
		idempotent: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const resumed = await c.request<RunResumed>("POST", "/tasks/runs/resume", a);
			await context?.localRunner?.wake().catch(() => false);
			return resumed;
		},
	}),
	tool({
		name: "send_run_message",
		title: "Send run message",
		description:
			"Use it to steer a live local or cloud CodePanel loop run without stopping it: pass runId, text (up to 4,000 characters), and optional mode (steer by default to mark the message urgent for the next model turn, or queue to append as standard follow-up guidance before the next turn). The runner peeks pending messages before the next model call, logs each as a steering event, appends it to conversation history, and then acknowledges delivery. Ended runs are refused (run_ended); external agent CLI runs and runs already checking or reviewing are refused (message_unsupported). Needs tasks:write. Returns { message }.",
		input: {
			runId,
			text: z
				.string()
				.max(4_000)
				.describe("Steering or queued message for the agent, up to 4,000 characters"),
			mode: z
				.enum(RUN_MESSAGE_MODES)
				.optional()
				.describe("steer (default, prioritize now) or queue (append for the next turn)"),
		},
		output: RUN_MESSAGE_OUTPUT,
		writes: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const sent = await c.request<RunMessageSent>("POST", "/tasks/runs/message", a);
			await context?.localRunner?.wake().catch(() => false);
			return sent;
		},
	}),
];
