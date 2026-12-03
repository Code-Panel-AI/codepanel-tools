/**
 * What a task on one repository routes to now (GET /autopilot/route), the
 * read behind the desktop app's model picker: the team Auto sends it to,
 * the member routing by record picks and why, each agent's record there,
 * and the models no agent runs yet. The output schema mirrors
 * convex/autopilot/picker.ts field for field.
 */
import { z } from "zod";
import {
	CODING_ROLES,
	HARNESSES,
	ROUTE_MODES,
	ROUTE_REASONS,
} from "../../client/src/agentLiterals";
import type { RoutePreview } from "../../client/src/apiTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { runFigures } from "./autopilotRecordTools";
import { tool } from "./define";

const estimate = z
	.object({ lowUsd: z.number(), highUsd: z.number() })
	.nullable()
	.describe(
		"A task's cost range here: the middle half of the repository's recent runs' tokens at this model's price; null with no runs or no price",
	);

const facts = z.object({
	pricing: z.enum(["flat", "varies", "plan", "unlisted"]),
	inputUsd: z.number().nullable().describe("USD per 1M input tokens"),
	outputUsd: z.number().nullable(),
	cacheReadUsd: z
		.number()
		.nullable()
		.describe("USD per 1M cached input tokens; null: no cache price"),
	contextTokens: z.number().nullable(),
	thinking: z.boolean().describe("Takes a reasoning effort"),
});

const source = z.enum(["own_key", "credits", "local"]);

const agent = z.object({
	id: z.string().describe("Pass as codingAgentId to start_task"),
	name: z.string(),
	role: z.enum(CODING_ROLES),
	harness: z.enum(HARNESSES),
	provider: z.string(),
	providerName: z.string(),
	modelId: z.string(),
	modelName: z.string(),
	source: source
		.nullable()
		.describe("What pays for its calls now; null: nothing reaches its model"),
	facts,
	record: z
		.union([runFigures, z.null(), z.literal("unread")])
		.describe(
			"Its runs on this repository over recordDays; null: none; unread: past the 16 agents read (the auto team's members are always read)",
		),
	estimate,
	unavailable: z
		.string()
		.nullable()
		.describe(
			"Why it cannot run now: its only way in is a CodePanel key that is invalid or expired; Auto routes past it. Null when it can run",
		),
});

const ROUTE_PREVIEW_OUTPUT = {
	repoId: z.string(),
	repo: z.string(),
	auto: z
		.union([
			z.object({
				kind: z.literal("team"),
				teamId: z.string(),
				teamName: z.string(),
				via: z.enum(["repo", "default"]),
				pick: z
					.object({ agentId: z.string(), reason: z.enum(ROUTE_REASONS), note: z.string() })
					.nullable(),
				next: z.object({ agentId: z.string(), note: z.string() }).nullable(),
			}),
			z.object({ kind: z.literal("agent"), agentId: z.string() }),
			z.object({ kind: z.literal("none") }),
		])
		.describe("Where start_task sends a task that names no agent or team, and why"),
	agents: z.array(agent),
	models: z
		.array(
			z.object({
				provider: z.string(),
				providerName: z.string(),
				modelId: z.string(),
				modelName: z.string(),
				source,
				facts,
				estimate,
			}),
		)
		.describe(
			"Models your keys, credits or machine reach that no agent runs; create_coding_agent puts one to work",
		),
	teams: z.array(
		z.object({
			id: z.string(),
			name: z.string(),
			agents: z.number(),
			routing: z.enum(ROUTE_MODES),
			orchestratorId: z.string(),
		}),
	),
	platformDown: z
		.array(
			z.object({
				provider: z.string(),
				providerName: z.string(),
				status: z.enum(["invalid", "expired"]),
				at: z.number(),
				note: z.string(),
			}),
		)
		.describe(
			"CodePanel's provider keys that are dead now; models reached only through them are left out of models, and agents on them are marked unavailable",
		),
	sampleRuns: z.number().describe("Recent runs here the estimates are sized from"),
	recordDays: z.number(),
};

export const ROUTE_PREVIEW_TOOLS = [
	tool({
		name: "get_route_preview",
		title: "Preview routing",
		description:
			"Use it before start_task to see who a task on a repository would run on, or to pick a cheaper agent or model; not for a run already going (get_run). For one repository (owner/name), returns auto: the team a task that names no agent or team goes to (the repository's, else the account's default), the member routing by record picks for its work now with reason and note (the cheapest member whose record here clears the bar, else the team's order), and next, the member one step up when that one fails a check. agents lists every coding agent with its model's facts (context, prices per 1M tokens, cache read price), what pays for it, its record on this repository (tasks, changes, firstTry, usdPerChange, msPerChange) and estimate, a task's cost range here. models lists models no agent runs yet. Reads only, makes no model call.",
		input: { repo: z.string().describe("The repository, owner/name") },
		output: ROUTE_PREVIEW_OUTPUT,
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request<RoutePreview>("GET", "/autopilot/route", a),
	}),
];
