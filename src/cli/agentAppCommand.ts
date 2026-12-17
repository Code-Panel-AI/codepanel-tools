/**
 * The agent app's commands in one place (sessions, tasks, runs, the inbox, swarms,
 * coding agents, teams, the AI Gateway, the pause, the defaults, the rules), so run.ts hands them
 * over with one check instead of a case per command.
 */

import type { Inbox } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { type AgentsCommand, executeAgents, formatAgents } from "./agentsCommand";
import { type AutopilotCommand, executeAutopilot, formatAutopilot } from "./autopilotCommand";
import { briefingLines } from "./briefingLines";
import { type CloudSwarmCommand, executeCloudSwarm, formatCloudSwarm } from "./cloudSwarmCommand";
import type { Command } from "./command";
import { type DefaultsCommand, executeDefaults, formatDefaults } from "./defaultsCommand";
import { type DevicesCommand, executeDevices, formatDevices } from "./devicesCommand";
import {
	type EnvironmentCommand,
	executeEnvironment,
	formatEnvironment,
} from "./environmentCommand";
import { executeFleet, type FleetCommand, formatFleet } from "./fleetCommand";
import { executeGateway, formatGateway, type GatewayCommand } from "./gatewayCommand";
import { executeInbox, formatInbox, type InboxCommand } from "./inboxCommand";
import {
	executeLocalModels,
	formatLocalModels,
	type LocalModelsCommand,
} from "./localModelsCommand";
import { executeMachines, formatMachines, type MachinesCommand } from "./machinesCommand";
import { executeRules, formatRules, type RulesCommand } from "./rulesCommand";
import { executeRun, formatRun, type RunCommand } from "./runCommand";
import { executeRunners, formatRunners, type RunnersCommand } from "./runnersCommand";
import { executeSession, formatSession, type SessionCommand } from "./sessionCommand";
import { executeSetup, formatSetup, type SetupCheckCommand } from "./setupCommand";
import { executeTask, formatTask, type TaskCommand } from "./taskCommand";
import { executeTeams, formatTeams, type TeamsCommand } from "./teamsCommand";
import {
	executeWorkloadIdentity,
	formatWorkloadIdentity,
	isWorkloadIdentity,
	type WorkloadIdentityCommand,
} from "./workloadIdentityCommand";

export type AgentAppCommand =
	| SessionCommand
	| TaskCommand
	| CloudSwarmCommand
	| RunCommand
	| AgentsCommand
	| TeamsCommand
	| GatewayCommand
	| SetupCheckCommand
	| AutopilotCommand
	| DefaultsCommand
	| RulesCommand
	| EnvironmentCommand
	| LocalModelsCommand
	| RunnersCommand
	| MachinesCommand
	| DevicesCommand
	| WorkloadIdentityCommand
	| InboxCommand
	| FleetCommand;

const isAgents = (kind: string) => kind === "agents" || kind.startsWith("agents.");
const isTeams = (kind: string) =>
	kind === "teams" || kind.startsWith("teams.") || kind === "keys.order";
const isGateway = (kind: string) => kind === "gateway" || kind.startsWith("gateway.");
const isSetup = (kind: string) => kind === "setup" || kind.startsWith("setup.");
const isInbox = (kind: string) => kind === "inbox" || kind.startsWith("inbox.");
const isAutopilot = (kind: string) => kind === "autopilot" || kind.startsWith("autopilot.");
const isDefaults = (kind: string) => kind === "defaults" || kind.startsWith("defaults.");
const isRules = (kind: string) => kind === "rules" || kind.startsWith("rules.");
const isSession = (kind: string) =>
	kind === "reviews" || kind === "sessions" || kind.startsWith("session.");
const isEnv = (kind: string) => kind.startsWith("env.");
const isDevices = (kind: string) => kind === "devices" || kind.startsWith("devices.");

export function isAgentAppCommand(command: Command): command is AgentAppCommand {
	const { kind } = command;
	return (
		kind === "tasks" ||
		isSession(kind) ||
		isAgents(kind) ||
		isTeams(kind) ||
		isGateway(kind) ||
		isSetup(kind) ||
		isInbox(kind) ||
		kind === "swarms" ||
		isAutopilot(kind) ||
		isDefaults(kind) ||
		isRules(kind) ||
		isEnv(kind) ||
		kind === "local-models" ||
		kind === "runners" ||
		kind === "machines" ||
		isDevices(kind) ||
		isWorkloadIdentity(kind) ||
		kind.startsWith("task.") ||
		kind.startsWith("cloud-swarm.") ||
		kind.startsWith("run.")
	);
}

export function executeAgentApp(
	command: AgentAppCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (isSession(command.kind)) return executeSession(command as SessionCommand, client);
	if (command.kind.startsWith("task.")) return executeTask(command as TaskCommand, client);
	if (command.kind.startsWith("cloud-swarm.")) {
		return executeCloudSwarm(command as CloudSwarmCommand, client);
	}
	if (isTeams(command.kind)) return executeTeams(command as TeamsCommand, client);
	if (isAgents(command.kind)) return executeAgents(command as AgentsCommand, client);
	if (isGateway(command.kind)) return executeGateway(command as GatewayCommand, client);
	if (isSetup(command.kind)) return executeSetup(command as SetupCheckCommand, client);
	if (isInbox(command.kind)) return executeInbox(command as InboxCommand, client);
	if (command.kind === "swarms") return executeFleet(command, client);
	if (isAutopilot(command.kind)) return executeAutopilot(command as AutopilotCommand, client);
	if (isDefaults(command.kind)) return executeDefaults(command as DefaultsCommand, client);
	if (isRules(command.kind)) return executeRules(command as RulesCommand, client);
	if (isEnv(command.kind)) return executeEnvironment(command as EnvironmentCommand, client);
	if (command.kind === "local-models") return executeLocalModels(command, client);
	if (command.kind === "runners") return executeRunners(command, client);
	if (command.kind === "machines") return executeMachines(command, client);
	if (isDevices(command.kind)) return executeDevices(command as DevicesCommand, client);
	if (isWorkloadIdentity(command.kind)) {
		return executeWorkloadIdentity(command as WorkloadIdentityCommand, client);
	}
	return executeRun(command as RunCommand, client);
}

export function formatAgentApp(command: AgentAppCommand, result: unknown): string {
	if (isSession(command.kind)) return formatSession(command as SessionCommand, result);
	if (command.kind.startsWith("task.")) return formatTask(command as TaskCommand, result);
	if (command.kind.startsWith("cloud-swarm.")) {
		return formatCloudSwarm(command as CloudSwarmCommand, result);
	}
	if (isTeams(command.kind)) return formatTeams(command as TeamsCommand, result);
	if (isAgents(command.kind)) return formatAgents(command as AgentsCommand, result);
	if (isGateway(command.kind)) return formatGateway(command as GatewayCommand, result);
	if (isSetup(command.kind)) return formatSetup(result);
	if (isInbox(command.kind)) {
		const body = formatInbox(command as InboxCommand, result);
		return command.kind === "inbox" ? [body, ...briefingLines(result as Inbox)].join("\n") : body;
	}
	if (command.kind === "swarms") return formatFleet(command, result);
	if (isAutopilot(command.kind)) return formatAutopilot(command as AutopilotCommand, result);
	if (isDefaults(command.kind)) return formatDefaults(command as DefaultsCommand, result);
	if (isRules(command.kind)) return formatRules(command as RulesCommand, result);
	if (isEnv(command.kind)) return formatEnvironment(command as EnvironmentCommand, result);
	if (command.kind === "local-models") return formatLocalModels(result);
	if (command.kind === "runners") return formatRunners(result);
	if (command.kind === "machines") return formatMachines(result);
	if (isDevices(command.kind))
		return formatDevices(
			result,
			command.kind === "devices" &&
				Boolean(command.deviceKey || command.source || command.project || command.status),
		);
	if (isWorkloadIdentity(command.kind)) {
		return formatWorkloadIdentity(command as WorkloadIdentityCommand, result);
	}
	return formatRun(command as RunCommand, result);
}
