/**
 * Programmable cheap-model cloud swarms (POST /cloud/swarms, GET /cloud/swarms,
 * GET /cloud/swarms/get). Fans out up to 100 items across cheap models in
 * parallel with an explicit USD cap and optional coordinator digest.
 */
import { z } from "zod";
import { CLOUD_SWARM_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const cloudSwarmSummary = z.object({
	id: z.string(),
	title: z.string(),
	status: z.enum(["queued", "running", "completed", "partial", "failed"]),
	workerProvider: z.string(),
	workerModel: z.string(),
	coordinatorProvider: z.string().nullable(),
	coordinatorModel: z.string().nullable(),
	totalItems: z.number(),
	completedItems: z.number(),
	failedItems: z.number(),
	usd: z.number(),
	maxUsd: z.number(),
	digest: z.string().nullable(),
	error: z.string().nullable(),
	createdAt: z.number(),
	endedAt: z.number().nullable(),
});

const cloudSwarmItem = z.object({
	itemId: z.string(),
	position: z.number(),
	status: z.enum(["queued", "completed", "failed", "skipped"]),
	output: z.string().nullable(),
	error: z.string().nullable(),
	tokensIn: z.number(),
	tokensOut: z.number(),
	usd: z.number(),
	durationMs: z.number().nullable(),
});

/** Matches MAX_SWARM_ITEMS in packages/agent/src/swarm/engine.ts. */
const MAX_CLOUD_SWARM_ITEMS = 50;

export const CLOUD_SWARM_TOOLS = [
	tool({
		name: "start_cloud_swarm",
		title: "Start a parallel cheap-model cloud swarm",
		description:
			"Use it to fan out a shared prompt over 1 to 50 independent items in parallel on a cheap worker model (with an optional coordinator digest pass) under a soft per-batch maxUsd budget cap. Runs on your own provider keys, not CodePanel credits; refused while agents are paused or once the day cap is spent, and maxUsd is cut to what is left of the day. Returns the queued swarm summary; get_cloud_swarm reads its progress. Needs tasks:write.",
		input: {
			title: z.string().describe("Short label for the swarm run"),
			prompt: z.string().describe("Shared system instruction applied to every item"),
			items: z
				.array(
					z.object({
						id: z.string().describe("Stable item id (e.g. ticket or PR id)"),
						input: z.string().describe("Item payload passed to the worker model"),
					}),
				)
				.min(1)
				.max(MAX_CLOUD_SWARM_ITEMS),
			workerProvider: z.string().optional().describe("Worker provider id, from list_models"),
			workerModel: z.string().optional().describe("Worker model id, from list_models"),
			coordinatorProvider: z
				.string()
				.optional()
				.describe("Optional coordinator provider id to synthesize a single digest"),
			coordinatorModel: z
				.string()
				.optional()
				.describe("Optional coordinator model id to synthesize a single digest"),
			concurrency: z
				.number()
				.int()
				.min(1)
				.max(10)
				.optional()
				.describe("Parallel batch size (1-10)"),
			maxUsd: z
				.number()
				.positive()
				.max(25)
				.optional()
				.describe("Soft per-batch spend cap in USD (checked between batches)"),
		},
		output: { swarm: cloudSwarmSummary },
		writes: true,
		recover: CLOUD_SWARM_RECOVERY,
		run: (c, a) => c.request("POST", "/cloud/swarms", a),
	}),
	tool({
		name: "list_cloud_swarms",
		title: "List cloud swarms",
		description:
			"Use it to list recent parallel cheap-model cloud swarms for this account, newest first, with their status, item counts, spend, and digest.",
		input: {
			limit: z.number().int().min(1).max(50).optional().describe("Maximum rows to return (1-50)"),
		},
		output: { swarms: z.array(cloudSwarmSummary) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request("GET", "/cloud/swarms", a),
	}),
	tool({
		name: "get_cloud_swarm",
		title: "Get cloud swarm details",
		description:
			"Use it to inspect one cloud swarm run by swarmId, including its coordinator digest and each item's status, output, error, token counts, and spend.",
		input: {
			swarmId: z.string().describe("Cloud swarm id, from start_cloud_swarm or list_cloud_swarms"),
		},
		output: {
			swarm: cloudSwarmSummary,
			items: z.array(cloudSwarmItem),
		},
		writes: false,
		recover: CLOUD_SWARM_RECOVERY,
		run: (c, a) => c.request("GET", "/cloud/swarms/get", a),
	}),
];
