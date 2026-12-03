/**
 * Coding agents' records (GET /autopilot/records): how the pull requests
 * each agent worked went under review, compact by default and a page of
 * agents at a time. The output schema mirrors convex/lib/agentRecordPage.ts,
 * field for field (autopilotRecordSchema.backend.test.ts), and the conformance
 * test (autopilotRecordTools.backend.test.ts) has the MCP SDK
 * check a real response against it.
 */

import { z } from "zod";
import { CODING_ROLES, TASK_STATUSES } from "../../client/src/agentLiterals";
import type { AgentRecords } from "../../client/src/apiTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const RECORD_DAYS = [30, 90] as const;
const PAGE_DEFAULT = 10;
const PAGE_MAX = 50;

const figure = z
	.object({ value: z.number().nullable(), n: z.number(), low: z.boolean() })
	.describe(
		"value: a share 0 to 1 or a mean, null with no sample; n: the sample; low: under the minimum, do not rank on it",
	);

const figures = z.object({
	prs: z.number(),
	merged: z.number(),
	findings: z.number(),
	fixed: figure,
	dismissed: figure,
	disputed: figure,
	disputes: z.object({
		opened: z.number(),
		withdrawn: z.number(),
		upheld: z.number(),
		revised: z.number(),
		lapsed: z.number(),
		pending: z.number(),
	}),
	disputesWon: figure,
	rounds: figure,
	roundsToGreen: figure,
	greenAfterRound1: figure,
	reBlock: figure,
	spendPerPr: figure.describe("Mean review spend per pull request, USD"),
	spendPartial: z.boolean(),
	escapes: z.number(),
	escapesPerPr: figure,
});

const recentPr = z.object({
	repo: z.string(),
	number: z.number(),
	title: z.string(),
	reviewId: z.string().nullable(),
	at: z.number(),
	merged: z.boolean(),
	rounds: z.number(),
	firstGreen: z.number().nullable(),
	reBlocked: z.number(),
	answered: z.number(),
	fixed: z.number(),
	disputed: z.number(),
	spendUsd: z.number().nullable(),
	escapes: z.number(),
});

export const runFigures = z
	.object({
		tasks: z.number(),
		runs: z.number(),
		changes: z
			.number()
			.describe(
				"Merged changes: tasks whose pull request merged, or, for a task that opened none, whose run succeeded with a commit",
			),
		merged: z.number().describe("Changes through a merged pull request"),
		prsOpened: z.number(),
		firstTry: figure.describe(
			"Share of tasks whose first run succeeded with its checks passed and no question for the owner left unanswered",
		),
		usdPerChange: figure.describe("Every run's USD, failed ones included, per change"),
		msPerChange: figure.describe("Every run's wall time per change, ms"),
		ownerInterrupts: z.number(),
		interruptsPerRun: figure,
		usd: z.number(),
	})
	.describe("Our agent's runs in the window; null for an external agent");

const role = z.union([
	z.literal(CODING_ROLES[0]),
	z.literal(CODING_ROLES[1]),
	z.literal(CODING_ROLES[2]),
	z.literal(CODING_ROLES[3]),
	z.literal(CODING_ROLES[4]),
]);

const recentTask = z.object({
	taskId: z.string(),
	title: z.string(),
	repo: z.string(),
	status: z.union([
		z.literal(TASK_STATUSES[0]),
		z.literal(TASK_STATUSES[1]),
		z.literal(TASK_STATUSES[2]),
		z.literal(TASK_STATUSES[3]),
		z.literal(TASK_STATUSES[4]),
		z.literal(TASK_STATUSES[5]),
	]),
	runs: z.number(),
	usd: z.number(),
	change: z.boolean(),
	merged: z.boolean(),
	firstTry: z.boolean().nullable(),
	prNumber: z.number().nullable(),
	at: z.number(),
});

const agentRecord = z.object({
	agent: z
		.string()
		.describe(
			"Stable key: a public agent's slug (claude-code, codex, ...) or the --agent label; for our own agents, the codingAgentId",
		),
	known: z.boolean(),
	source: z
		.union([z.literal("external"), z.literal("own")])
		.describe("external: rated findings with --agent; own: a coding agent of yours, by its runs"),
	name: z.string().nullable().describe("Our agent's name; null for external or removed agents"),
	role: role.nullable(),
	runs: runFigures.nullable(),
	figures: figures.describe("Review outcome of the pull requests it worked"),
	trend: z
		.array(
			z.object({ start: z.number(), prs: z.number(), findings: z.number(), fixed: z.number() }),
		)
		.optional(),
	recent: z.array(recentPr).optional(),
	published: z
		.object({
			findings: z.number(),
			fixedShare: z.number(),
			dismissedShare: z.number(),
			disputedShare: z.number(),
			updated: z.string(),
		})
		.nullable()
		.optional(),
	repos: z
		.array(z.object({ repo: z.string(), runs: runFigures }))
		.optional()
		.describe("With detail, our agents: runs per repository"),
	recentTasks: z
		.array(recentTask)
		.optional()
		.describe("With detail, our agents: latest tasks (get_task by taskId)"),
});

/** What get_agent_records returns, as its outputSchema. */
export const AGENT_RECORDS_OUTPUT = {
	days: z.number(),
	since: z.number().describe("Window start, epoch ms"),
	truncated: z.boolean().describe("A read cap left out the oldest pull requests"),
	minFindings: z.number(),
	minPrs: z.number(),
	detail: z.boolean(),
	source: z.union([z.literal("all"), z.literal("external"), z.literal("own")]),
	account: figures.describe("Every reviewed pull request in the window, whoever worked it"),
	roles: z
		.array(z.object({ role, agents: z.number(), runs: runFigures }))
		.describe("Our agents' runs per role, most changes first; empty with source external"),
	teams: z
		.array(z.object({ teamId: z.string(), name: z.string().nullable(), runs: runFigures }))
		.describe(
			"Our runs per team (list_teams), for tasks a team worked; empty with source external",
		),
	baselines: z.object({
		rounds: z.number(),
		greenAfterRound1: z.number(),
		reBlock: z.number(),
		spendPerPr: z.number(),
		measuredOn: z.string(),
		source: z.string(),
	}),
	total: z.number().describe("Agents in the window, across every page"),
	agents: z.array(agentRecord),
	nextCursor: z.string().nullable().describe("Pass as cursor for the next page; null on the last"),
};

export const AUTOPILOT_RECORD_TOOLS = [
	tool({
		name: "get_agent_records",
		title: "Get agent records",
		description:
			"Use it to choose which agent or model to hand work to, or to check an agent's own record; get_review covers one pull request and get_quality the reviewers. Compares coding agents over the last 30 or 90 days, as on /autopilot/records: external agents (Claude Code, Codex, Cursor, your own --agent labels; source external) by how their pull requests went under review, then your own coding agents (source own, by codingAgentId) by their runs: tasks, changes, firstTry pass rate, usdPerChange, msPerChange and owner interrupts. Reads only. Compact by default; detail: true adds weekly trends, recent pull requests (with reviewId for get_review), repos, recentTasks and published cross-account figures. Paged: limit (default 10, at most 50) and cursor (nextCursor, same days; refused with invalid_input if the order changed, so start again). Every figure is { value, n, low }; a figure with low true has too few samples to use.",
		input: {
			days: z
				.union([z.literal(RECORD_DAYS[0]), z.literal(RECORD_DAYS[1])])
				.optional()
				.describe("Window in days: 30 (default) or 90"),
			detail: z
				.boolean()
				.optional()
				.describe("Add trend, recent pull requests and published figures"),
			limit: z
				.number()
				.int()
				.min(1)
				.max(PAGE_MAX)
				.optional()
				.describe(`Agents per page, default ${PAGE_DEFAULT}`),
			cursor: z.string().optional().describe("nextCursor from the previous page"),
			source: z
				.enum(["all", "external", "own"])
				.optional()
				.describe(
					"all (default); own: your coding agents by their runs; external: agents by --agent",
				),
		},
		output: AGENT_RECORDS_OUTPUT,
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request<AgentRecords>("GET", "/autopilot/records", a),
	}),
];
