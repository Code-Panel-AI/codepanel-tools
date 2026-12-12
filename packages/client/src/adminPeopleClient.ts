/**
 * The admin People page for an operator's agent and the CLI (`codepanel
 * admin people`, `codepanel admin person`): who signed up, how, from where,
 * and how far each got. Needs an admin token, as AdminClient does; types
 * come from the API's contract.
 */

import type { ApiAnswer } from "./api/client";
import type { CodePanelClient } from "./client";

export type AdminPeople = ApiAnswer<"/api/v1/admin/people", "get">;
export type AdminPersonRow = AdminPeople["people"][number];
export type AdminPeopleFunnel = AdminPeople["funnel"];
export type AdminPerson = ApiAnswer<"/api/v1/admin/people/{userId}", "get">;

/** Keep the combined step for responses from older deployments only. */
export function distinctPeopleSteps<T extends { step: AdminPersonRow["journey"][number]["step"] }>(
	steps: T[],
): T[] {
	return steps.some((s) => s.step === "token_created")
		? steps.filter((s) => s.step !== "tool_connected")
		: steps;
}

/** The windows `?since=` takes: the last week, the last 30 days, or every account. */
export const ADMIN_PEOPLE_WINDOWS = ["7d", "30d", "all"] as const;
export type AdminPeopleWindow = (typeof ADMIN_PEOPLE_WINDOWS)[number];

export function adminPeople(
	client: CodePanelClient,
	args: { since?: AdminPeopleWindow; cursor?: string } = {},
): Promise<AdminPeople> {
	return client.request<AdminPeople>("GET", "/admin/people", args);
}

/** One account by its id or its GitHub login. */
export function adminPerson(client: CodePanelClient, idOrLogin: string): Promise<AdminPerson> {
	return client.request<AdminPerson>("GET", `/admin/people/${encodeURIComponent(idOrLogin)}`);
}
