/**
 * The outputSchemas of the coding agent and connection tools, as zod
 * shapes, and their compact views. Each mirrors its Convex validator
 * (autopilot/agentView.ts, autopilot/connections.ts); the SDK checks every
 * structuredContent against them (agentAppConformance.backend.test.ts), so
 * a response that drifts fails a test, not an agent.
 */
import { z } from "zod";
import { CODING_ROLES, HARNESSES, RULES_PRESETS, RUN_MODES } from "../../client/src/agentLiterals";
import type { CodingAgentList, ConnectionList } from "../../client/src/apiTypes";
import { nextCursor, pick } from "./listPage";

const nullableNumber = z.number().nullable();

export const agentModelView = z.looseObject({
	source: z
		.enum(["own_key", "credits"])
		.nullable()
		.describe("What pays for its calls now; null when no key or credit balance reaches it"),
	displayName: z.string().nullable(),
	pricing: z.enum(["flat", "varies", "plan", "unlisted"]),
	inputUsd: nullableNumber,
	outputUsd: nullableNumber,
	contextTokens: nullableNumber,
	tools: z.boolean(),
	effortLevels: z.array(z.string()),
});

/** A coding agent as every write returns it, and as list_coding_agents shows it with detail. */
export const agentView = z.looseObject({
	id: z.string(),
	name: z.string(),
	role: z.enum(CODING_ROLES),
	provider: z.string(),
	modelId: z.string(),
	modeCeiling: z.enum(RUN_MODES),
	rulesPreset: z.enum(RULES_PRESETS),
	budgetUsd: nullableNumber,
	harness: z
		.enum(HARNESSES)
		.optional()
		.describe("What runs it: codepanel (the loop) or an external agent CLI"),
	source: z
		.enum(["own_key", "credits"])
		.nullable()
		.optional()
		.describe("Compact view: model.source"),
	providerName: z.string().optional(),
	reasoningEffort: z.string().nullable().optional(),
	instructions: z.string().nullable().optional(),
	copiedFromId: z.string().nullable().optional(),
	createdAt: z.number().optional(),
	updatedAt: z.number().optional(),
	model: agentModelView.optional(),
});

type AgentFull = CodingAgentList["agents"][number];
const AGENT_COMPACT = [
	"id",
	"name",
	"role",
	"provider",
	"modelId",
	"modeCeiling",
	"rulesPreset",
	"budgetUsd",
	"harness",
] as const satisfies readonly (keyof AgentFull)[];

export function compactAgent(agent: AgentFull) {
	return { ...pick(agent, AGENT_COMPACT), source: agent.model.source };
}

const toolPin = z.object({
	name: z.string(),
	hash: z.string().optional().describe("The pinned definition's SHA-256; with detail"),
	readOnly: z.boolean(),
});

/** A connection as every write returns it, and as list_connections shows it with detail. */
export const connectionView = z.looseObject({
	id: z.string(),
	name: z.string(),
	transport: z.enum(["http", "stdio"]),
	url: z.string().nullable(),
	command: z.string().nullable(),
	args: z.array(z.string()).optional(),
	environment: z.enum(["dev", "staging", "production"]),
	agentIds: z
		.array(z.string())
		.nullable()
		.describe("Coding agents whose runs get it; null: every agent"),
	tools: z.array(toolPin).describe("The allow-list"),
	addedIn: z
		.enum(["dashboard", "token"])
		.optional()
		.describe(
			"Who last added it: dashboard (the owner, signed in) or token. A stdio connection is started only when dashboard",
		),
	createdAt: z.number().optional(),
	updatedAt: z.number().optional(),
});

type ConnectionFull = ConnectionList["connections"][number];
const CONNECTION_COMPACT = [
	"id",
	"name",
	"transport",
	"url",
	"command",
	"environment",
	"agentIds",
	"addedIn",
] as const satisfies readonly (keyof ConnectionFull)[];

export function compactConnection(connection: ConnectionFull) {
	return {
		...pick(connection, CONNECTION_COMPACT),
		tools: connection.tools.map(({ name, readOnly }) => ({ name, readOnly })),
	};
}

export const AGENT_LIST_OUTPUT = {
	agents: z.array(agentView),
	total: z.number().describe("Agents on the account, across every page"),
	nextCursor,
};
export const CONNECTION_LIST_OUTPUT = {
	connections: z.array(connectionView),
	total: z.number().describe("Connections on the account, across every page"),
	nextCursor,
};
