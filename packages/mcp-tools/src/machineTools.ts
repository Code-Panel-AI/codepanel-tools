/**
 * Machine sizes over MCP (`GET /machines`, src/content/docs/pages/machines.md):
 * what start_task, delegate_task and set_environment take as `machine`, and
 * list_machines, which says which sizes run now, on which provider, what
 * each costs in plan hours, and which paired devices fit.
 */
import { z } from "zod";
import type { MachinesList } from "../../client/src/apiTypes";
import { MACHINE_PROVIDERS, MACHINE_SIZES, MAX_GPU_VRAM_GB } from "../../client/src/machines";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

export const machineArg = z
	.object({
		size: z
			.enum(MACHINE_SIZES)
			.optional()
			.describe(
				"Memory: 4gb (default), 8gb, 12gb, 16gb, 32gb or 64gb; list_machines says which the plan includes",
			),
		gpu: z
			.object({
				minVramGb: z
					.number()
					.int()
					.positive()
					.max(MAX_GPU_VRAM_GB)
					.optional()
					.describe("At least this much video memory"),
			})
			.optional()
			.describe("Needs a GPU: only a paired device has one, so the task runs on host local"),
		provider: z
			.enum(MACHINE_PROVIDERS)
			.optional()
			.describe(
				"cloudflare or fly in the cloud, device for a paired runner; the cheapest that runs the size when absent",
			),
	})
	.describe(
		"The machine it runs on; absent takes the repository environment's default (4gb in the cloud)",
	);

const providerState = z.object({ available: z.boolean(), reason: z.string().optional() });

export const MACHINE_TOOLS = [
	tool({
		name: "list_machines",
		title: "List machine sizes",
		description:
			"Use it before asking for a bigger machine (start_task's machine, set_environment's machine): every size (4gb to 64gb) with its vCPUs and disk, each provider that runs it (cloudflare, fly) and whether it can now (reason says why not and what turns it on), its price in plan hours an hour, whether the plan includes it (maxMachine; smallestPlan otherwise), and the paired devices with their memory and GPUs. A size above the plan is refused with plan_required; a GPU task runs on a device that meets it.",
		input: {},
		output: {
			plan: z.string().nullable(),
			maxMachine: z.enum(MACHINE_SIZES).nullable(),
			defaultSize: z.enum(MACHINE_SIZES),
			providers: z.object({ cloudflare: providerState, fly: providerState }),
			sizes: z.array(z.object({ size: z.enum(MACHINE_SIZES) }).passthrough()),
			devices: z.array(
				z.object({ name: z.string().nullable(), online: z.boolean() }).passthrough(),
			),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<MachinesList>("GET", "/machines"),
	}),
];
