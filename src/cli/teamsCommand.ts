/**
 * `codepanel teams` and `codepanel teams create|update|routing|remove`: the
 * account's teams (GET and POST /api/v1/autopilot/teams, agents:write), and
 * `codepanel keys order <provider>`, which of a provider's two keys the
 * agent app tries first (POST /keys/order). The same calls as the MCP team
 * tools. The server checks every value, so a bad one comes back with what
 * it accepts. No command here takes a key: keys are entered in the browser.
 */
import {
	CODING_ROLES,
	type CodingRole,
	KEY_ORDERS,
	ROUTE_MODES,
	type RouteMode,
	SUBTASK_REVIEW_MODES,
	type SubtaskReviewMode,
} from "@codepanel/client/agentLiterals";
import type { KeyOrderSet, TeamList, TeamRoutingSet } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

interface TeamFields {
	name?: string;
	orchestratorId?: string;
	memberIds?: string[];
	delegation?: unknown[];
	maxDepth?: number;
	maxRunning?: number;
	maxSubtasks?: number;
	runUsd?: number;
	repo?: string | null;
	isDefault?: boolean;
	reviewSubtasks?: SubtaskReviewMode;
}

export type TeamsCommand =
	| { kind: "teams" }
	| { kind: "teams.create"; fields: TeamFields }
	| { kind: "teams.update"; teamId: string; fields: TeamFields }
	| { kind: "teams.remove"; teamId: string }
	| { kind: "teams.routing"; teamId: string; mode?: RouteMode; pins?: Pin[] }
	| { kind: "keys.order"; provider: string; keyOrder?: string; fallbackEnabled?: boolean };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

type Pin = { role: CodingRole; agentId: string };

function pinOf(value: string): Pin {
	const parts = value.split("=");
	const [role, agentId] = parts;
	const valid = parts.length === 2 && role && agentId;
	if (!valid || !(CODING_ROLES as readonly string[]).includes(role)) {
		throw new UsageError(
			"--pin takes role=agentId pairs, comma-separated: --pin worker=<id>,tester=<id>",
		);
	}
	return { role: role as CodingRole, agentId };
}

/** `--mode record|configured`, `--pin role=agentId[,role=agentId]` to replace the pins, `--no-pins` to clear them. */
function routing(teamId: string, r: FlagReader): TeamsCommand {
	const mode = r.flag("mode");
	if (mode !== undefined && !(ROUTE_MODES as readonly string[]).includes(mode)) {
		throw new UsageError(`--mode must be one of: ${ROUTE_MODES.join(", ")}`);
	}
	const pin = r.flag("pin");
	if (pin !== undefined && pin.trim() === "") {
		throw new UsageError("--pin needs role=agentId; use --no-pins to clear the pins");
	}
	const pins = pin === undefined ? undefined : pin.split(",").map(pinOf);
	return {
		kind: "teams.routing",
		teamId,
		mode: mode as RouteMode | undefined,
		pins: r.bool("no-pins") ? [] : pins,
	};
}

function number(r: FlagReader, name: string): number | undefined {
	const value = r.flag(name);
	if (value === undefined) return undefined;
	const n = Number(value);
	if (!Number.isFinite(n)) throw new UsageError(`--${name} must be a number`);
	return n;
}

/** `--rules` is the delegation list as JSON, the shape list_teams --detail prints. */
function rules(r: FlagReader): unknown[] | undefined {
	const value = r.flag("rules");
	if (value === undefined) return undefined;
	try {
		const parsed: unknown = JSON.parse(value);
		if (Array.isArray(parsed)) return parsed;
	} catch {
		// Falls through to the usage error below.
	}
	throw new UsageError(
		'--rules must be a JSON array, e.g. [{"match":"path","glob":"docs/**","agentId":"..."}]',
	);
}

/** `--repo none` clears the repository; `--default` makes it the account's default. */
function fields(r: FlagReader): TeamFields {
	const members = r.flag("members");
	const repo = r.flag("repo");
	return {
		name: r.flag("name"),
		orchestratorId: r.flag("orchestrator"),
		memberIds: members === undefined ? undefined : members.split(",").filter(Boolean),
		delegation: rules(r),
		maxDepth: number(r, "max-depth"),
		maxRunning: number(r, "max-running"),
		maxSubtasks: number(r, "max-subtasks"),
		runUsd: number(r, "run-usd"),
		repo: repo === "none" ? null : repo,
		isDefault: r.bool("default") ? true : undefined,
		reviewSubtasks: reviewMode(r),
	};
}

/** `--review-subtasks off|blocking`: whether each subtask is reviewed before it merges. */
function reviewMode(r: FlagReader): SubtaskReviewMode | undefined {
	const value = r.flag("review-subtasks");
	if (value === undefined) return undefined;
	if (!(SUBTASK_REVIEW_MODES as readonly string[]).includes(value)) {
		throw new UsageError(`--review-subtasks must be one of: ${SUBTASK_REVIEW_MODES.join(", ")}`);
	}
	return value as SubtaskReviewMode;
}

/** `positionals` are what follows `teams`. */
export function parseTeams(positionals: string[], r: FlagReader): TeamsCommand {
	const [verb, teamId, ...rest] = positionals;
	if (verb === undefined) return { kind: "teams" };
	if (verb === "create") {
		noExtra(teamId === undefined ? [] : [teamId, ...rest]);
		return { kind: "teams.create", fields: fields(r) };
	}
	if (!teamId) throw new UsageError("expected a team id");
	noExtra(rest);
	switch (verb) {
		case "update":
			return { kind: "teams.update", teamId, fields: fields(r) };
		case "remove":
			return { kind: "teams.remove", teamId };
		case "routing":
			return routing(teamId, r);
		default:
			throw new UsageError("expected teams, or teams create, update, routing or remove");
	}
}

/** `positionals` are what follows `keys order`. */
export function parseKeyOrder(positionals: string[], r: FlagReader): TeamsCommand {
	const [provider, ...rest] = positionals;
	if (!provider) throw new UsageError("expected a provider id, as codepanel keys lists it");
	noExtra(rest);
	const keyOrder = r.flag("order");
	if (keyOrder !== undefined && !(KEY_ORDERS as readonly string[]).includes(keyOrder)) {
		throw new UsageError(`--order must be one of: ${KEY_ORDERS.join(", ")}`);
	}
	const fallback = r.flag("fallback");
	if (fallback !== undefined && fallback !== "on" && fallback !== "off") {
		throw new UsageError("--fallback must be on or off");
	}
	const fallbackEnabled = fallback === undefined ? undefined : fallback === "on";
	return { kind: "keys.order", provider, keyOrder, fallbackEnabled };
}

export function executeTeams(command: TeamsCommand, client: CodePanelClient): Promise<unknown> {
	switch (command.kind) {
		case "teams":
			return client.request<TeamList>("GET", "/autopilot/teams");
		case "teams.create":
			return client.request("POST", "/autopilot/teams", { ...command.fields });
		case "teams.update":
			return client.request("POST", "/autopilot/teams/update", {
				teamId: command.teamId,
				...command.fields,
			});
		case "teams.remove":
			return client.request("POST", "/autopilot/teams/remove", { teamId: command.teamId });
		case "teams.routing": {
			const { teamId, mode, pins } = command;
			const body = { teamId, mode, pins };
			return client.request<TeamRoutingSet>("POST", "/autopilot/teams/routing", body);
		}
		case "keys.order": {
			const { provider, keyOrder, fallbackEnabled } = command;
			return client.request<KeyOrderSet>("POST", "/keys/order", {
				provider,
				keyOrder,
				fallbackEnabled,
			});
		}
	}
}

type Team = TeamList["teams"][number];

function routingLine({ teamId, before, after }: TeamRoutingSet): string {
	const pins = (p: TeamRoutingSet["after"]) =>
		p.pins.length === 0 ? "no pins" : p.pins.map((x) => `${x.role}=${x.agentId}`).join(", ");
	return `${teamId}: routing ${after.mode}, ${pins(after)} (was ${before.mode}, ${pins(before)})`;
}

function line(t: Team): string {
	const repo = t.repo ? ` for ${t.repo}` : "";
	const flags = `${t.isDefault ? " (default)" : ""}${t.problems.length > 0 ? ` [${t.problems.length} problem(s)]` : ""}`;
	const caps = `depth ${t.maxDepth}, ${t.maxRunning} at once, ${t.maxSubtasks} subtasks, $${t.runUsd} a run`;
	const review = t.reviewSubtasks === "blocking" ? "; subtasks reviewed before merging" : "";
	return `${t.id} ${t.name}${flags}${repo}: ${t.orchestrator.name} + ${t.members.length} member(s); ${caps}${review}`;
}

export function formatTeams(command: TeamsCommand, result: unknown): string {
	if (command.kind === "teams") {
		const { teams } = result as TeamList;
		return teams.length === 0 ? "No teams yet." : teams.map(line).join("\n");
	}
	if (command.kind === "teams.remove") return `Removed ${command.teamId}.`;
	if (command.kind === "teams.routing") return routingLine(result as TeamRoutingSet);
	if (command.kind === "keys.order") {
		const { after } = result as KeyOrderSet;
		const second = after.fallbackConfigured
			? `second key ${after.fallbackEnabled ? "on" : "off"}`
			: "no second key saved (add one in Settings)";
		return `${after.provider}: ${after.keyOrder}, ${second}`;
	}
	const { team, after } = result as { team?: Team; after?: Team };
	const shown = team ?? after;
	return shown ? line(shown) : JSON.stringify(result);
}
