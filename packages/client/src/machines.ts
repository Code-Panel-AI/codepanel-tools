/**
 * The machines a run can ask for (docs: src/content/docs/pages/machines.md):
 * one table of sizes, each with the providers that offer it. Every other
 * copy reads this one: pricing (packages/models sandboxPricing.ts), the
 * run's end (packages/protocol runEnd.ts), the API's contract and checks,
 * the control plane's providers and the plans' ceilings
 * (packages/billing plans.ts `maxMachine`).
 *
 * - `cloudflare`: Cloudflare Containers, up to 4 vCPU and 12 GiB.
 * - `fly`: Fly.io Machines on performance CPUs, 8 to 64 GB.
 * - `device`: one of the account's paired runners, any size and GPUs.
 */

export const MACHINE_PROVIDERS = ["cloudflare", "fly", "device"] as const;
export type MachineProvider = (typeof MACHINE_PROVIDERS)[number];
/** The providers a cloud run's Run DO drives; `device` runs on the owner's runner instead. */
export const CLOUD_MACHINE_PROVIDERS = ["cloudflare", "fly"] as const;
export type CloudMachineProvider = (typeof CLOUD_MACHINE_PROVIDERS)[number];

export const MACHINE_SIZES = ["4gb", "8gb", "12gb", "16gb", "32gb", "64gb"] as const;
export type MachineSize = (typeof MACHINE_SIZES)[number];

/** Instance names runs recorded before sizes (all Cloudflare's); read back from old runs only. */
export const LEGACY_SANDBOX_INSTANCES = ["standard-1", "standard-2", "standard-3"] as const;
export type LegacySandboxInstance = (typeof LEGACY_SANDBOX_INSTANCES)[number];
/** What a run's sandbox record may name: a size, or a legacy instance from before sizes. */
export const SANDBOX_INSTANCES = [...MACHINE_SIZES, ...LEGACY_SANDBOX_INSTANCES] as const;
export type SandboxInstance = (typeof SANDBOX_INSTANCES)[number];

export interface FlyGuest {
	cpu_kind: "performance";
	cpus: number;
	memory_mb: number;
}

export interface MachineSpec {
	size: MachineSize;
	vcpu: number;
	memoryGib: number;
	diskGb: number;
	/** The Cloudflare instance type, where Cloudflare offers this size. */
	cloudflare?: "standard-1" | "standard-3" | "standard-4";
	/** The Fly Machines guest, where Fly offers this size. */
	fly?: FlyGuest;
}

const fly = (cpus: number, memoryGib: number): FlyGuest => ({
	cpu_kind: "performance",
	cpus,
	memory_mb: memoryGib * 1024,
});

/**
 * Cloudflare's instance types (developers.cloudflare.com/containers/platform-details/limits/)
 * and Fly's performance guests (docs.fly.io/machines/guides-examples/machine-sizing:
 * 2 to 8 GB a CPU, in 2 GB steps), read 2026-12-10. Fly's disk is its root
 * filesystem, reset when the machine stops, as Cloudflare's is when it sleeps.
 */
export const MACHINE_SPECS: Record<MachineSize, MachineSpec> = {
	"4gb": { size: "4gb", vcpu: 0.5, memoryGib: 4, diskGb: 8, cloudflare: "standard-1" },
	"8gb": {
		size: "8gb",
		vcpu: 2,
		memoryGib: 8,
		diskGb: 16,
		cloudflare: "standard-3",
		fly: fly(2, 8),
	},
	"12gb": { size: "12gb", vcpu: 4, memoryGib: 12, diskGb: 20, cloudflare: "standard-4" },
	"16gb": { size: "16gb", vcpu: 4, memoryGib: 16, diskGb: 8, fly: fly(4, 16) },
	"32gb": { size: "32gb", vcpu: 8, memoryGib: 32, diskGb: 8, fly: fly(8, 32) },
	"64gb": { size: "64gb", vcpu: 16, memoryGib: 64, diskGb: 8, fly: fly(16, 64) },
};

export const DEFAULT_MACHINE_SIZE: MachineSize = "4gb";

/**
 * Cloudflare's own figures for the instance names a record from before sizes
 * holds, so such a record is priced as the machine it ran on.
 */
export const LEGACY_INSTANCE_SPECS: Record<
	LegacySandboxInstance,
	Pick<MachineSpec, "vcpu" | "memoryGib" | "diskGb">
> = {
	"standard-1": { vcpu: 0.5, memoryGib: 4, diskGb: 8 },
	"standard-2": { vcpu: 1, memoryGib: 6, diskGb: 12 },
	"standard-3": { vcpu: 2, memoryGib: 8, diskGb: 16 },
};

/** What legacy instances were, as sizes: the nearest size at or above, on Cloudflare. */
const LEGACY_SIZE: Record<LegacySandboxInstance, MachineSize> = {
	"standard-1": "4gb",
	"standard-2": "8gb",
	"standard-3": "8gb",
};

export function isMachineSize(value: unknown): value is MachineSize {
	return typeof value === "string" && (MACHINE_SIZES as readonly string[]).includes(value);
}

/** A size from a record that may predate sizes. */
export function sizeOfInstance(instance: SandboxInstance): MachineSize {
	return isMachineSize(instance) ? instance : LEGACY_SIZE[instance];
}

/** The cloud providers that offer `size` (machineChoice.ts orders them by cost). */
export function cloudProvidersFor(size: MachineSize): CloudMachineProvider[] {
	const spec = MACHINE_SPECS[size];
	return CLOUD_MACHINE_PROVIDERS.filter((p) => spec[p] !== undefined);
}

/** Smaller first, so "at most" compares by index. */
export function sizeRank(size: MachineSize): number {
	return MACHINE_SIZES.indexOf(size);
}

/** A GPU a run needs: any GPU, or at least this much video memory. Only paired devices have GPUs. */
export interface GpuRequest {
	minVramGb?: number;
}

/** What a task or an environment asks for; every field optional, so the environment's default fills the rest. */
export interface MachineRequest {
	size?: MachineSize;
	gpu?: GpuRequest;
	provider?: MachineProvider;
}

/** A device's GPU as its runner reports it. */
export interface DeviceGpu {
	model: string;
	vramGb: number;
}

/** What a paired runner's machine has, from its last check. */
export interface DeviceHardware {
	memTotalGb: number;
	cpuCores: number;
	gpus: DeviceGpu[];
}

export const MAX_GPU_VRAM_GB = 1024;
export const MAX_DEVICE_GPUS = 16;
