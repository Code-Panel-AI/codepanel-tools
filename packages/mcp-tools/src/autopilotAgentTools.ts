/**
 * The agent app's coding agents: the named model, role, mode ceiling and
 * rules a run uses (GET /autopilot/agents and the agents:write POSTs next to
 * it). Every write answers with the agent as the list shows it with detail,
 * and an edit with the agent before and after, so one more call undoes it.
 */

import { z } from "zod";
import {
	CODING_ROLES,
	HARNESSES,
	REASONING_EFFORTS,
	RULES_PRESETS,
	RUN_MODES,
} from "../../client/src/agentLiterals";
import type {
	CodingAgentCreated,
	CodingAgentList,
	CodingAgentRemoved,
	CodingAgentUpdated,
} from "../../client/src/apiTypes";
import { AGENT_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { AGENT_LIST_OUTPUT, agentView, compactAgent } from "./autopilotViews";
import { tool } from "./define";
import { detailInput, pageInput, pageOf } from "./listPage";

const agentId = z.string().describe("Id of a coding agent, from list_coding_agents");
const name = z.string().describe("Unique per account, ignoring case");
const role = z.enum(CODING_ROLES);
const provider = z.string().describe("Provider id, from list_models");
const modelId = z.string().describe("Model id exactly as list_models reports it");
const modeCeiling = z
	.enum(RUN_MODES)
	.describe("The most autonomous mode a run of this agent may use; default auto");
const rulesPreset = z.enum(RULES_PRESETS).describe("Default standard");
const reasoningEffort = z.enum(REASONING_EFFORTS);
const instructions = z
	.string()
	.describe("Added to the role's built-in prompt on every subtask it takes");
const harness = z
	.enum(HARNESSES)
	.describe(
		"What runs the agent: codepanel (CodePanel's own loop, the default) or an external agent CLI the local runner drives headless with its model calls through CodePanel's proxy: claude_code (Anthropic models), codex (OpenAI), gemini_cli (Google), opencode (any of the three)",
	);
const budgetUsd = z
	.number()
	.positive()
	.describe(
		"Default USD for one subtask on this agent, at most 1000; the team's run cap still applies",
	);

const AGENT_OUTPUT = { agent: agentView };

export const AUTOPILOT_AGENT_TOOLS = [
	tool({
		name: "list_coding_agents",
		title: "List coding agents",
		description:
			"Use it to pick the codingAgentId for start_task, or before changing an agent. Lists the account's coding agents, orchestrators first, then workers, testers, fixers and researchers, each by name. Compact by default: id, name, role, provider, modelId, modeCeiling (ask|auto|autopilot|full_access), rulesPreset (strict|standard|open), budgetUsd (default USD for one subtask; null leaves it to the team), harness (codepanel, or the external agent CLI that runs it: claude_code|codex|gemini_cli|opencode) and source (own_key|credits, or null when no key or credit balance reaches its model now: start_task with it would fail). detail: true adds instructions, reasoningEffort, copiedFromId, timestamps and model (price, context size, effortLevels). Paged: limit (default 20, at most 50) and cursor (nextCursor from the page before); total counts every agent.",
		input: { detail: detailInput("instructions, the model's facts and timestamps"), ...pageInput },
		output: AGENT_LIST_OUTPUT,
		writes: false,
		recover: READ_RECOVERY,
		run: async (c, { detail, ...page }) => {
			const { agents } = await c.request<CodingAgentList>("GET", "/autopilot/agents");
			const { page: shown, total, nextCursor } = pageOf(agents, page);
			return { agents: detail ? shown : shown.map(compactAgent), total, nextCursor };
		},
	}),
	tool({
		name: "create_coding_agent",
		title: "Create coding agent",
		description:
			"Use it when no agent in list_coding_agents runs the model or role a task needs. Create a coding agent: pass name (unique per account, ignoring case), role, and the provider and modelId to run (both from list_models). Optional: modeCeiling (default auto), rulesPreset (default standard), reasoningEffort, instructions, budgetUsd (default USD for one subtask, up to 1000), harness (default codepanel; an external CLI must speak the provider's API, else the call is refused saying so). Needs the agents:write scope. Returns { agent }, with its id. Undo with remove_coding_agent.",
		input: {
			name,
			role,
			provider,
			modelId,
			modeCeiling: modeCeiling.optional(),
			rulesPreset: rulesPreset.optional(),
			reasoningEffort: reasoningEffort.nullable().optional(),
			instructions: instructions.nullable().optional(),
			budgetUsd: budgetUsd.nullable().optional(),
			harness: harness.optional(),
		},
		output: AGENT_OUTPUT,
		writes: true,
		recover: AGENT_RECOVERY,
		run: (c, a) => c.request<CodingAgentCreated>("POST", "/autopilot/agents", a),
	}),
	tool({
		name: "update_coding_agent",
		title: "Update coding agent",
		description:
			"Use it to change an existing agent's model, role, mode ceiling, rules, effort, instructions, budget or harness. Pass agentId and any of name (unique per account, ignoring case), role, provider and modelId (from list_models), modeCeiling, rulesPreset, reasoningEffort, instructions, budgetUsd and harness. Omitted fields stay as they are; null clears reasoningEffort, instructions or budgetUsd. The same call again changes nothing more. Needs the agents:write scope. Returns { before, after }: a second call with the values from before undoes the change.",
		input: {
			agentId,
			name: name.optional(),
			role: role.optional(),
			provider: provider.optional(),
			modelId: modelId.optional(),
			modeCeiling: modeCeiling.optional(),
			rulesPreset: rulesPreset.optional(),
			reasoningEffort: reasoningEffort.nullable().optional(),
			instructions: instructions.nullable().optional(),
			budgetUsd: budgetUsd.nullable().optional(),
			harness: harness.optional(),
		},
		output: { before: agentView, after: agentView },
		writes: true,
		idempotent: true,
		recover: AGENT_RECOVERY,
		run: (c, a) => c.request<CodingAgentUpdated>("POST", "/autopilot/agents/update", a),
	}),
	tool({
		name: "duplicate_coding_agent",
		title: "Duplicate coding agent",
		description:
			"Use it to try a different model or mode without losing the original: copies a coding agent with all its settings. name is optional and unique per account, ignoring case; without it the copy gets a name of its own. Needs the agents:write scope. Returns { agent }, the copy, with copiedFromId set to agentId. Undo with remove_coding_agent.",
		input: { agentId, name: name.optional() },
		output: AGENT_OUTPUT,
		writes: true,
		recover: AGENT_RECOVERY,
		run: (c, a) => c.request<CodingAgentCreated>("POST", "/autopilot/agents/duplicate", a),
	}),
	tool({
		name: "remove_coding_agent",
		title: "Remove coding agent",
		description:
			"Use it to retire a coding agent no task should run on again. Needs the agents:write scope. Returns { removed }: the agent as it was, so create_coding_agent with those values brings it back (under a new id).",
		input: { agentId },
		output: { removed: agentView },
		writes: true,
		recover: AGENT_RECOVERY,
		run: (c, a) => c.request<CodingAgentRemoved>("POST", "/autopilot/agents/remove", a),
	}),
];
