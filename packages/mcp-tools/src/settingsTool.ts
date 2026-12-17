/**
 * One `settings` read and one `update_settings` in place of eight get and set
 * pairs (docs/harness-plan.md, HX-6). Each name keeps its own fields, scope
 * and refusals, since the call runs the old tool. A read-only name (the plan,
 * which only the owner changes, in the browser) has a read and no write.
 */
import { z } from "zod";
import { type ToolDef, tool } from "./define";
import { replaced, runAs, toolNamed } from "./fold";

/** Setting name to the read and the write it replaces. */
const PAIRS = {
	budget: ["get_budget", "set_budget"],
	auto_reload: ["get_auto_reload", "set_auto_reload"],
	credits_first: ["get_credits_first", "set_credits_first"],
	credits_low: ["get_credits_low", "set_credits_low"],
	day_cap: ["get_agent_day_cap", "set_agent_day_cap"],
	account_mode: ["get_account_mode", "set_account_mode"],
	agent_defaults: ["get_agent_defaults", "set_agent_defaults"],
	environment: ["get_environment", "set_environment"],
	model_gateway: ["get_model_gateway", "set_model_gateway"],
} as const;

/** Names read through `settings` only: no old tool behind them, and nothing to write. */
const READ_ONLY = {
	plan: tool({
		name: "settings plan",
		title: "Plan",
		description: "The account's plan",
		input: {},
		writes: false,
		run: (c) => c.billing(),
	}),
} as const;

type SettingName = keyof typeof PAIRS;
type ReadName = SettingName | keyof typeof READ_ONLY;
const NAMES = Object.keys(PAIRS) as [SettingName, ...SettingName[]];
const READ_NAMES = [...NAMES, ...(Object.keys(READ_ONLY) as (keyof typeof READ_ONLY)[])] as [
	ReadName,
	...ReadName[],
];

export const REPLACED_SETTINGS =
	"get_X and set_X are now `settings` and `update_settings` with name X: budget, auto_reload, credits_first, credits_low, day_cap (was get_agent_day_cap and set_agent_day_cap), account_mode, agent_defaults, environment and model_gateway";

const PLAN_READ =
	"plan() is read-only: the plan in force (id free, solo, team or scale; source subscription, comp or free), sandboxHoursIncluded, creditBalanceUsd (before holds, negative means owed, omitted if disabled or unavailable), this month's pull requests, sandbox (cloud runs' awake hours this month: usedHours of includedHours, overageUsd charged from credits past them at overageUsdPerHour) and the paid plans for sale. On Free there are no hosted reviews or cloud agent runs (plan_required): review with get_review_brief and run agents with host local. Only the owner changes the plan, in the browser";

/** Each name's fields, from the tools' own schemas, so the description cannot drift. */
function fields(targets: Record<SettingName, ToolDef>): string {
	return NAMES.map((name) => `${name}(${Object.keys(targets[name].input).join(", ")})`).join("; ");
}

function readTool(targets: Record<SettingName, ToolDef>): ToolDef {
	const all: Record<ReadName, ToolDef> = { ...targets, ...READ_ONLY };
	return tool({
		name: "settings",
		title: "Settings",
		description: `Read one account or repository setting, including what has been spent against a limit. \`values\` narrows the read where the setting takes it: ${fields(targets)}. ${PLAN_READ}.`,
		input: {
			name: z.enum(READ_NAMES).describe("Which setting"),
			values: z
				.record(z.string(), z.unknown())
				.optional()
				.describe("That setting's fields, as the description lists them"),
		},
		writes: false,
		run: (client, args, context) =>
			runAs(all[args.name], `settings ${args.name}`, client, args.values ?? {}, context),
	});
}

function writeTool(targets: Record<SettingName, ToolDef>): ToolDef {
	return tool({
		name: "update_settings",
		title: "Update settings",
		description: `Change one account or repository setting. \`values\` holds that setting's fields: ${fields(targets)}. A field left out keeps its value; each write needs its own scope and the refusal names it. Read first with settings.`,
		input: {
			name: z.enum(NAMES).describe("Which setting"),
			values: z
				.record(z.string(), z.unknown())
				.optional()
				.describe("That setting's fields, as the description lists them"),
		},
		writes: true,
		run: (client, args, context) =>
			runAs(targets[args.name], `update_settings ${args.name}`, client, args.values ?? {}, context),
	});
}

const targetsOf = (tools: readonly ToolDef[], side: 0 | 1) =>
	Object.fromEntries(NAMES.map((n) => [n, toolNamed(tools, PAIRS[n][side])])) as Record<
		SettingName,
		ToolDef
	>;

/** The tools with the pair added and the sixteen old names marked as replaced. */
export function foldSettings(tools: readonly ToolDef[]): ToolDef[] {
	const folded = tools.map((def) => {
		const name = NAMES.find((n) => (PAIRS[n] as readonly string[]).includes(def.name));
		if (!name) return def;
		const via = def.name === PAIRS[name][0] ? "settings" : "update_settings";
		return replaced(def, `${via}(name: "${name}")`);
	});
	return [...folded, readTool(targetsOf(tools, 0)), writeTool(targetsOf(tools, 1))];
}
