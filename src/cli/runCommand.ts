/**
 * `codepanel run get|wait|answer|diff|stop|pause|resume <runId>`: one agent app run, the
 * same calls as the MCP run tools (packages/mcp-tools/src/autopilotRunTools.ts), and
 * `codepanel tasks [--status s] [--repo owner/name]` for the task list.
 * `run wait` follows this machine's runner when the run is on it and says
 * where to resume (--after) when it times out.
 */

import { RUN_MESSAGE_MODES, type RunMessageMode } from "@codepanel/client/agentLiterals";
import type {
	BudgetStopRecovered,
	InterruptAnswered,
	ModelSwitched,
	RunDetail,
	RunDiff,
	RunMessageSent,
	RunPaused,
	RunResumed,
	RunStopped,
	TaskList,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import {
	type LocalCheckpointList,
	type LocalCheckpointRewind,
	listLocalCheckpoints,
	pickLocalRunner,
	rewindLocalCheckpoint,
	wakeLocalRunner,
} from "@codepanel/client/localRunner";
import { formatSpend } from "@codepanel/client/money";
import { REPLY_MAX_CHARS } from "@codepanel/client/sessionLiterals";
import { type WaitRunResult, waitForRun } from "@codepanel/client/waitRun";
import { problemLines } from "./problemText";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type RunCommand =
	| { kind: "run.get"; runId: string; detail: boolean }
	| {
			kind: "run.wait";
			runId: string;
			until: "attention" | "end";
			afterSeq: number;
			timeoutSeconds: number;
	  }
	| {
			kind: "run.answer";
			runId: string;
			interruptId: string;
			answer: "allow" | "deny" | "reply";
			text?: string;
			agent?: string;
	  }
	| { kind: "run.diff"; runId: string; detail: boolean }
	| { kind: "run.stop"; runId: string }
	| { kind: "run.pause"; runId: string }
	| { kind: "run.recover"; runId: string; action: "raise" | "cheaper"; usd?: number }
	| {
			kind: "run.switch";
			runId: string;
			codingAgentId?: string;
			cheaper?: boolean;
			reason?: string;
	  }
	| { kind: "run.resume"; runId: string }
	| { kind: "run.checkpoints"; runId: string }
	| { kind: "run.rewind"; runId: string; turn: number }
	| { kind: "run.message"; runId: string; text: string; mode: RunMessageMode }
	| { kind: "tasks"; status?: string; repo?: string };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

const DEFAULT_WAIT_SECONDS = 300;
const MS = 1000;

function wholeNumber(value: string | undefined, name: string, fallback: number): number {
	if (value === undefined) return fallback;
	if (!/^\d+$/.test(value)) throw new UsageError(`--${name} must be a whole number`);
	return Number(value);
}

function parseWait(runId: string, r: FlagReader): RunCommand {
	const until = r.flag("until") ?? "attention";
	if (until !== "attention" && until !== "end")
		throw new UsageError("--until must be attention or end");
	return {
		kind: "run.wait",
		runId,
		until,
		afterSeq: wholeNumber(r.flag("after"), "after", 0),
		timeoutSeconds: wholeNumber(r.flag("timeout"), "timeout", DEFAULT_WAIT_SECONDS),
	};
}

/** `positionals` are what follows `run`. */
export function parseRun(positionals: string[], r: FlagReader): RunCommand {
	const [verb, runId, ...rest] = positionals;
	if (!runId) throw new UsageError("expected a run id");
	if (verb === "recover") {
		const [action, amount, ...extra] = rest;
		noExtra(extra);
		if (action === "cheaper" && amount === undefined) return { kind: "run.recover", runId, action };
		const usd = Number(amount);
		if (action !== "raise" || !Number.isFinite(usd) || usd <= 0) {
			throw new UsageError("expected recover raise <usd> or recover cheaper");
		}
		return { kind: "run.recover", runId, action, usd };
	}
	if (verb === "switch") {
		const [agentId, ...extra] = rest;
		noExtra(extra);
		const cheaper = r.bool("cheaper");
		if (!agentId && !cheaper) throw new UsageError("expected an agent id or --cheaper");
		return {
			kind: "run.switch",
			runId,
			...(agentId ? { codingAgentId: agentId } : { cheaper: true }),
			reason: r.flag("reason"),
		};
	}
	if (verb === "message") {
		const text = rest.join(" ").trim();
		if (text === "") throw new UsageError("expected message text after the run id");
		const rawMode = r.flag("mode");
		if (rawMode !== undefined && !(RUN_MESSAGE_MODES as readonly string[]).includes(rawMode)) {
			throw new UsageError(`--mode must be one of: ${RUN_MESSAGE_MODES.join(", ")}`);
		}
		return {
			kind: "run.message",
			runId,
			text,
			mode: (rawMode as RunMessageMode | undefined) ?? "steer",
		};
	}
	if (verb === "answer") {
		const [interruptId, answer, ...words] = rest;
		if (!interruptId) throw new UsageError("expected an interrupt id");
		const agent = r.flag("agent");
		// The reply's words are joined with single spaces, as a shell passes them; quote it to keep it one line.
		if (answer === "reply") {
			const text = words.join(" ").trim();
			if (text === "") throw new UsageError("expected the reply's text after reply");
			if (text.length > REPLY_MAX_CHARS)
				throw new UsageError(
					`Shorten the reply to ${REPLY_MAX_CHARS} characters or fewer and retry.`,
				);
			return { kind: "run.answer", runId, interruptId, answer, text, agent };
		}
		noExtra(words);
		if (answer !== "allow" && answer !== "deny") {
			throw new UsageError("expected allow, deny, or reply <text>");
		}
		return { kind: "run.answer", runId, interruptId, answer, agent };
	}
	if (verb === "rewind") {
		const [turnRaw, ...extra] = rest;
		noExtra(extra);
		if (!turnRaw || !/^\d+$/.test(turnRaw) || Number(turnRaw) < 1) {
			throw new UsageError("expected run rewind <runId> <turn>");
		}
		return { kind: "run.rewind", runId, turn: Number(turnRaw) };
	}
	noExtra(rest);
	switch (verb) {
		case "get":
		case "diff":
			return { kind: `run.${verb}`, runId, detail: r.bool("detail") };
		case "wait":
			return parseWait(runId, r);
		case "stop":
		case "pause":
		case "resume":
		case "checkpoints":
			return { kind: `run.${verb}`, runId };
		default:
			throw new UsageError(
				"expected run get, wait, answer, diff, stop, pause, resume, switch, message, recover, checkpoints or rewind",
			);
	}
}

export function parseTasks(rest: string[], r: FlagReader): RunCommand {
	noExtra(rest);
	return { kind: "tasks", status: r.flag("status"), repo: r.flag("repo") };
}

/** A runner on this machine reads an answer or a stop now rather than at its next check. */
async function thenWake<T>(written: Promise<T>): Promise<T> {
	const result = await written;
	// The write is recorded; a wake that fails only leaves the runner to its next check.
	await wakeLocalRunner().catch(() => false);
	return result;
}

export function executeRun(command: RunCommand, client: CodePanelClient): Promise<unknown> {
	switch (command.kind) {
		case "tasks":
			return client.request<TaskList>("GET", "/tasks", {
				status: command.status,
				repo: command.repo,
			});
		case "run.get":
		case "run.diff": {
			const input = { runId: command.runId, detail: command.detail };
			return command.kind === "run.get"
				? client.request<RunDetail>("GET", "/tasks/runs/get", input)
				: client.request<RunDiff>("GET", "/tasks/runs/diff", input);
		}
		case "run.stop":
			return thenWake(
				client.request<RunStopped>("POST", "/tasks/runs/stop", { runId: command.runId }),
			);
		case "run.recover": {
			const { kind: _, ...input } = command;
			return thenWake(client.request<BudgetStopRecovered>("POST", "/tasks/runs/recover", input));
		}
		case "run.switch": {
			const { kind: _, ...input } = command;
			return thenWake(client.request<ModelSwitched>("POST", "/tasks/runs/switch", input));
		}
		case "run.pause":
		case "run.resume": {
			const path = command.kind === "run.pause" ? "/tasks/runs/pause" : "/tasks/runs/resume";
			return thenWake(client.request<RunPaused>("POST", path, { runId: command.runId }));
		}
		case "run.message": {
			const { kind: _, ...input } = command;
			return thenWake(client.request<RunMessageSent>("POST", "/tasks/runs/message", input));
		}
		case "run.answer": {
			const { kind: _, ...input } = command;
			return thenWake(
				client.request<InterruptAnswered>("POST", "/tasks/runs/answer", {
					...input,
					agent: input.agent ?? process.env.CODEPANEL_AGENT,
				}),
			);
		}
		case "run.wait":
			return waitForRun(client, {
				...command,
				timeoutMs: command.timeoutSeconds * MS,
				local: (runnerId) => pickLocalRunner(runnerId),
			});
		case "run.checkpoints":
		case "run.rewind": {
			const runner = pickLocalRunner(null);
			if (!runner) return Promise.reject(new Error("No local runner is running on this machine."));
			return command.kind === "run.checkpoints"
				? listLocalCheckpoints(runner, command.runId)
				: rewindLocalCheckpoint(runner, command.runId, command.turn);
		}
	}
}

function detailText(d: RunDetail): string {
	const r = d.run;
	const head = `${r.id} ${r.status}${r.outcome ? ` (${r.outcome})` : ""} on ${d.task.repo ?? "a removed repository"}: ${d.task.title}`;
	const waiting = d.waiting.map((i) => `  waiting ${i.interruptId}: ${i.summary}`);
	const diff = d.diff
		? [
				`  diff ${d.diff.branch}: ${d.diff.filesChanged} files, +${d.diff.insertions} -${d.diff.deletions}`,
			]
		: [];
	const problem = r.problem ? problemLines(r.problem, "  ") : [];
	const rest = [...publishLines(d), ...agentLines(d), ...runnerLine(d)];
	return [head, ...problem, ...waiting, ...diff, ...rest].join("\n");
}

/** What the runner's publish step did: the pull request, the branch alone, or why nothing went up. */
function publishLines(d: RunDetail): string[] {
	const p = d.run.publish;
	if (!p) return [];
	const pr = d.run.prNumber === null ? "" : ` #${d.run.prNumber}`;
	const what = p.state === "failed" ? "not pushed" : `${p.state.replace(/_/g, " ")}${pr}`;
	const where = p.prUrl ?? p.branch;
	const lines = [`  publish ${what}${where === null ? "" : `: ${where}`}`];
	if (p.reason !== null) lines.push(`    why: ${p.reason}`);
	if (p.nextAction !== null) lines.push(`    next: ${p.nextAction}`);
	return lines;
}

/** A team run's subagents: model and spend, and each review's verdict, cost and why. */
function agentLines(d: RunDetail): string[] {
	return d.agents.flatMap((a) => {
		const line = `  agent ${a.nodeId} ${a.provider}/${a.modelId} ${formatSpend(a.usd)}`;
		const r = a.review;
		if (!r) return [line];
		const why = r.note ? `: ${r.note}` : "";
		return [line, `    review ${r.verdict} ${formatSpend(r.usd)}${why}`];
	});
}

/** Said only while the run is unfinished and its runner has stopped checking in: no one is working it. */
function runnerLine(d: RunDetail): string[] {
	if (d.run.endedAt !== null || d.runner.state !== "offline") return [];
	const seen =
		d.runner.lastSeenAt === null ? "" : ` since ${new Date(d.runner.lastSeenAt).toISOString()}`;
	return [`  runner offline${seen}: start the desktop app or \`bun run runner\` to resume`];
}

function waitText(command: RunCommand & { kind: "run.wait" }, w: WaitRunResult): string {
	const next =
		w.reason === "needs_you"
			? `Answer: codepanel run answer ${command.runId} <interruptId> allow|deny|reply <text>`
			: w.reason === "timeout"
				? `Still going. Resume: codepanel run wait ${command.runId}${w.cursor === null ? "" : ` --after ${w.cursor}`}`
				: "";
	return [detailText(w.detail), next].filter((line) => line !== "").join("\n");
}

export function formatRun(command: RunCommand, result: unknown): string {
	switch (command.kind) {
		case "tasks":
			return (result as TaskList).tasks
				.map((t) => `${t.id} ${t.status.padEnd(9)} ${t.repo ?? "-"}  ${t.title}`)
				.join("\n");
		case "run.get":
			return detailText(result as RunDetail);
		case "run.wait":
			return waitText(command, result as WaitRunResult);
		case "run.diff": {
			const { diff } = result as RunDiff;
			if (diff === null) return "No diff yet: the run has not committed its branch.";
			return [
				`${diff.branch} ${diff.base.slice(0, 8)}..${diff.head.slice(0, 8)}`,
				diff.stat,
				diff.patch ?? "",
			]
				.filter((part) => part !== "")
				.join("\n");
		}
		case "run.answer": {
			const { after } = result as InterruptAnswered;
			return `${after.interruptId} is ${after.state}.`;
		}
		case "run.stop": {
			const { before, after } = result as RunStopped;
			return `${after.id} was ${before.status}; now ${after.status}. Its task can run again.`;
		}
		case "run.pause": {
			const { after } = result as RunPaused;
			return after.status === "paused"
				? `${after.id} is paused. Resume: codepanel run resume ${after.id}`
				: `${after.id} pauses at its next turn (now ${after.status}). Resume: codepanel run resume ${after.id}`;
		}
		case "run.recover": {
			const r = result as BudgetStopRecovered;
			const how = r.capUsd !== null ? `cap raised to $${r.capUsd}` : `moved to ${r.modelId}`;
			return `${how}; task ${r.taskId} is queued again.`;
		}
		case "run.switch": {
			const { after } = result as ModelSwitched;
			if (after.switchTo === null) return `${after.id} already runs on ${after.modelId}.`;
			return `${after.id} switches from ${after.modelId} to ${after.switchTo.modelId} at its next turn.`;
		}
		case "run.resume": {
			const { after } = result as RunResumed;
			return `${after.id} resumes at the runner's next check (now ${after.status}).`;
		}
		case "run.checkpoints": {
			const list = result as LocalCheckpointList;
			if (list.checkpoints.length === 0) return `No checkpoints found for ${list.runId}.`;
			return list.checkpoints
				.map((cp) => `turn ${cp.turn}  ${cp.sha.slice(0, 7)}  ${cp.ref}`)
				.join("\n");
		}
		case "run.rewind": {
			const r = result as LocalCheckpointRewind;
			return `Rewound ${r.runId} to turn ${r.turn} (${r.sha.slice(0, 7)}).`;
		}
		case "run.message": {
			const { message } = result as RunMessageSent;
			const how = message.mode === "steer" ? "Steering message" : "Queued message";
			return `${how} ${message.id} sent to ${message.runId} (${message.status}).`;
		}
	}
}
