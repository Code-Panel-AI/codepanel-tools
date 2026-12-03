/**
 * Repository execution environments and Zero-Trust secret metadata over MCP
 * (`GET/POST /autopilot/environments`, `GET /autopilot/secrets`,
 * `POST /autopilot/secrets/delete`). Plaintext secret values are never
 * exposed to or accepted from agents.
 */
import { z } from "zod";
import { TASK_HOSTS } from "../../client/src/agentLiterals";
import type {
	EnvironmentGet,
	EnvironmentSet,
	SecretDeleted,
	SecretList,
} from "../../client/src/apiTypes";
import { READ_RECOVERY, RULE_RECOVERY } from "./agentAppRecovery";
import { repo, tool } from "./define";

const startupService = z.object({
	name: z.string().describe("Short service identifier, e.g. dev or db"),
	command: z.string().describe("Single-line shell command to start the service"),
	readyUrl: z.string().optional().describe("Optional http(s) health-check URL"),
});

const environmentView = z.object({
	repo: z.string(),
	setupCommand: z.string().nullable(),
	verifyCommands: z.array(z.string()),
	startupServices: z.array(startupService),
	defaultHost: z.enum(TASK_HOSTS),
	updatedAt: z.number().nullable(),
});

const secretView = z.object({
	id: z.string(),
	name: z.string(),
	scope: z.enum(["account", "repo"]),
	repo: z.string().nullable(),
	updatedAt: z.number(),
});

export const ENVIRONMENT_TOOLS = [
	tool({
		name: "get_environment",
		title: "Get repository environment",
		description:
			"Use it to inspect a repository's configured setup command, verification commands, startup services, default execution host (local or cloud), and the names of available Zero-Trust secrets (values are never returned).",
		input: { repo },
		output: {
			environment: environmentView,
			secretNames: z.array(z.string()),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request<EnvironmentGet>("GET", "/autopilot/environments", { repo: a.repo }),
	}),
	tool({
		name: "set_environment",
		title: "Set repository environment",
		description:
			"Use it to configure a repository's setup command, verification commands, startup services, and default execution host (local or cloud) for local runners and cloud sandboxes. Needs the tasks:write scope. Returns { environment }.",
		input: {
			repo,
			setupCommand: z
				.string()
				.nullable()
				.optional()
				.describe(
					"Single-line setup command run after cloning, e.g. bun install --frozen-lockfile; null clears",
				),
			verifyCommands: z
				.array(z.string())
				.nullable()
				.optional()
				.describe(
					"Up to 10 verification commands run before pushing, e.g. ['bun run check']; null clears",
				),
			startupServices: z
				.array(startupService)
				.nullable()
				.optional()
				.describe("Up to 5 background services started in the sandbox; null clears"),
			defaultHost: z
				.enum(TASK_HOSTS)
				.nullable()
				.optional()
				.describe(
					"Default execution host for this repository: local or cloud; null resets to local",
				),
		},
		output: { environment: environmentView },
		writes: true,
		idempotent: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<EnvironmentSet>("POST", "/autopilot/environments", a),
	}),
	tool({
		name: "list_secrets",
		title: "List Zero-Trust secret names",
		description:
			"Use it to see which Zero-Trust environment secret names exist for the account or a repository. Secret values are encrypted at rest and never returned; add or update secret values in CodePanel Repository Settings.",
		input: { repo: repo.optional() },
		output: { secrets: z.array(secretView) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) =>
			c.request<SecretList>("GET", "/autopilot/secrets", a.repo ? { repo: a.repo } : undefined),
	}),
	tool({
		name: "delete_secret",
		title: "Delete Zero-Trust secret",
		description:
			"Use it to remove an unused Zero-Trust environment secret by name (account-wide, or scoped to repo). Needs the tasks:write scope. Returns { secret } metadata as it was.",
		input: {
			name: z.string().describe("Uppercase POSIX secret name, e.g. STRIPE_TEST_KEY"),
			repo: repo
				.optional()
				.describe("Repository owner/name for a repo-scoped secret; omit for account-wide"),
		},
		output: { secret: secretView },
		writes: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<SecretDeleted>("POST", "/autopilot/secrets/delete", a),
	}),
];
