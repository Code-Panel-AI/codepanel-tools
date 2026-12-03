/**
 * The agent app's teams (GET /autopilot/teams and the agents:write POSTs
 * next to it) and the order a provider's two keys are tried in (POST
 * /keys/order). Every write answers with the team as the list shows it with
 * detail, and an edit with the before and after, so one more call undoes
 * it. No tool here takes or returns a key: a second key is entered in the
 * browser only.
 */
import { z } from "zod";
import {
	CODING_ROLES,
	KEY_ORDERS,
	ROUTE_MODES,
	SUBTASK_REVIEW_MODES,
} from "../../client/src/agentLiterals";
import type {
	KeyOrderSet,
	TeamCreated,
	TeamList,
	TeamRemoved,
	TeamRoutingSet,
	TeamUpdated,
} from "../../client/src/apiTypes";
import { TEAM_CAP_BOUNDS } from "../../client/src/teamLimits";
import { KEY_ORDER_RECOVERY, READ_RECOVERY, TEAM_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";
import { detailInput, pageInput, pageOf } from "./listPage";
import {
	compactTeam,
	delegationRule,
	keyFallbackView,
	routingView,
	TEAM_LIST_OUTPUT,
	teamView,
} from "./teamViews";

const {
	maxDepth: depth,
	maxRunning: running,
	maxSubtasks: subtasks,
	runUsd: usd,
} = TEAM_CAP_BOUNDS;
const bounds = (b: { min: number; max: number; default: number }) =>
	`${b.min} to ${b.max}, default ${b.default}`;

const teamId = z.string().describe("Id of a team, from list_teams");
const fields = {
	name: z.string().describe("Unique per account, ignoring case"),
	orchestratorId: z
		.string()
		.describe("A coding agent with role orchestrator, from list_coding_agents"),
	memberIds: z
		.array(z.string())
		.describe(
			"Coding agents it may hand subtasks to, from list_coding_agents; not the orchestrator",
		),
	delegation: z
		.array(delegationRule)
		.describe(
			"Rules that send a matching subtask to a member; the first match decides, else the orchestrator picks",
		),
	maxDepth: z
		.number()
		.int()
		.describe(`How deep subagents may hand work down: ${bounds(depth)}`),
	maxRunning: z
		.number()
		.int()
		.describe(`Subagents running at once: ${bounds(running)}`),
	maxSubtasks: z
		.number()
		.int()
		.describe(`Subtasks per run: ${bounds(subtasks)}`),
	runUsd: z.number().describe(`Hard cap on the whole tree's spend per run, USD: ${bounds(usd)}`),
	repo: z
		.string()
		.nullable()
		.describe("owner/name: the team a task on that repository gets; null for none"),
	isDefault: z.boolean().describe("The account's team for a task that names none"),
	reviewSubtasks: z
		.enum(SUBTASK_REVIEW_MODES)
		.describe(
			"blocking: review each subtask's diff before it merges (a model call per subtask, metered to the run), and a finding at the gate level sends it up a step with the findings in its next brief; off (the default): merge on passing checks",
		),
};

export const AUTOPILOT_TEAM_TOOLS = [
	tool({
		name: "list_teams",
		title: "List teams",
		description:
			"Use it to see which orchestrator, agents, rules and caps a task's run gets. The account's teams, the default first. Compact by default: id, name, orchestratorId, memberIds, maxDepth, maxRunning, maxSubtasks, runUsd, repo (the repository it serves, or null), isDefault, and problems (why a run would not start now, such as an agent whose model no key reaches; empty when it would). detail: true adds the orchestrator and members by name, role, model, budget and source, the delegation rules and timestamps. Paged: limit and cursor; total counts every team.",
		input: { detail: detailInput("the agents, rules and timestamps"), ...pageInput },
		output: TEAM_LIST_OUTPUT,
		writes: false,
		recover: READ_RECOVERY,
		run: async (c, { detail, ...page }) => {
			const { teams } = await c.request<TeamList>("GET", "/autopilot/teams");
			const { page: shown, total, nextCursor } = pageOf(teams, page);
			return { teams: detail ? shown : shown.map(compactTeam), total, nextCursor };
		},
	}),
	tool({
		name: "create_team",
		title: "Create team",
		description:
			"Use it to have a task split across several agents. Pass name and orchestratorId; optional memberIds, delegation, the caps (maxDepth, maxRunning, maxSubtasks, runUsd; defaults apply), repo, isDefault and reviewSubtasks (off by default). The account's first team becomes its default. The caps are enforced in code on every run, never by prompt. Needs the agents:write scope. Returns { team }, with its id and problems. Undo with remove_team.",
		input: {
			...fields,
			memberIds: fields.memberIds.optional(),
			delegation: fields.delegation.optional(),
			maxDepth: fields.maxDepth.optional(),
			maxRunning: fields.maxRunning.optional(),
			maxSubtasks: fields.maxSubtasks.optional(),
			runUsd: fields.runUsd.optional(),
			repo: fields.repo.optional(),
			isDefault: fields.isDefault.optional(),
			reviewSubtasks: fields.reviewSubtasks.optional(),
		},
		output: { team: teamView },
		writes: true,
		recover: TEAM_RECOVERY,
		run: (c, a) => c.request<TeamCreated>("POST", "/autopilot/teams", a),
	}),
	tool({
		name: "update_team",
		title: "Update team",
		description:
			"Use it to change a team's orchestrator, members, rules, caps, repository, default, or whether each subtask is reviewed before it merges (reviewSubtasks: off or blocking). Pass teamId and any field to change; memberIds and delegation replace the lists whole; repo null clears it. Omitted fields stay. An edit applies to the next run, not one already running. Needs the agents:write scope. Returns { before, after }: a second call with the values from before undoes it.",
		input: {
			teamId,
			name: fields.name.optional(),
			orchestratorId: fields.orchestratorId.optional(),
			memberIds: fields.memberIds.optional(),
			delegation: fields.delegation.optional(),
			maxDepth: fields.maxDepth.optional(),
			maxRunning: fields.maxRunning.optional(),
			maxSubtasks: fields.maxSubtasks.optional(),
			runUsd: fields.runUsd.optional(),
			repo: fields.repo.optional(),
			isDefault: fields.isDefault.optional(),
			reviewSubtasks: fields.reviewSubtasks.optional(),
		},
		output: { before: teamView, after: teamView },
		writes: true,
		idempotent: true,
		recover: TEAM_RECOVERY,
		run: (c, a) => c.request<TeamUpdated>("POST", "/autopilot/teams/update", a),
	}),
	tool({
		name: "remove_team",
		title: "Remove team",
		description:
			"Use it to retire a team. Its agents stay. Needs the agents:write scope. Returns { removed }: the team as it was, so create_team with those values brings it back (under a new id).",
		input: { teamId },
		output: { removed: teamView },
		writes: true,
		recover: TEAM_RECOVERY,
		run: (c, a) => c.request<TeamRemoved>("POST", "/autopilot/teams/remove", a),
	}),
	tool({
		name: "set_team_routing",
		title: "Set team routing",
		description:
			"Use it to override how a team picks the member for a subtask. By default (mode record) a subtask goes to the cheapest member of its role whose record on the repository clears the bar (enough first tries and changes, a first-try lower bound of at least 0.5), else to the team's configured member; mode configured turns the record off and keeps delegation rules, the planner's pick and the team's order. pins: one member per role (worker, tester, fixer, researcher) that always runs that role; [] clears them. Every run records the member and the reason (get_run's agents, the run's subtask events). Applies to the next run. Needs the agents:write scope. Returns { teamId, before, after }: a second call with before undoes it.",
		input: {
			teamId,
			mode: z.enum(ROUTE_MODES).optional().describe("record (default) or configured"),
			pins: z
				.array(z.object({ role: z.enum(CODING_ROLES), agentId: z.string() }))
				.optional()
				.describe("Replaces the pins whole; each agent a member of the team with that role"),
		},
		output: { teamId: z.string(), before: routingView, after: routingView },
		writes: true,
		idempotent: true,
		recover: TEAM_RECOVERY,
		run: (c, a) => c.request<TeamRoutingSet>("POST", "/autopilot/teams/routing", a),
	}),
	tool({
		name: "set_key_order",
		title: "Set provider key order",
		description:
			"Use it to choose which of a provider's two keys the agent app's model calls try first, or to stop using the second. Pass provider (from get_key_status) and keyOrder (primary_first or fallback_first) and/or fallbackEnabled. A call the provider refuses on one key (401, 402, 403 or 429) is retried once on the other. Keys themselves are entered in CodePanel Settings only and never pass through here. Needs the agents:write scope. Returns { before, after }.",
		input: {
			provider: z.string().describe("Provider id, from get_key_status"),
			keyOrder: z.enum(KEY_ORDERS).optional(),
			fallbackEnabled: z
				.boolean()
				.optional()
				.describe("False keeps the second key saved but unused"),
		},
		output: { before: keyFallbackView, after: keyFallbackView },
		writes: true,
		idempotent: true,
		recover: KEY_ORDER_RECOVERY,
		run: (c, a) => c.request<KeyOrderSet>("POST", "/keys/order", a),
	}),
];
