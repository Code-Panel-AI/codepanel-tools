import { z } from "zod";
import { CLOUD_MACHINE_PROVIDERS } from "../../client/src/machines";
import { workspaceSchema } from "../../client/src/workspace";
export const sandboxView = z
	.object({
		workspace: workspaceSchema
			.optional()
			.describe(
				"Pass this run ID as forkRunId to delegate_task before expiresAt to fork its checkout.",
			),
		instance: z.string().describe("Machine size"),
		provider: z.enum(CLOUD_MACHINE_PROVIDERS).optional(),
		awakeMs: z.number().describe("Time the sandbox was awake, billed for memory and disk"),
		busyMs: z.number().describe("Time a tool kept it busy, the ceiling on its billed CPU"),
		wakes: z.number().describe("Machine starts including the first wake"),
		usd: z.number().describe("Estimated provider cost in USD, before allowances"),
		destroyFailed: z
			.literal(true)
			.optional()
			.describe("The container could not be stopped at the run's end"),
		at: z.number(),
	})
	.describe(
		"A cloud run's sandbox and its cost, apart from the run's model spend; null for a run that had none",
	);
