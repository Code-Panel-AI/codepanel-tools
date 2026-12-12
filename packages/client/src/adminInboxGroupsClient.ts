/**
 * The Inbox grouped by problem, for an operator's agent and the CLI
 * (`codepanel admin inbox --grouped`, `codepanel admin answer-group`). Needs
 * an admin token, as AdminClient does; types come from the API's contract.
 */

import type { ApiAnswer, ApiBody } from "./api/client";
import type { CodePanelClient } from "./client";

export type AdminInboxGroups = ApiAnswer<"/api/v1/admin/inbox/groups", "get">;
export type AdminInboxGroup = AdminInboxGroups["groups"][number];
export type AdminInboxGroupFilter = AdminInboxGroups["status"];
export type AdminGroupAnswer = ApiAnswer<"/api/v1/admin/inbox/groups/answer", "post">;
export type AdminGroupAnswerArgs = ApiBody<"/api/v1/admin/inbox/groups/answer", "post">;
export type AdminGroupResolved = ApiAnswer<"/api/v1/admin/inbox/groups/resolve", "post">;

export const ADMIN_INBOX_GROUP_FILTERS: readonly AdminInboxGroupFilter[] = [
	"waiting",
	"answered",
	"resolved",
	"all",
];

export function inboxGroups(
	client: CodePanelClient,
	status?: AdminInboxGroupFilter,
): Promise<AdminInboxGroups> {
	return client.request<AdminInboxGroups>("GET", "/admin/inbox/groups", { status });
}

export function answerInboxGroup(
	client: CodePanelClient,
	args: AdminGroupAnswerArgs,
): Promise<AdminGroupAnswer> {
	return client.request<AdminGroupAnswer>("POST", "/admin/inbox/groups/answer", { ...args });
}

export function resolveInboxGroup(
	client: CodePanelClient,
	args: { key: string; reason: string },
): Promise<AdminGroupResolved> {
	return client.request<AdminGroupResolved>("POST", "/admin/inbox/groups/resolve", args);
}
