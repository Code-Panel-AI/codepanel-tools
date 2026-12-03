/**
 * The outputSchemas of the team and key-order tools, as zod shapes, and the
 * compact team view. Each mirrors its Convex validator
 * (autopilot/teamView.ts, autopilot/keyOrder.ts); the SDK checks every
 * structuredContent against them, so a response that drifts fails a test.
 */
import { z } from "zod";
import {
	CODING_ROLES,
	KEY_ORDERS,
	ROUTE_MODES,
	SUBTASK_REVIEW_MODES,
	WORK_KINDS,
} from "../../client/src/agentLiterals";
import type { TeamList } from "../../client/src/apiTypes";
import { nextCursor, pick } from "./listPage";

const seatView = z.object({
	id: z.string(),
	name: z.string(),
	role: z.enum(CODING_ROLES),
	provider: z.string(),
	modelId: z.string(),
	budgetUsd: z.number().nullable(),
	source: z
		.enum(["own_key", "credits"])
		.nullable()
		.describe("What pays for its calls now; null when no key or credit balance reaches its model"),
});

export const delegationRule = z.discriminatedUnion("match", [
	z.object({
		match: z.literal("path"),
		glob: z.string().describe("Repo-relative glob, e.g. src/** or docs/*.md"),
		agentId: z.string(),
	}),
	z.object({ match: z.literal("work"), work: z.enum(WORK_KINDS), agentId: z.string() }),
	z.object({
		match: z.literal("context_over"),
		tokens: z
			.number()
			.int()
			.positive()
			.describe("Matches a subtask needing more context than this"),
		agentId: z.string(),
	}),
	z.object({
		match: z.literal("cost_under"),
		usd: z.number().positive().describe("Matches a subtask estimated below this many USD"),
		agentId: z.string(),
	}),
]);

/** How a team picks a subtask's member (packages/agent/src/team/route.ts), as set_team_routing sets it. */
export const routingView = z.object({
	mode: z
		.enum(ROUTE_MODES)
		.describe(
			"record: the cheapest member whose record clears the bar; configured: the team's own picks",
		),
	pins: z
		.array(z.object({ role: z.enum(CODING_ROLES), agentId: z.string() }))
		.describe("A member that always runs its role"),
});

/** A team as every write returns it, and as list_teams shows it with detail. */
export const teamView = z.looseObject({
	id: z.string(),
	name: z.string(),
	maxDepth: z.number(),
	maxRunning: z.number(),
	maxSubtasks: z.number(),
	runUsd: z.number(),
	repo: z.string().nullable(),
	isDefault: z.boolean(),
	routing: routingView.optional(),
	reviewSubtasks: z
		.enum(SUBTASK_REVIEW_MODES)
		.optional()
		.describe("blocking: each subtask is reviewed before it merges; off: not"),
	problems: z.array(z.string()).describe("Why a run would not start now; empty when it would"),
	orchestratorId: z.string().optional().describe("Compact view: orchestrator.id"),
	memberIds: z.array(z.string()).optional().describe("Compact view: members' ids"),
	orchestrator: seatView.optional(),
	members: z.array(seatView).optional(),
	delegation: z.array(delegationRule).optional(),
	createdAt: z.number().optional(),
	updatedAt: z.number().optional(),
});

export const TEAM_LIST_OUTPUT = {
	teams: z.array(teamView),
	total: z.number(),
	nextCursor,
};

type TeamFull = TeamList["teams"][number];
const TEAM_COMPACT = [
	"id",
	"name",
	"maxDepth",
	"maxRunning",
	"maxSubtasks",
	"runUsd",
	"repo",
	"isDefault",
	"routing",
	"reviewSubtasks",
	"problems",
] as const satisfies readonly (keyof TeamFull)[];

export function compactTeam(team: TeamFull) {
	return {
		...pick(team, TEAM_COMPACT),
		orchestratorId: team.orchestrator.id,
		memberIds: team.members.map((m) => m.id),
	};
}

export const keyFallbackView = z.object({
	provider: z.string(),
	fallbackConfigured: z
		.boolean()
		.describe("Whether a second key is saved (entered in the browser only)"),
	fallbackStatus: z.enum(["valid", "invalid"]).nullable(),
	fallbackError: z.string().nullable(),
	keyOrder: z.enum(KEY_ORDERS),
	fallbackEnabled: z.boolean(),
});
