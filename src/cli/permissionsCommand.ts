/**
 * `codepanel autopilot permissions`, `autopilot permissions allow <owner/name> <command…>`
 * or `autopilot permissions allow --run <runId> --interrupt <interruptId>`, and
 * `autopilot permissions remove <ruleId>`: the standing permission rules (GET and
 * POST /api/v1/autopilot/permissions, POST /autopilot/permissions/remove), as the MCP
 * list_permission_rules, always_allow and remove_permission_rule tools.
 * Allowing needs a token with `rules:write`, which no token gets by default.
 */
import type {
	PermissionRuleCreated,
	PermissionRuleRemoved,
	PermissionRules,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { wakeLocalRunner } from "@codepanel/client/localRunner";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type PermissionsCommand =
	| { kind: "autopilot.permissions" }
	| {
			kind: "autopilot.permissions.allow";
			repo?: string;
			command?: string;
			runId?: string;
			interruptId?: string;
	  }
	| { kind: "autopilot.permissions.remove"; ruleId: string };

interface FlagReader {
	flag(name: string): string | undefined;
}

function parseAllow(rest: string[], r: FlagReader): PermissionsCommand {
	const runId = r.flag("run");
	const interruptId = r.flag("interrupt");
	if (runId !== undefined || interruptId !== undefined) {
		noExtra(rest);
		if (!runId || !interruptId) throw new UsageError("expected both --run and --interrupt");
		return { kind: "autopilot.permissions.allow", runId, interruptId };
	}
	const [repo, ...words] = rest;
	const command = words.join(" ").trim();
	if (command === "")
		throw new UsageError("expected <owner/name> <command> or --run and --interrupt");
	return { kind: "autopilot.permissions.allow", repo: repoArg(repo), command };
}

/** `positionals` are what follows `autopilot permissions`. */
export function parsePermissions(positionals: string[], r: FlagReader): PermissionsCommand {
	const [verb, ...rest] = positionals;
	if (verb === undefined) return { kind: "autopilot.permissions" };
	if (verb === "allow") return parseAllow(rest, r);
	if (verb === "remove") {
		const [ruleId, ...extra] = rest;
		noExtra(extra);
		if (!ruleId) throw new UsageError("expected a rule id");
		return { kind: "autopilot.permissions.remove", ruleId };
	}
	throw new UsageError("expected autopilot permissions, permissions allow or permissions remove");
}

export async function executePermissions(
	command: PermissionsCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "autopilot.permissions")
		return client.request<PermissionRules>("GET", "/autopilot/permissions");
	const { kind, ...input } = command;
	const result =
		kind === "autopilot.permissions.allow"
			? await client.request<PermissionRuleCreated>("POST", "/autopilot/permissions", input)
			: await client.request<PermissionRuleRemoved>("POST", "/autopilot/permissions/remove", input);
	// The rule is recorded; a wake that fails only leaves the runner to its next check.
	await wakeLocalRunner().catch(() => false);
	return result;
}

export function formatPermissions(command: PermissionsCommand, result: unknown): string {
	switch (command.kind) {
		case "autopilot.permissions": {
			const { rules } = result as PermissionRules;
			if (rules.length === 0) return "No standing rules: every command that asks still asks.";
			return rules.map((r) => `${r.id}  ${r.repo ?? "(removed repo)"}  ${r.pattern}`).join("\n");
		}
		case "autopilot.permissions.allow": {
			const { rule, created } = result as PermissionRuleCreated;
			const head = created ? "Always allowed" : "Already always allowed";
			return `${head} in ${rule.repo}: ${rule.pattern}. Remove: codepanel autopilot permissions remove ${rule.id}`;
		}
		case "autopilot.permissions.remove": {
			const { before } = result as PermissionRuleRemoved;
			return `Removed: ${before.pattern} asks again in ${before.repo}.`;
		}
	}
}
