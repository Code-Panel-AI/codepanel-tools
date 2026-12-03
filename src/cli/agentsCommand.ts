/**
 * `codepanel agents` and `codepanel agents create|update|duplicate|remove`:
 * the account's coding agents (GET and POST /api/v1/autopilot/agents,
 * agents:write), the same calls as the MCP coding-agent tools. The server
 * checks every value, so a bad one comes back with what it accepts.
 */
import type { CodingAgentList } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

interface AgentFields {
	name?: string;
	role?: string;
	provider?: string;
	modelId?: string;
	modeCeiling?: string;
	rulesPreset?: string;
	reasoningEffort?: string;
	instructions?: string;
	budgetUsd?: number;
	harness?: string;
}

export type AgentsCommand =
	| { kind: "agents" }
	| { kind: "agents.create"; fields: AgentFields }
	| { kind: "agents.update"; agentId: string; fields: AgentFields }
	| { kind: "agents.duplicate"; agentId: string; name?: string }
	| { kind: "agents.remove"; agentId: string };

interface FlagReader {
	flag(name: string): string | undefined;
}

function fields(r: FlagReader): AgentFields {
	const budget = r.flag("budget");
	if (budget !== undefined && !(Number(budget) > 0)) {
		throw new UsageError("--budget must be a number of dollars above 0");
	}
	return {
		name: r.flag("name"),
		role: r.flag("role"),
		provider: r.flag("provider"),
		modelId: r.flag("model"),
		modeCeiling: r.flag("mode-ceiling"),
		rulesPreset: r.flag("rules-preset"),
		reasoningEffort: r.flag("effort"),
		instructions: r.flag("instructions"),
		budgetUsd: budget === undefined ? undefined : Number(budget),
		harness: r.flag("harness"),
	};
}

/** `positionals` are what follows `agents`. */
export function parseAgents(positionals: string[], r: FlagReader): AgentsCommand {
	const [verb, agentId, ...rest] = positionals;
	if (verb === undefined) return { kind: "agents" };
	if (verb === "create") {
		noExtra(agentId === undefined ? [] : [agentId, ...rest]);
		return { kind: "agents.create", fields: fields(r) };
	}
	if (!agentId) throw new UsageError("expected an agent id");
	noExtra(rest);
	switch (verb) {
		case "update":
			return { kind: "agents.update", agentId, fields: fields(r) };
		case "duplicate":
			return { kind: "agents.duplicate", agentId, name: r.flag("name") };
		case "remove":
			return { kind: "agents.remove", agentId };
		default:
			throw new UsageError("expected agents, or agents create, update, duplicate or remove");
	}
}

export function executeAgents(command: AgentsCommand, client: CodePanelClient): Promise<unknown> {
	switch (command.kind) {
		case "agents":
			return client.request<CodingAgentList>("GET", "/autopilot/agents");
		case "agents.create":
			return client.request("POST", "/autopilot/agents", { ...command.fields });
		case "agents.update":
			return client.request("POST", "/autopilot/agents/update", {
				agentId: command.agentId,
				...command.fields,
			});
		case "agents.duplicate":
			return client.request("POST", "/autopilot/agents/duplicate", {
				agentId: command.agentId,
				name: command.name,
			});
		case "agents.remove":
			return client.request("POST", "/autopilot/agents/remove", { agentId: command.agentId });
	}
}

type Agent = CodingAgentList["agents"][number];

const runsOn = (a: Agent): string => (a.harness === "codepanel" ? "" : ` on ${a.harness}`);

const line = (a: Agent): string =>
	`${a.id} ${a.name} (${a.role}) ${a.provider}/${a.modelId}${runsOn(a)}, up to ${a.modeCeiling}, ${a.rulesPreset} rules`;

export function formatAgents(command: AgentsCommand, result: unknown): string {
	if (command.kind === "agents") {
		const { agents } = result as CodingAgentList;
		return agents.length === 0 ? "No coding agents yet." : agents.map(line).join("\n");
	}
	if (command.kind === "agents.remove") return `Removed ${command.agentId}.`;
	const { agent, after } = result as { agent?: Agent; after?: Agent };
	const shown = agent ?? after;
	return shown ? line(shown) : JSON.stringify(result);
}
