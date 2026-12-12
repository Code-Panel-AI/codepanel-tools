/** Runs and prints `codepanel admin people` and `codepanel admin person` (adminPeopleArgs.ts). */
import {
	type AdminPeople,
	type AdminPerson,
	type AdminPersonRow,
	adminPeople,
	adminPerson,
	distinctPeopleSteps,
} from "@codepanel/client/adminPeopleClient";
import type { CodePanelClient } from "@codepanel/client/client";
import type { PeopleCommand } from "./adminPeopleArgs";

const DATE_CHARS = 10;
const day = (ms: number) => new Date(ms).toISOString().slice(0, DATE_CHARS);
const when = (ms: number | null) => (ms === null ? "never" : day(ms));

export function executePeople(command: PeopleCommand, client: CodePanelClient): Promise<unknown> {
	if (command.kind === "admin.people")
		return adminPeople(client, { since: command.since, cursor: command.cursor });
	return adminPerson(client, command.who);
}

function who(p: AdminPersonRow): string {
	return p.githubLogin ? `${p.githubLogin} <${p.email}>` : p.email;
}

function seen(p: AdminPersonRow): string {
	if (p.lastSeenAt === null || p.lastSeenFrom === null) return "never seen";
	const ip = p.lastSeenFrom.ip ? `, ${p.lastSeenFrom.ip}` : "";
	return `seen ${day(p.lastSeenAt)} (${p.lastSeenFrom.device}${ip})`;
}

function personLine(p: AdminPersonRow): string {
	const journey = distinctPeopleSteps(p.journey);
	const done = journey.filter((s) => s.at !== null).length;
	const stuck = p.stuckAt ? `  STUCK: ${p.stuckAt}` : "";
	return `${p.userId}  ${who(p)}  ${p.signInMethods.join("+")}  joined ${day(p.joinedAt)}  ${seen(p)}  ${done}/${journey.length} steps${stuck}`;
}

function formatPeople(list: AdminPeople): string {
	const f = list.funnel;
	const window = f.since === null ? "ever" : `since ${day(f.since)}`;
	const funnel = distinctPeopleSteps(f.steps).map((s) => `  ${s.label}: ${s.reached}`);
	const rows =
		list.people.length === 0 ? ["No one signed up in this window."] : list.people.map(personLine);
	const more = list.nextCursor ? [`More: codepanel admin people --cursor ${list.nextCursor}`] : [];
	return [`${f.signedUp} signed up ${window}.`, ...funnel, "", ...rows, ...more].join("\n");
}

function formatPerson(d: AdminPerson): string {
	const p = d.person;
	const a = d.activity;
	const journey = distinctPeopleSteps(p.journey).map(
		(s) => `  ${s.step}: ${when(s.at)}${s.detail ? ` (${s.detail})` : ""}`,
	);
	const signIns = d.signIns.map((s) => `  ${day(s.at)}  ${s.device}${s.ip ? `  ${s.ip}` : ""}`);
	const tools = d.tools.map((t) => `  ${t.client} ${t.version}  last ${day(t.lastSeenAt)}`);
	return [
		`${p.name} (${who(p)})  id ${p.userId}${p.deleting ? "  (deleting)" : ""}`,
		`Signed in with ${p.signInMethods.join(", ")}; joined ${day(p.joinedAt)}; ${seen(p)}`,
		`Plan ${p.plan}, credits $${p.creditsUsd.toFixed(2)}${p.stuckAt ? `; stuck: ${p.stuckAt}` : ""}`,
		"Journey:",
		...journey,
		`Last ${a.days} days: ${a.reviews} reviews (last ${when(a.lastReviewAt)}), ${a.agentRuns} agent runs (last ${when(a.lastAgentRunAt)}); ${a.feedback} feedback, ${a.tickets} tickets`,
		`Repos: ${d.repos.length}, keys: ${d.keys.map((k) => k.provider).join(", ") || "none"}, tokens: ${d.tokens.length}`,
		...(signIns.length ? ["Sign-ins:", ...signIns] : ["Sign-ins: none"]),
		...(tools.length ? ["Tools:", ...tools] : []),
		p.githubLogin
			? `Account controls: codepanel admin user ${p.githubLogin}. Add --json for everything.`
			: "No GitHub login: change its plan, credits or budget on /admin/people or with userId on /api/v1/admin/users/*. Add --json for everything.",
	].join("\n");
}

export function formatPeopleCommand(command: PeopleCommand, result: unknown): string {
	return command.kind === "admin.people"
		? formatPeople(result as AdminPeople)
		: formatPerson(result as AdminPerson);
}
