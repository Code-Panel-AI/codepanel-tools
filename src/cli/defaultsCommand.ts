/**
 * `codepanel defaults` and `codepanel defaults set --new-thread <v> ...`: the
 * account's default worker per role (GET and POST /api/v1/autopilot/defaults),
 * as the MCP get_agent_defaults and set_agent_defaults tools. Each value is
 * `auto`, `agent:<id>` or `team:<id>` (a team for --new-thread only).
 */
import { AGENT_DEFAULT_ROLES, type AgentDefaultRole } from "@codepanel/client/agentLiterals";
import type { AgentDefaults, AgentDefaultsChanged } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type DefaultsCommand =
	| { kind: "defaults" }
	| { kind: "defaults.set"; roles: Partial<Record<AgentDefaultRole, string>> };

interface FlagReader {
	flag(name: string): string | undefined;
}

/** `newThread` is `--new-thread`. */
const flagOf = (role: AgentDefaultRole) => role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const FLAGS = AGENT_DEFAULT_ROLES.map((role) => `--${flagOf(role)}`).join(", ");

function parseSet(r: FlagReader): DefaultsCommand {
	const roles: Partial<Record<AgentDefaultRole, string>> = {};
	for (const role of AGENT_DEFAULT_ROLES) {
		const value = r.flag(flagOf(role));
		if (value !== undefined) roles[role] = value;
	}
	if (Object.keys(roles).length === 0) {
		throw new UsageError(`defaults set needs at least one of ${FLAGS}`);
	}
	return { kind: "defaults.set", roles };
}

/** `positionals` are what follows `defaults`. */
export function parseDefaults(positionals: string[], r: FlagReader): DefaultsCommand {
	const [verb, ...rest] = positionals;
	noExtra(rest);
	if (verb === undefined) return { kind: "defaults" };
	if (verb === "set") return parseSet(r);
	throw new UsageError("expected defaults or defaults set");
}

export function executeDefaults(
	command: DefaultsCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "defaults") {
		return client.request<AgentDefaults>("GET", "/autopilot/defaults");
	}
	return client.request<AgentDefaultsChanged>("POST", "/autopilot/defaults", command.roles);
}

function describe(view: AgentDefaults): string {
	return AGENT_DEFAULT_ROLES.map((role) => {
		const d = view[role];
		const who = d.name ? `${d.name} (${d.value})` : d.value;
		const notes = [d.removed ? "what it named was removed" : "", d.inUse ? "" : "not read yet"];
		const tail = notes.filter(Boolean).join("; ");
		return `${flagOf(role).padEnd(13)} ${who}${tail ? `  [${tail}]` : ""}`;
	}).join("\n");
}

export function formatDefaults(command: DefaultsCommand, result: unknown): string {
	if (command.kind === "defaults") return describe(result as AgentDefaults);
	const { after } = result as AgentDefaultsChanged;
	return `Saved.\n${describe(after)}`;
}
