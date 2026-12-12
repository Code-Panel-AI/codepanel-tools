/**
 * `codepanel workload-identity`: the identity CodePanel gives its agent runs
 * at services that trust it as a Workload Authorization Grant issuer.
 * - `codepanel workload-identity [show]`: the issuer facts, recent assertions and revocations
 * - `codepanel workload-identity revoke <runId>` or `revoke --all`
 * - `codepanel workload-identity assertion <runId> --audience <url>`: sign one, print it
 */
import type {
	OutboundIdentityView,
	RevokeWorkloadIdentityReply,
	WorkloadAssertionIssued,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import {
	getOutboundIdentity,
	issueRunAssertion,
	revokeWorkloadIdentity,
} from "@codepanel/client/workloadIdentityClient";
import { noExtra, type Reader } from "./tokens";
import { UsageError } from "./usageError";

export type WorkloadIdentityCommand =
	| { kind: "workload-identity" }
	| { kind: "workload-identity.revoke"; runId?: string; all: boolean }
	| { kind: "workload-identity.assertion"; runId: string; audience: string };

export const isWorkloadIdentity = (kind: string) =>
	kind === "workload-identity" || kind.startsWith("workload-identity.");

export function parseWorkloadIdentity(positionals: string[], r: Reader): WorkloadIdentityCommand {
	const [sub, ...rest] = positionals;
	if (sub === undefined || sub === "show") {
		noExtra(rest);
		return { kind: "workload-identity" };
	}
	if (sub === "revoke") {
		const [runId, ...extra] = rest;
		noExtra(extra);
		const all = r.bool("all");
		if ((runId === undefined) === !all) throw new UsageError("expected <runId> or --all, not both");
		return { kind: "workload-identity.revoke", runId, all };
	}
	if (sub === "assertion") {
		const [runId, ...extra] = rest;
		noExtra(extra);
		if (!runId) throw new UsageError("expected <runId>");
		return { kind: "workload-identity.assertion", runId, audience: r.required("audience") };
	}
	throw new UsageError(`unknown workload-identity subcommand ${sub} (show, revoke, assertion)`);
}

export function executeWorkloadIdentity(
	cmd: WorkloadIdentityCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (cmd.kind) {
		case "workload-identity":
			return getOutboundIdentity(client);
		case "workload-identity.revoke":
			return revokeWorkloadIdentity(client, cmd.all ? { all: true } : { runId: cmd.runId });
		case "workload-identity.assertion":
			return issueRunAssertion(client, { runId: cmd.runId, audience: cmd.audience });
	}
}

const iso = (ms: number) => new Date(ms).toISOString();

function formatShow(view: OutboundIdentityView): string {
	const { issuer } = view;
	const lines = [
		`Issuer:  ${issuer.issuer}`,
		`JWKS:    ${issuer.jwksUri}`,
		`Typ:     ${issuer.typ} (${issuer.algorithms.join(", ")}), ${issuer.lifetimeSeconds}s lifetime`,
		`Subject: ${issuer.subjectFormat}`,
		`Tenant:  pin ${issuer.tenantClaim} = ${view.tenant} to trust only this account's runs`,
		"",
	];
	if (view.assertions.length === 0) lines.push("No assertions signed yet.");
	else lines.push("Recent assertions:");
	for (const a of view.assertions) {
		const revoked = a.revoked ? "  REVOKED" : "";
		lines.push(
			`  ${iso(a.issuedAt)}  run ${a.runId}  ${a.host}/${a.purpose}  → ${a.audience}${revoked}`,
		);
	}
	if (view.revocations.length > 0) {
		lines.push("", "Revocations:");
		for (const r of view.revocations) {
			lines.push(`  ${iso(r.revokedAt)}  ${r.runId ? `run ${r.runId}` : "every run"}  by ${r.via}`);
		}
	}
	return lines.join("\n");
}

export function formatWorkloadIdentity(cmd: WorkloadIdentityCommand, result: unknown): string {
	switch (cmd.kind) {
		case "workload-identity":
			return formatShow(result as OutboundIdentityView);
		case "workload-identity.revoke": {
			const r = result as RevokeWorkloadIdentityReply;
			const what = r.revocation.runId ? `run ${r.revocation.runId}` : "every run started until now";
			return `Revoked ${what}.\nnext: ${r.nextAction}`;
		}
		case "workload-identity.assertion":
			// Only the assertion, so it can be piped; --json prints the rest.
			return (result as WorkloadAssertionIssued).assertion;
	}
}
