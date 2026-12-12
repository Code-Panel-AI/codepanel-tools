/**
 * `codepanel env get|set|secrets|secret-delete`: repository execution
 * environments and Zero-Trust secret metadata.
 */
import { TASK_HOSTS, type TaskHost } from "@codepanel/client/agentLiterals";
import type {
	EnvironmentGet,
	EnvironmentSet,
	SecretDeleted,
	SecretList,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import type { MachineRequest } from "@codepanel/client/machines";
import { machineFlags } from "./machinesCommand";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

type PreviewDatabaseChange = boolean | { seedCommand?: string } | null;

export type EnvironmentCommand =
	| { kind: "env.get"; repo: string }
	| {
			kind: "env.set";
			repo: string;
			setupCommand?: string | null;
			verifyCommands?: string[] | null;
			defaultHost?: TaskHost | null;
			machine?: MachineRequest | null;
			previewDatabase?: PreviewDatabaseChange;
	  }
	| { kind: "env.secrets"; repo?: string }
	| { kind: "env.secretDelete"; name: string; repo?: string };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

function hostFlag(r: FlagReader): TaskHost | null | undefined {
	const raw = r.flag("default-host")?.trim();
	if (raw === undefined) return undefined;
	if (raw === "") return null;
	if (!(TASK_HOSTS as readonly string[]).includes(raw)) {
		throw new UsageError(`--default-host must be one of: ${TASK_HOSTS.join(", ")}`);
	}
	return raw as TaskHost;
}

/** `--no-machine` clears the default; the machine flags set it. */
function machineDefault(r: FlagReader): { machine?: MachineRequest | null } {
	const machine = machineFlags(r);
	if (r.bool("no-machine")) {
		if (machine)
			throw new UsageError(
				"--no-machine clears the default; drop --size, --gpu, --gpu-vram and --provider with it",
			);
		return { machine: null };
	}
	return machine ? { machine } : {};
}

/** `--database` turns it on, `--no-database` off, `--seed` turns it on with a seed command. */
function databaseChange(r: FlagReader): { previewDatabase?: PreviewDatabaseChange } {
	const seed = r.flag("seed")?.trim();
	const on = r.bool("database");
	if (r.bool("no-database")) {
		if (on || seed !== undefined) {
			throw new UsageError("--no-database turns it off; drop --database and --seed with it");
		}
		return { previewDatabase: null };
	}
	if (seed) return { previewDatabase: { seedCommand: seed } };
	if (seed === "") throw new UsageError("--seed needs a command");
	return on ? { previewDatabase: true } : {};
}

export function parseEnvironment(positionals: string[], r: FlagReader): EnvironmentCommand {
	const [verb, ...rest] = positionals;
	if (verb === "get") {
		const [rawRepo, ...extra] = rest;
		noExtra(extra);
		return { kind: "env.get", repo: repoArg(rawRepo) };
	}
	if (verb === "set") {
		const [rawRepo, ...extra] = rest;
		noExtra(extra);
		const setupRaw = r.flag("setup");
		const verifyRaw = r.flag("verify");
		const verifyCommands =
			verifyRaw === undefined
				? undefined
				: verifyRaw.trim() === ""
					? null
					: verifyRaw
							.split(";;")
							.map((s) => s.trim())
							.filter(Boolean);
		return {
			kind: "env.set",
			repo: repoArg(rawRepo),
			...(setupRaw !== undefined ? { setupCommand: setupRaw.trim() || null } : {}),
			...(verifyCommands !== undefined ? { verifyCommands } : {}),
			...(hostFlag(r) !== undefined ? { defaultHost: hostFlag(r) } : {}),
			...machineDefault(r),
			...databaseChange(r),
		};
	}
	if (verb === "secrets") {
		noExtra(rest);
		const repo = r.flag("repo");
		return { kind: "env.secrets", ...(repo ? { repo: repoArg(repo) } : {}) };
	}
	if (verb === "secret-delete") {
		const [name, ...extra] = rest;
		noExtra(extra);
		if (!name) throw new UsageError("env secret-delete needs a secret name");
		const repo = r.flag("repo");
		return { kind: "env.secretDelete", name, ...(repo ? { repo: repoArg(repo) } : {}) };
	}
	throw new UsageError("expected env get|set|secrets|secret-delete");
}

export function executeEnvironment(
	command: EnvironmentCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (command.kind) {
		case "env.get":
			return client.request<EnvironmentGet>("GET", "/autopilot/environments", {
				repo: command.repo,
			});
		case "env.set":
			return client.request<EnvironmentSet>("POST", "/autopilot/environments", {
				repo: command.repo,
				...(command.setupCommand !== undefined ? { setupCommand: command.setupCommand } : {}),
				...(command.verifyCommands !== undefined ? { verifyCommands: command.verifyCommands } : {}),
				...(command.defaultHost !== undefined ? { defaultHost: command.defaultHost } : {}),
				...(command.machine !== undefined ? { machine: command.machine } : {}),
				...(command.previewDatabase !== undefined
					? { previewDatabase: command.previewDatabase }
					: {}),
			});
		case "env.secrets":
			return client.request<SecretList>(
				"GET",
				"/autopilot/secrets",
				command.repo ? { repo: command.repo } : undefined,
			);
		case "env.secretDelete":
			return client.request<SecretDeleted>("POST", "/autopilot/secrets/delete", {
				name: command.name,
				...(command.repo ? { repo: command.repo } : {}),
			});
	}
}

function machineText(machine: MachineRequest | null | undefined): string {
	if (!machine) return "4gb (default)";
	const gpu = machine.gpu
		? machine.gpu.minVramGb
			? `GPU ${machine.gpu.minVramGb}+ GB`
			: "GPU"
		: null;
	return [machine.size, gpu, machine.provider].filter(Boolean).join(", ") || "4gb (default)";
}

function databaseText(database: { seedCommand?: string } | null | undefined): string {
	if (!database) return "(none)";
	return database.seedCommand ? `Postgres 18, seed: ${database.seedCommand}` : "Postgres 18";
}

export function formatEnvironment(command: EnvironmentCommand, result: unknown): string {
	switch (command.kind) {
		case "env.get": {
			const { environment: env, secretNames } = result as EnvironmentGet;
			const lines = [
				`${env.repo} (default host: ${env.defaultHost}, machine: ${machineText(env.machine)})`,
				`  setup: ${env.setupCommand ?? "(none)"}`,
				`  verify: ${env.verifyCommands.length ? env.verifyCommands.join(" && ") : "(none)"}`,
				`  database: ${databaseText(env.previewDatabase)}`,
				`  secrets: ${secretNames.length ? secretNames.join(", ") : "(none)"}`,
			];
			return lines.join("\n");
		}
		case "env.set": {
			const { environment: env } = result as EnvironmentSet;
			return `Saved environment for ${env.repo} (default host: ${env.defaultHost}, machine: ${machineText(env.machine)}).`;
		}
		case "env.secrets": {
			const { secrets } = result as SecretList;
			if (secrets.length === 0) return "No Zero-Trust secrets configured.";
			return secrets
				.map((s) => {
					const scope = s.scope === "repo" ? (s.repo ?? "repo") : "account";
					const hosts = s.exposure === "egress" ? ` hosts: ${s.hosts.join(", ")}` : "";
					return `${s.name} (${scope}, ${s.exposure}${hosts})`;
				})
				.join("\n");
		}
		case "env.secretDelete": {
			const { secret } = result as SecretDeleted;
			return `Deleted secret ${secret.name} (${secret.scope}).`;
		}
	}
}
