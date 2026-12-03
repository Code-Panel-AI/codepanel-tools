/**
 * The bounds on a team's settings, shared by Convex (which refuses a value
 * outside them), /api/v1, the MCP tool descriptions and the teams page. A
 * team's caps are the figures `authorizeSpawn` enforces for a run's whole
 * tree (packages/agent/src/engine/team.ts); these bounds keep a stored team runnable.
 */

export interface CapBound {
	min: number;
	max: number;
	default: number;
}

/** Depth 1 is the orchestrator's own subagents; deeper lets a subagent hand work down. */
export const TEAM_CAP_BOUNDS = {
	maxDepth: { min: 1, max: 4, default: 2 },
	maxRunning: { min: 1, max: 10, default: 3 },
	maxSubtasks: { min: 1, max: 50, default: 12 },
	runUsd: { min: 0.01, max: 1000, default: 20 },
} as const satisfies Record<string, CapBound>;

export type TeamCapName = keyof typeof TEAM_CAP_BOUNDS;
export const TEAM_CAP_NAMES = Object.keys(TEAM_CAP_BOUNDS) as TeamCapName[];

/** Most teams one account keeps; the list and the name check read them all. */
export const MAX_TEAMS = 20;
/** Most agents one team hands work to, besides its orchestrator. */
export const MAX_TEAM_MEMBERS = 20;
/** Most delegation rules on one team; the first that matches decides. */
export const MAX_DELEGATION_RULES = 20;
/** Longest path glob a `path` rule takes. */
export const MAX_DELEGATION_GLOB_CHARS = 200;
