/**
 * `codepanel rules` and `codepanel rules create|update|enable|disable|delete`:
 * autopilot rules (GET and POST /api/v1/autopilot/rules), as the MCP
 * list_rules, create_rule, update_rule and delete_rule tools. Writes need
 * tasks:write. The server checks every value and answers with what it takes.
 */
import {
	RULE_TRIGGERS,
	type RuleTrigger,
	TASK_HOSTS,
	type TaskHost,
} from "@codepanel/client/agentLiterals";
import type {
	RuleChanged,
	RuleDeleted,
	RuleList,
	RuleOne,
	RuleRotated,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

interface RuleSettings {
	repos?: string[] | null;
	name?: string;
	label?: string;
	idleMinutes?: number;
	schedule?: string;
	prompt?: string;
	worker?: string;
	host?: TaskHost;
	taskUsd?: number;
	dayUsd?: number;
	maxConcurrent?: number;
	enabled?: boolean;
}

export type RulesCommand =
	| { kind: "rules" }
	| { kind: "rules.create"; trigger: RuleTrigger; settings: RuleSettings }
	| { kind: "rules.update"; ruleId: string; settings: RuleSettings }
	| { kind: "rules.rotateSecret"; ruleId: string }
	| { kind: "rules.delete"; ruleId: string };

interface FlagReader {
	flag(name: string): string | undefined;
}

type Rule = RuleList["rules"][number];

function numberFlag(r: FlagReader, name: string): number | undefined {
	const raw = r.flag(name);
	if (raw === undefined) return undefined;
	const value = Number(raw);
	if (raw.trim() === "" || !Number.isFinite(value))
		throw new UsageError(`--${name} must be a number`);
	return value;
}

/** `--repo a/b,c/d`, or `--repo all` for every repository. */
function reposFlag(r: FlagReader): string[] | null | undefined {
	const raw = r.flag("repo");
	if (raw === undefined) return undefined;
	if (raw.trim() === "all") return null;
	return raw
		.split(",")
		.map((name) => name.trim())
		.filter(Boolean);
}

function hostFlag(r: FlagReader): TaskHost | undefined {
	const raw = r.flag("host")?.trim();
	if (raw === undefined) return undefined;
	if (!(TASK_HOSTS as readonly string[]).includes(raw)) {
		throw new UsageError(`--host must be one of: ${TASK_HOSTS.join(", ")}`);
	}
	return raw as TaskHost;
}

function settingsFrom(r: FlagReader): RuleSettings {
	const settings: RuleSettings = {
		repos: reposFlag(r),
		name: r.flag("name"),
		label: r.flag("label"),
		idleMinutes: numberFlag(r, "idle-minutes"),
		schedule: r.flag("schedule"),
		prompt: r.flag("prompt"),
		worker: r.flag("worker"),
		host: hostFlag(r),
		taskUsd: numberFlag(r, "task-usd"),
		dayUsd: numberFlag(r, "day-usd"),
		maxConcurrent: numberFlag(r, "max-concurrent"),
	};
	return Object.fromEntries(
		Object.entries(settings).filter(([, value]) => value !== undefined),
	) as RuleSettings;
}

function ruleIdOf(positionals: string[], verb: string): string {
	const [ruleId, ...rest] = positionals;
	if (!ruleId) throw new UsageError(`rules ${verb} needs a rule id (codepanel rules lists them)`);
	noExtra(rest);
	return ruleId;
}

/** `positionals` are what follows `rules`. */
export function parseRules(positionals: string[], r: FlagReader): RulesCommand {
	const [verb, ...rest] = positionals;
	if (verb === undefined) return { kind: "rules" };
	if (verb === "create") {
		const [trigger, ...extra] = rest;
		noExtra(extra);
		if (!trigger || !(RULE_TRIGGERS as readonly string[]).includes(trigger)) {
			throw new UsageError(`rules create needs a trigger: ${RULE_TRIGGERS.join(", ")}`);
		}
		return { kind: "rules.create", trigger: trigger as RuleTrigger, settings: settingsFrom(r) };
	}
	if (verb === "update") {
		return { kind: "rules.update", ruleId: ruleIdOf(rest, verb), settings: settingsFrom(r) };
	}
	if (verb === "enable" || verb === "disable") {
		const enabled = verb === "enable";
		return { kind: "rules.update", ruleId: ruleIdOf(rest, verb), settings: { enabled } };
	}
	if (verb === "rotate-secret") {
		return { kind: "rules.rotateSecret", ruleId: ruleIdOf(rest, verb) };
	}
	if (verb === "delete") return { kind: "rules.delete", ruleId: ruleIdOf(rest, verb) };
	throw new UsageError(
		"expected rules, or rules create|update|enable|disable|rotate-secret|delete",
	);
}

export function executeRules(command: RulesCommand, client: CodePanelClient): Promise<unknown> {
	switch (command.kind) {
		case "rules":
			return client.request<RuleList>("GET", "/autopilot/rules");
		case "rules.create":
			return client.request<RuleOne>("POST", "/autopilot/rules", {
				trigger: command.trigger,
				...command.settings,
			});
		case "rules.update":
			return client.request<RuleChanged>("POST", "/autopilot/rules/update", {
				ruleId: command.ruleId,
				...command.settings,
			});
		case "rules.rotateSecret":
			return client.request<RuleRotated>("POST", "/autopilot/rules/rotate-secret", {
				ruleId: command.ruleId,
			});
		case "rules.delete":
			return client.request<RuleDeleted>("POST", "/autopilot/rules/delete", {
				ruleId: command.ruleId,
			});
	}
}

function line(rule: Rule): string {
	const state = rule.enabled ? "on " : "off";
	const who = rule.workerName ?? rule.worker;
	const repos = rule.repos ? rule.repos.join(", ") : "all repositories";
	const host = rule.host === "cloud" ? "cloud" : "local";
	const caps = `$${rule.taskUsd}/task, $${rule.dayUsd}/day, ${rule.maxConcurrent} at once`;
	const off = rule.disabled ? `\n    off: ${rule.disabled.reason}` : "";
	return `${state} ${rule.id} ${rule.name}\n    ${rule.when} on ${repos}; ${who} (${host}); ${caps}${off}`;
}

function webhookInfo(webhookUrl: string | null, webhookSecret: string | null): string {
	if (!webhookSecret) return "";
	const urlLine = webhookUrl ? `\n    webhook url: ${webhookUrl}` : "";
	return `${urlLine}\n    webhook secret (shown once): ${webhookSecret}`;
}

export function formatRules(command: RulesCommand, result: unknown): string {
	switch (command.kind) {
		case "rules": {
			const { rules } = result as RuleList;
			if (rules.length === 0) return "No rules. Make one: codepanel rules create <trigger>";
			return rules.map(line).join("\n");
		}
		case "rules.create": {
			const created = result as RuleOne;
			return `Created.\n${line(created.rule)}${webhookInfo(created.webhookUrl, created.webhookSecret)}`;
		}
		case "rules.update":
			return `Saved.\n${line((result as RuleChanged).after)}`;
		case "rules.rotateSecret": {
			const rotated = result as RuleRotated;
			return `Rotated secret.\n${line(rotated.rule)}${webhookInfo(rotated.webhookUrl, rotated.webhookSecret)}`;
		}
		case "rules.delete":
			return `Deleted.\n${line((result as RuleDeleted).rule)}`;
	}
}
