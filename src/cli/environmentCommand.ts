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
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type EnvironmentCommand =
	| { kind: "env.get"; repo: string }
	| {
			kind: "env.set";
			repo: string;
			setupCommand?: string | null;
			verifyCommands?: string[] | null;
			defaultHost?: TaskHost | null;
	  }
	| { kind: "env.secrets"; repo?: string }
	| { kind: "env.secretDelete"; name: string; repo?: string };

interface FlagReader {
	flag(name: string): string | undefined;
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

export function formatEnvironment(command: EnvironmentCommand, result: unknown): string {
	switch (command.kind) {
		case "env.get": {
			const { environment: env, secretNames } = result as EnvironmentGet;
			const lines = [
				`${env.repo} (default host: ${env.defaultHost})`,
				`  setup: ${env.setupCommand ?? "(none)"}`,
				`  verify: ${env.verifyCommands.length ? env.verifyCommands.join(" && ") : "(none)"}`,
				`  secrets: ${secretNames.length ? secretNames.join(", ") : "(none)"}`,
			];
			return lines.join("\n");
		}
		case "env.set": {
			const { environment: env } = result as EnvironmentSet;
			return `Saved environment for ${env.repo} (default host: ${env.defaultHost}).`;
		}
		case "env.secrets": {
			const { secrets } = result as SecretList;
			if (secrets.length === 0) return "No Zero-Trust secrets configured.";
			return secrets
				.map((s) => `${s.name} (${s.scope === "repo" ? (s.repo ?? "repo") : "account"})`)
				.join("\n");
		}
		case "env.secretDelete": {
			const { secret } = result as SecretDeleted;
			return `Deleted secret ${secret.name} (${secret.scope}).`;
		}
	}
}
