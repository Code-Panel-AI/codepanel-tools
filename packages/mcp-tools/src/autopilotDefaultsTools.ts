/**
 * The account's default worker per role (GET and POST
 * /api/v1/autopilot/defaults): what the desktop composer starts a new
 * thread with, and what swarms will use for their workers, planner and
 * fallback. Each value is `auto`, `agent:<id>` or `team:<id>`.
 */
import { z } from "zod";
import { AGENT_DEFAULT_ROLES, type AgentDefaultRole } from "../../client/src/agentLiterals";
import type { AgentDefaults, AgentDefaultsChanged } from "../../client/src/apiTypes";
import { DEFAULTS_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const roleDefault = z.object({
	value: z.string().describe("auto, agent:<id> or team:<id>; send it back to keep it"),
	name: z.string().nullable().describe("The agent's or team's name; null for auto"),
	removed: z.boolean().describe("What it named was removed, so it reads as auto"),
	inUse: z.boolean().describe("Whether anything reads this role yet; false until swarms ship"),
});

const roleShape = <T extends z.ZodTypeAny>(of: (role: AgentDefaultRole) => T) =>
	Object.fromEntries(AGENT_DEFAULT_ROLES.map((role) => [role, of(role)])) as Record<
		AgentDefaultRole,
		T
	>;

const defaultsView = z.object(roleShape(() => roleDefault));

const ROLE_INPUT: Record<AgentDefaultRole, string> = {
	newThread: "What a new thread in the desktop app starts with: auto, agent:<id> or team:<id>",
	swarmWorker: "The agent a swarm fans out to: auto or agent:<id>",
	planner: "The agent that plans a swarm: auto or agent:<id>",
	fallback: "The agent a step moves to when its model fails twice: auto or agent:<id>",
};

export const AUTOPILOT_DEFAULTS_TOOLS = [
	tool({
		name: "get_agent_defaults",
		title: "Get agent defaults",
		description:
			"Use it before starting work for the owner, to see which agent or team they want by default. Returns newThread, swarmWorker, planner and fallback, each { value (auto, agent:<id> or team:<id>), name, removed, inUse }. Only newThread is read today (the desktop composer starts from it); inUse false means nothing reads that role yet.",
		input: {},
		output: { ...defaultsView.shape },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<AgentDefaults>("GET", "/autopilot/defaults"),
	}),
	tool({
		name: "set_agent_defaults",
		title: "Set agent defaults",
		description:
			"Use it when the owner names which agent or team should be the default for a role. Sets only the roles given; auto clears one. Ids come from list_coding_agents and list_teams; a team fits newThread only. Needs agents:write. Returns { before, after }, each as the agent_defaults setting reads; send before's values back to undo.",
		input: roleShape((role) => z.string().optional().describe(ROLE_INPUT[role])),
		output: { before: defaultsView, after: defaultsView },
		writes: true,
		idempotent: true,
		recover: DEFAULTS_RECOVERY,
		run: (c, a) => c.request<AgentDefaultsChanged>("POST", "/autopilot/defaults", a),
	}),
];
