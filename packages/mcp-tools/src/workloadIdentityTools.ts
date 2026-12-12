/**
 * Outbound workload identity (GET /workload-identity/outbound and POST
 * /workload-identity/outbound/revoke): CodePanel signs a Workload
 * Authorization Grant assertion for each of its agent runs, so a service
 * that trusts CodePanel as an issuer lets one run in, and the account can
 * revoke one run's identity or every run's.
 */
import { z } from "zod";
import {
	getOutboundIdentity,
	revokeWorkloadIdentity,
} from "../../client/src/workloadIdentityClient";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const issuerView = z.object({
	issuer: z.string(),
	jwksUri: z.string(),
	metadataUrl: z.string(),
	typ: z.literal("oauth-wag+jwt"),
	algorithms: z.array(z.string()),
	lifetimeSeconds: z.number(),
	subjectFormat: z.string(),
	tenantClaim: z.string(),
	claims: z.array(z.string()),
});

const assertionView = z.object({
	jti: z.string(),
	runId: z.string().nullable(),
	taskId: z.string().nullable(),
	audience: z.string(),
	host: z.enum(["cloud", "runner", "check"]),
	purpose: z.enum(["agent", "connector", "check"]),
	connectionId: z.string().nullable(),
	issuedAt: z.number(),
	expiresAt: z.number(),
	revoked: z.boolean(),
});

const revocationView = z.object({
	id: z.string(),
	runId: z.string().nullable(),
	via: z.string(),
	revokedAt: z.number(),
});

const REVOKE_RECOVERY = {
	...READ_RECOVERY,
	not_found: "Get a run id from get_workload_identity's assertions or from get_task's runs.",
	invalid_input: "Pass runId or all: true, not both.",
};

export const WORKLOAD_IDENTITY_TOOLS = [
	tool({
		name: "get_workload_identity",
		title: "Get workload identity",
		description:
			"Use it to set up a service to trust CodePanel agent runs, or to see which runs were let in where. CodePanel signs a five-minute Workload Authorization Grant assertion (typ oauth-wag+jwt, draft-carleton-workload-authz-grant) for each run, with sub run/<runId>; the run trades it at the service's authorization server with grant_type jwt-bearer. A service must pin the issuer (iss https://codepanel.ai), verify against jwksUri, and pin the tenant claim to this account's id (tenant in the answer), so no other CodePanel account's runs get in. Returns { tenant, issuer, assertions, revocations }: tenant is the account id to pin, issuer is what to configure, assertions the most recent ones signed (runId, taskId, audience, host cloud|runner|check, purpose agent|connector|check, a check being a connection's own sign-in with null runId, issuedAt, expiresAt, revoked), revocations who revoked what. Needs read.",
		input: {},
		output: {
			tenant: z.string(),
			issuer: issuerView,
			assertions: z.array(assertionView),
			revocations: z.array(revocationView),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => getOutboundIdentity(c),
	}),
	tool({
		name: "revoke_workload_identity",
		title: "Revoke workload identity",
		description:
			"Use it to cut off a run (runId) or every run of the account started until now (all: true) from the services that trust CodePanel as a WAG issuer. Revocation stops new assertions for those runs and the MCP gateway's tokens for them at once; assertions already signed expire within five minutes, so a service that must cut a run off sooner revokes on its side too. Runs started after an all: true revocation get a fresh identity. There is no undo: start a new run. Needs tasks:write. Returns { revocation, nextAction }.",
		input: {
			runId: z.string().optional().describe("Revoke this run's identity"),
			all: z.literal(true).optional().describe("Revoke every run of the account started until now"),
		},
		output: { revocation: revocationView, nextAction: z.string() },
		writes: true,
		recover: REVOKE_RECOVERY,
		run: (c, a) => revokeWorkloadIdentity(c, a),
	}),
];
