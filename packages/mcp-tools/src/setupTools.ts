/**
 * The setup checklist (GET /api/v1/setup, POST /setup/attest): every piece
 * an agent run needs, test-called, with the fix for each red line, by a
 * stable check id a repository's doctor command can read. No key, token or
 * secret is taken or returned.
 */
import { z } from "zod";
import type { SetupStatus } from "../../client/src/apiTypes";
import { READ_RECOVERY, SETUP_ATTEST_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const fixIn = z.enum(["browser", "api", "cloudflare", "github", "openai"]).nullable();

const check = z.object({
	id: z
		.string()
		.describe(
			"Stable id: gateway, gateway.token, gateway.stored_keys, provider_key.<provider>, openai.zero_data_retention, github_app.<owner/repo>, runner_key.<owner/repo> (runner_key alone when none is saved)",
		),
	name: z.string(),
	status: z
		.enum(["pass", "fail", "warn", "manual", "attested", "unchecked", "skipped"])
		.describe("manual: only the owner can confirm it; attested: the owner confirmed it"),
	detail: z.string(),
	fix: z.string().nullable().describe("The exact next step; null when nothing is needed"),
	fixIn: fixIn.describe("browser fixes hold a secret, so leave them to the owner"),
	checkedAt: z.number().nullable(),
});

const setupStatus = {
	ready: z.boolean().describe("No line is fail or manual"),
	summary: z.string(),
	nextAction: z.object({ checkId: z.string(), fix: z.string(), fixIn }).nullable(),
	gateway: z.object({
		status: z.enum(["not_set", "off", "needs_token", "on"]),
		storedKeys: z.boolean(),
	}),
	providers: z
		.array(
			z.object({
				provider: z.string(),
				name: z.string(),
				mode: z.enum([
					"gateway_stored_key",
					"gateway_own_key",
					"direct_own_key",
					"refused",
					"none",
				]),
				ownKey: z.enum(["valid", "invalid", "none"]),
				note: z.string(),
				gatewayKey: z
					.object({ status: z.string(), detail: z.string(), checkedAt: z.number() })
					.nullable()
					.describe("With stored keys on: whether Cloudflare answered with its stored key"),
			}),
		)
		.describe("How each provider's agent-run calls go today"),
	checks: z.array(check),
	liveCheckedAt: z.number().nullable(),
};

export const SETUP_TOOLS = [
	tool({
		name: "get_setup_status",
		title: "Get setup status",
		description:
			"Use it to check that the account is set up for agent runs, before a run or from a repository's doctor command. Test-calls each piece (every provider key, the Cloudflare AI Gateway token, stored keys per provider, each connected repository's GitHub App and optional runner key; at most once per 30 seconds, live: false reads the saved lines without calling) and returns checks[] with a stable id, status (pass|fail|warn|manual|attested|unchecked|skipped), detail and the exact fix, plus providers[] with each provider's mode (gateway_stored_key, gateway_own_key, direct_own_key, refused, none), ready and nextAction. A fix with fixIn browser holds a secret: tell the owner, do not try it. Never returns a key or token.",
		input: {
			live: z
				.boolean()
				.optional()
				.describe("false answers the saved lines without calling any provider; default true"),
		},
		output: setupStatus,
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a) => c.request<SetupStatus>("GET", "/setup", a),
	}),
	tool({
		name: "confirm_setup_check",
		title: "Confirm a setup check",
		description:
			"Use it to withdraw the owner's confirmation of a manual check (today openai.zero_data_retention, which no OpenAI API reports) with confirmed: false, for example when the agreement ends. Only the owner confirms it, in Settings → Setup check (browser only), so confirmed: true is refused. Needs agents:write. Returns the checklist, as get_setup_status.",
		input: {
			check: z.literal("openai.zero_data_retention"),
			confirmed: z.literal(false),
		},
		output: setupStatus,
		writes: true,
		idempotent: true,
		recover: SETUP_ATTEST_RECOVERY,
		run: (c, a) => c.request<SetupStatus>("POST", "/setup/attest", a, { idempotent: true }),
	}),
];
