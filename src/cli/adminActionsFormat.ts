/**
 * `codepanel admin actions` and `codepanel admin retry-disputes`: the action
 * queue, most urgent first, each item with what to run or open next, and
 * asking given-up disputes again. --json prints the whole response.
 */
import {
	type AdminAction,
	type AdminActionQueue,
	type AdminDisputeRetry,
	adminActions,
	retryDisputes,
} from "@codepanel/client/adminActionsClient";
import type { CodePanelClient } from "@codepanel/client/client";

export type ActionsCommand =
	| { kind: "admin.actions" }
	| { kind: "admin.retryDisputes"; reason: string };

const ACTION_KINDS: ReadonlySet<string> = new Set(["admin.actions", "admin.retryDisputes"]);

export function isActionsCommand(command: { kind: string }): command is ActionsCommand {
	return ACTION_KINDS.has(command.kind);
}

export function executeActions(command: ActionsCommand, client: CodePanelClient): Promise<unknown> {
	return command.kind === "admin.actions"
		? adminActions(client)
		: retryDisputes(client, command.reason);
}

/** The CLI command for an API call an item names, where there is one; else the call itself. */
const CLI_CALLS: Record<string, string> = {
	"/api/v1/admin/disputes/retry": 'codepanel admin retry-disputes --reason "<why>"',
	"/api/v1/admin/models/refresh": 'codepanel admin refresh-models --reason "<why>"',
};

function callText(call: { method: string; path: string; needs?: string[] }): string {
	const needs = call.needs?.length ? ` (needs ${call.needs.join(", ")})` : "";
	return CLI_CALLS[call.path] ?? `${call.method} ${call.path}${needs}`;
}

function nextStep(a: AdminAction): string {
	switch (a.action.kind) {
		case "call":
			return `Run: ${callText(a.action)}`;
		case "link":
			return `Open: ${a.action.href} (${a.action.label})`;
		case "owner": {
			const then = a.action.then ? ` Then: ${callText(a.action.then)}` : "";
			return `Owner: ${a.action.steps}${then}`;
		}
	}
}

function formatItem(a: AdminAction): string {
	return [
		`[${a.severity}] ${a.title}  (${a.id})`,
		`  ${a.why}`,
		...(a.evidence ? [`  Evidence: ${a.evidence}`] : []),
		`  ${nextStep(a)}`,
	].join("\n");
}

export function formatActions(q: AdminActionQueue): string {
	if (q.actions.length === 0) return "Nothing needs you.";
	const c = q.counts;
	return [
		`Status: ${q.status} (${c.now} now, ${c.soon} soon, ${c.fyi} fyi)`,
		...q.actions.map(formatItem),
	].join("\n");
}

function formatRetry(r: AdminDisputeRetry): string {
	if (r.disputes === 0) return "No dispute had given up; nothing was asked again.";
	const more = r.truncated ? " More remain: run it again once these finish." : "";
	return `Asked the orchestrator again on ${r.disputes} disputes across ${r.pullRequests} pull requests.${more}\nAudit id: ${r.auditId} (cannot be undone)`;
}

export function formatActionsCommand(command: ActionsCommand, result: unknown): string {
	return command.kind === "admin.actions"
		? formatActions(result as AdminActionQueue)
		: formatRetry(result as AdminDisputeRetry);
}
