/**
 * Outbound workload identity on /api/v1 (/workload-identity/*, and
 * /tasks/runs/workload-assertion): CodePanel signs a five-minute Workload
 * Authorization Grant assertion for each of its agent runs, and an account
 * can revoke one run's identity or every run's. Shared by the MCP tools and
 * the CLI; kept beside client.ts rather than in it, on the same request.
 */
import type {
	OutboundIdentityView,
	RevokeWorkloadIdentityReply,
	WorkloadAssertionIssued,
	WorkloadIssuerInfo,
} from "./apiTypes";
import type { CodePanelClient } from "./client";

/** Revoke one run's identity (runId), or every run of the account started until now (all); the API refuses both or neither. */
export type RevokeWorkloadIdentityArgs = { runId?: string; all?: true };

export const getWorkloadIssuer = (c: CodePanelClient) =>
	c.request<WorkloadIssuerInfo>("GET", "/workload-identity/issuer");

export const getOutboundIdentity = (c: CodePanelClient) =>
	c.request<OutboundIdentityView>("GET", "/workload-identity/outbound");

export const revokeWorkloadIdentity = (c: CodePanelClient, args: RevokeWorkloadIdentityArgs) =>
	c.request<RevokeWorkloadIdentityReply>("POST", "/workload-identity/outbound/revoke", {
		...args,
	});

export const issueRunAssertion = (c: CodePanelClient, args: { runId: string; audience: string }) =>
	c.request<WorkloadAssertionIssued>("POST", "/tasks/runs/workload-assertion", { ...args });
