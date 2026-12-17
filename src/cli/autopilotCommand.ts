/**
 * `codepanel autopilot`, `autopilot pause [--reason text]` and `autopilot
 * resume`: the account's "Stop everything" (GET and POST
 * /api/v1/autopilot/pause, POST /autopilot/resume), as the MCP
 * get_agents_pause, pause_agents and resume_agents tools. While paused no
 * task is queued, no run starts and the model proxy takes no call. And
 * `autopilot day-cap [<usd>|default]`, the account's day cap on agent spend
 * (GET and POST /autopilot/day-cap, MCP get_agent_day_cap/set_agent_day_cap).
 */
import { RUN_MODES, type RunMode } from "@codepanel/client/agentLiterals";
import type {
	AccountMode,
	AccountModeChange,
	AgentDayCap,
	AgentDayCapChange,
	AgentsPause,
	AgentsPaused,
	AgentsResumed,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import {
	executePermissions,
	formatPermissions,
	type PermissionsCommand,
	parsePermissions,
} from "./permissionsCommand";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type AutopilotCommand =
	| { kind: "autopilot" }
	| { kind: "autopilot.pause"; reason?: string }
	| { kind: "autopilot.resume" }
	| { kind: "autopilot.mode" }
	| { kind: "autopilot.mode.set"; mode: RunMode }
	| { kind: "autopilot.dayCap" }
	| { kind: "autopilot.dayCap.set"; usd: number | null }
	| { kind: "autopilot.ticketCap.set"; ticketUsd: number | null }
	| PermissionsCommand;

/** `day-cap`, `day-cap 50` or `day-cap default`. */
function parseDayCap(rest: string[]): AutopilotCommand {
	const [value, ...extra] = rest;
	noExtra(extra);
	if (value === undefined) return { kind: "autopilot.dayCap" };
	if (value === "default") return { kind: "autopilot.dayCap.set", usd: null };
	const usd = value.trim() === "" ? Number.NaN : Number(value);
	if (!Number.isFinite(usd) || usd <= 0) {
		throw new UsageError("day-cap takes a positive amount in dollars, or default");
	}
	return { kind: "autopilot.dayCap.set", usd };
}

/** `ticket-cap` (read, as day-cap), `ticket-cap 5` or `ticket-cap off`. */
function parseTicketCap(rest: string[]): AutopilotCommand {
	const [value, ...extra] = rest;
	noExtra(extra);
	if (value === undefined) return { kind: "autopilot.dayCap" };
	if (value === "off") return { kind: "autopilot.ticketCap.set", ticketUsd: null };
	const usd = value.trim() === "" ? Number.NaN : Number(value);
	if (!Number.isFinite(usd) || usd <= 0) {
		throw new UsageError("ticket-cap takes a positive amount in dollars, or off");
	}
	return { kind: "autopilot.ticketCap.set", ticketUsd: usd };
}

/** `mode` or `mode <ask|auto|autopilot|full_access>`. */
function parseMode(rest: string[]): AutopilotCommand {
	const [value, ...extra] = rest;
	noExtra(extra);
	if (value === undefined) return { kind: "autopilot.mode" };
	if ((RUN_MODES as readonly string[]).includes(value)) {
		return { kind: "autopilot.mode.set", mode: value as RunMode };
	}
	throw new UsageError(`mode must be one of: ${RUN_MODES.join(", ")}`);
}

interface FlagReader {
	flag(name: string): string | undefined;
}

/** `positionals` are what follows `autopilot`. */
export function parseAutopilot(positionals: string[], r: FlagReader): AutopilotCommand {
	const [verb, ...rest] = positionals;
	if (verb === "permissions") return parsePermissions(rest, r);
	if (verb === "mode") return parseMode(rest);
	if (verb === "day-cap") return parseDayCap(rest);
	if (verb === "ticket-cap") return parseTicketCap(rest);
	noExtra(rest);
	switch (verb) {
		case undefined:
			return { kind: "autopilot" };
		case "pause":
			return { kind: "autopilot.pause", reason: r.flag("reason") };
		case "resume":
			return { kind: "autopilot.resume" };
		default:
			throw new UsageError(
				"expected autopilot, autopilot pause, resume, mode, day-cap, ticket-cap or permissions",
			);
	}
}

const isPermissions = (command: AutopilotCommand): command is PermissionsCommand =>
	command.kind.startsWith("autopilot.permissions");

export function executeAutopilot(
	command: AutopilotCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (isPermissions(command)) return executePermissions(command, client);
	switch (command.kind) {
		case "autopilot":
			return client.request<AgentsPause>("GET", "/autopilot/pause");
		case "autopilot.pause":
			return client.request<AgentsPaused>("POST", "/autopilot/pause", { reason: command.reason });
		case "autopilot.resume":
			return client.request<AgentsResumed>("POST", "/autopilot/resume", {});
		case "autopilot.mode":
			return client.request<AccountMode>("GET", "/autopilot/mode");
		case "autopilot.mode.set":
			return client.request<AccountModeChange>("POST", "/autopilot/mode", { mode: command.mode });
		case "autopilot.dayCap":
			return client.request<AgentDayCap>("GET", "/autopilot/day-cap");
		case "autopilot.dayCap.set":
			return client.request<AgentDayCapChange>("POST", "/autopilot/day-cap", {
				usd: command.usd,
			});
		case "autopilot.ticketCap.set":
			return client.request<AgentDayCapChange>("POST", "/autopilot/day-cap", {
				ticketUsd: command.ticketUsd,
			});
	}
}

function dayCapLine(state: AgentDayCap): string {
	const source =
		state.source === "default" ? "default" : `custom, default $${state.defaultUsd.toFixed(2)}`;
	const ticket =
		state.ticketCapUsd === null
			? "no per-ticket cap"
			: `$${state.ticketCapUsd.toFixed(2)} per ticket`;
	return `Daily agent cap $${state.dayCapUsd.toFixed(2)} (${source}, maximum $${state.maxUsd.toFixed(2)}). Resets at 00:00 UTC. Across runs, ${ticket}.`;
}

const ticketCapText = (usd: number | null) => (usd === null ? "none" : `$${usd.toFixed(2)}`);

function describe(state: AgentsPause): string {
	if (!state.paused || state.pausedAt === null) return "Agents are running: nothing is paused.";
	const when = new Date(state.pausedAt).toISOString();
	const why = state.reason ? `: ${state.reason}` : "";
	return `Agents are paused since ${when} by ${state.via ?? "unknown"}${why}. codepanel autopilot resume lifts it.`;
}

function describePaused(result: AgentsPaused): string {
	const { runs, more } = result.stopped;
	const lines = [describe(result.after)];
	lines.push(runs.length === 0 ? "No run was in progress." : `Stopped ${runs.length} run(s):`);
	for (const run of runs) lines.push(`  ${run.runId}  ${run.title}`);
	if (more)
		lines.push("More runs are in progress: run codepanel autopilot pause again to stop them.");
	return lines.join("\n");
}

export function formatAutopilot(command: AutopilotCommand, result: unknown): string {
	if (isPermissions(command)) return formatPermissions(command, result);
	switch (command.kind) {
		case "autopilot":
			return describe(result as AgentsPause);
		case "autopilot.pause":
			return describePaused(result as AgentsPaused);
		case "autopilot.mode": {
			const state = result as AccountMode;
			const src = state.source === "default" ? " (the default)" : "";
			return `Account permission mode: ${state.mode}${src}.`;
		}
		case "autopilot.mode.set": {
			const { before, after, runs } = result as AccountModeChange;
			const line = `Account permission mode: ${before.mode} -> ${after.mode}.`;
			const said = {
				applied: "now runs in it",
				refused: "did not take it (not running, or it took a newer change)",
				unknown: "did not answer, so it may not have taken it; set the mode again to retry",
			} as const;
			const taken = runs.map((r) => `Run ${r.runId} (${r.mode}) ${said[r.status]}.`);
			return [line, ...taken].join("\n");
		}
		case "autopilot.dayCap":
			return dayCapLine(result as AgentDayCap);
		case "autopilot.dayCap.set": {
			const { before, after } = result as AgentDayCapChange;
			return `Day cap: $${before.dayCapUsd.toFixed(2)} -> $${after.dayCapUsd.toFixed(2)}. ${dayCapLine(after)}`;
		}
		case "autopilot.ticketCap.set": {
			const { before, after } = result as AgentDayCapChange;
			return `Per-ticket cap: ${ticketCapText(before.ticketCapUsd)} -> ${ticketCapText(after.ticketCapUsd)}. ${dayCapLine(after)}`;
		}
		case "autopilot.resume": {
			const { before } = result as AgentsResumed;
			return before.paused
				? "Agents resumed: queued tasks will be claimed again. Stopped runs stay stopped."
				: "Agents were not paused; nothing changed.";
		}
	}
}
