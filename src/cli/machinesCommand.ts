/**
 * `codepanel machines`, and the `--size`, `--gpu`, `--gpu-vram` and
 * `--provider` flags `task start`, `task delegate` and `env set` take
 * (GET /api/v1/machines, as the MCP list_machines tool;
 * src/content/docs/pages/machines.md).
 */
import type { MachinesList } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import {
	isMachineSize,
	MACHINE_PROVIDERS,
	MACHINE_SIZES,
	MAX_GPU_VRAM_GB,
	type MachineRequest,
} from "@codepanel/client/machines";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type MachinesCommand = { kind: "machines" };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

/** The machine the flags ask for; undefined when they name none. */
export function machineFlags(r: FlagReader): MachineRequest | undefined {
	const size = r.flag("size")?.trim().toLowerCase();
	if (size !== undefined && !isMachineSize(size))
		throw new UsageError(`--size must be one of: ${MACHINE_SIZES.join(", ")}`);
	const rawProvider = r.flag("provider")?.trim();
	const provider = MACHINE_PROVIDERS.find((p) => p === rawProvider);
	if (rawProvider !== undefined && !provider)
		throw new UsageError(`--provider must be one of: ${MACHINE_PROVIDERS.join(", ")}`);
	const rawVram = r.flag("gpu-vram");
	const vram = rawVram === undefined ? undefined : Number(rawVram);
	if (vram !== undefined && (!Number.isInteger(vram) || vram < 1 || vram > MAX_GPU_VRAM_GB)) {
		throw new UsageError(`--gpu-vram must be a whole number of GB from 1 to ${MAX_GPU_VRAM_GB}`);
	}
	const gpu = vram !== undefined ? { minVramGb: vram } : r.bool("gpu") ? {} : undefined;
	if (!size && !provider && !gpu) return undefined;
	return { ...(size ? { size } : {}), ...(gpu ? { gpu } : {}), ...(provider ? { provider } : {}) };
}

export function parseMachines(positionals: string[]): MachinesCommand {
	noExtra(positionals);
	return { kind: "machines" };
}

export function executeMachines(_command: MachinesCommand, client: CodePanelClient) {
	return client.request<MachinesList>("GET", "/machines");
}

function sizeLine(
	size: MachinesList["sizes"][number],
	maxMachine: MachinesList["maxMachine"],
): string {
	const runs = size.providers.filter((p) => p.available);
	const where = runs.length
		? runs.map((p) => `${p.provider} ${p.planHoursPerHour}x plan hours`).join(", ")
		: `not in the cloud here (${size.providers.map((p) => `${p.provider}: ${p.reason ?? "unavailable"}`).join("; ") || "no cloud provider"})`;
	const plan = size.includedInPlan
		? "in your plan"
		: size.smallestPlan
			? `needs ${size.smallestPlan}`
			: maxMachine
				? "above every plan"
				: "needs a paid plan";
	const devices = size.devices
		? `, ${size.devices} device${size.devices === 1 ? "" : "s"} fit`
		: "";
	return `${size.size.padEnd(5)} ${size.vcpu} vCPU, ${size.diskGb} GB disk: ${plan}; ${where}${devices}`;
}

export function formatMachines(result: unknown): string {
	const list = result as MachinesList;
	const plan =
		list.plan === null && list.maxMachine !== null
			? "no plan limit here"
			: `plan ${list.plan ?? "Free"}`;
	const head = `${plan}, largest cloud machine ${list.maxMachine ?? "none"}; default ${list.defaultSize}.`;
	const devices = list.devices.length
		? list.devices.map((d) => {
				const hw = d.hardware;
				const gpus = hw?.gpus.length
					? hw.gpus.map((g) => `${g.model} ${g.vramGb} GB`).join(", ")
					: "no GPU";
				return `  ${d.name ?? "unnamed"} (${d.online ? "online" : "offline"}): ${hw ? `${hw.memTotalGb} GB, ${hw.cpuCores} cores, ${gpus}` : "hardware not reported yet"}`;
			})
		: ["  No paired device. A GPU task needs one: connect a runner in the desktop app."];
	return [
		head,
		...list.sizes.map((s) => sizeLine(s, list.maxMachine)),
		"Devices:",
		...devices,
	].join("\n");
}
