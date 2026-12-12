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
import { machineArg } from "./machineTools";

const startupService = z.object({
	name: z.string().describe("Short service identifier, e.g. dev or db"),
	command: z.string().describe("Single-line shell command to start the service"),
	readyUrl: z.string().optional().describe("Optional http(s) health-check URL"),
});

const previewDatabase = z
	.object({
		seedCommand: z.string().optional().describe("Run once the database is up, before the task"),
	})
	.describe("A Postgres 18 database inside each run's machine; DATABASE_URL is set");

const environmentView = z.object({
	repo: z.string(),
	setupCommand: z.string().nullable(),
	verifyCommands: z.array(z.string()),
	startupServices: z.array(startupService),
	defaultHost: z.enum(TASK_HOSTS),
	machine: machineArg.nullable().optional(),
	previewDatabase: previewDatabase.nullable().optional(),
	updatedAt: z.number().nullable(),
});

const secretView = z.object({
	id: z.string(),
	name: z.string(),
	scope: z.enum(["account", "repo"]),
	repo: z.string().nullable(),
	exposure: z
		.enum(["env", "egress"])
		.describe(
			"egress: the value never enters the machine, only request headers to its hosts; env: the value is in the variable and redacted from everything the run writes",
		),
	hosts: z.array(z.string()).describe("Hosts an egress secret may be sent to; empty for env"),
	updatedAt: z.number(),
});

export const ENVIRONMENT_TOOLS = [
	tool({
		name: "get_environment",
		title: "Get repository environment",
		description:
			"Use it to inspect a repository's configured setup command, verification commands, startup services, preview database, default execution host (local or cloud), and the names of available Zero-Trust secrets (values are never returned).",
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
			"Use it to configure a repository's setup command, verification commands, startup services, preview database, and default execution host (local or cloud) and default machine size for local runners and cloud sandboxes. Needs the tasks:write scope. Returns { environment }.",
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
					"Default execution host for this repository: local or cloud; null resets to the deployment default (cloud where it has a cloud host)",
				),
			machine: machineArg
				.nullable()
				.optional()
				.describe(
					"Default machine for its tasks ({ size, gpu, provider }, see list_machines); refused with plan_required above the plan; null resets to 4gb",
				),
			previewDatabase: z
				.union([z.boolean(), previewDatabase])
				.nullable()
				.optional()
				.describe(
					"A Postgres 18 database in each cloud run's machine (and a local run's, when Postgres 18 is on PATH) with DATABASE_URL set: true, or { seedCommand } to seed it before the task; false or null for none",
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
			"Use it to see which Zero-Trust environment secrets exist for the account or a repository: name, scope, exposure (egress or env) and hosts. Values are encrypted at rest and never returned. Adding or changing a secret is browser-only (CodePanel Repository Settings, so a value never passes through an agent's context); an agent cannot set one. Recommend egress: the value never enters the machine and CodePanel adds it to request headers only for the listed hosts.",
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
