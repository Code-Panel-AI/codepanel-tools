/**
 * The admin action queue for an operator's agent and the CLI
 * (`codepanel admin actions`, `codepanel admin retry-disputes`): what needs
 * an operator, most urgent first, each item with the call, page or owner
 * step that fixes it. Needs an admin token, as AdminClient does; types come
 * from the API's contract.
 */

import type { ApiAnswer } from "./api/client";
import type { CodePanelClient } from "./client";

export type AdminActionQueue = ApiAnswer<"/api/v1/admin/actions", "get">;
export type AdminAction = AdminActionQueue["actions"][number];
export type AdminActionSeverity = AdminAction["severity"];
export type AdminDisputeRetry = ApiAnswer<"/api/v1/admin/disputes/retry", "post">;

export function adminActions(client: CodePanelClient): Promise<AdminActionQueue> {
	return client.request<AdminActionQueue>("GET", "/admin/actions");
}

/** Asks the orchestrator again for every dispute whose retries ran out; cannot be undone. */
export function retryDisputes(client: CodePanelClient, reason: string): Promise<AdminDisputeRetry> {
	return client.request<AdminDisputeRetry>("POST", "/admin/disputes/retry", { reason });
}
