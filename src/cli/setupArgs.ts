/**
 * Repository and panel commands: `codepanel repos …` and `codepanel panel …`.
 */
import {
	type CrossFamilySetting,
	type EscalationSetting,
	GATE_LEVELS,
	GATE_MODES,
	type GateLevel,
	NO_VERDICT_POLICIES,
	type ReasoningEffort,
	type ReviewSwitchesUpdate,
	type SetUpReviewsArgs,
} from "@codepanel/client/client";
import { goalLevel, type PanelPlanCommand, parsePanelPlan } from "./panelPlanCommand";
import {
	crossFamilyFlag,
	escalationFlag,
	type SettingsCommand,
	switchesFlag,
} from "./settingsCommand";
import { MAX_ROUNDS, noExtra, type Reader, repoArg } from "./tokens";
import { UsageError } from "./usageError";

/** The most repositories `repos --connectable --limit` may ask for. */
const MAX_CONNECTABLE = 100;

export type SetupCommand =
	| { kind: "repos"; connectable: boolean; query?: string; owner?: string; limit?: number }
	| { kind: "repos.connect"; repo: string }
	| { kind: "repos.readiness"; repo: string }
	| ({ kind: "repos.setup" } & SetUpReviewsArgs)
	| { kind: "repos.disconnect"; repo: string }
	| { kind: "repos.resume"; repo: string }
	| {
			kind: "repos.set";
			repo: string;
			autoReview?: boolean;
			maxAutoRounds?: number | null;
			botMaxRounds?: number | null;
			trustedBotAuthors?: string[] | null;
			stepBackAfterRounds?: number | null;
			panelId?: string | null;
			gate?: GateLevel;
			gateMode?: (typeof GATE_MODES)[number];
			noVerdict?: (typeof NO_VERDICT_POLICIES)[number];
			agentFiles?: boolean;
			inlineSuggestions?: boolean;
			reviewSwitches?: ReviewSwitchesUpdate;
			escalation?: EscalationSetting | null;
			crossFamilyReview?: CrossFamilySetting | null;
			autoApproveOnPass?: boolean;
			steward?: boolean;
			pauseOnRedMain?: boolean;
			descriptionRulesBlock?: boolean;
	  }
	| { kind: "panel"; repo?: string; panelId?: string }
	| { kind: "panel.roles" }
	| { kind: "panel.tools"; repo?: string }
	| {
			kind: "panel.addReviewer";
			panelId?: string;
			role?: string;
			provider?: string;
			modelId?: string;
			reasoningEffort?: ReasoningEffort;
			name?: string;
			systemPrompt?: string;
			pathScope?: { include: string[]; exclude: string[] } | null;
	  }
	| { kind: "panel.removeReviewer"; panelId?: string; agentId: string }
	| {
			kind: "panel.updateMember";
			agentId: string;
			name?: string;
			instructions?: string;
			provider?: string;
			modelId?: string;
			reasoningEffort?: ReasoningEffort;
			systemPrompt?: string;
			pathScope?: { include: string[]; exclude: string[] } | null;
			fallbacks?: { provider: string; modelId: string }[] | null;
	  }
	| {
			kind: "panel.orchestrator";
			panelId?: string;
			provider: string;
			modelId: string;
			reasoningEffort?: ReasoningEffort;
	  }
	| { kind: "panel.set"; panelId?: string; name?: string; budgetUsd?: number | null };

function onOff(name: string, value: string | undefined): boolean | undefined {
	if (value === undefined) return undefined;
	if (value === "on" || value === "true") return true;
	if (value === "off" || value === "false") return false;
	throw new UsageError(`--${name} must be on or off`);
}

function budget(value: string | undefined): number | null | undefined {
	if (value === undefined) return undefined;
	if (value === "none") return null;
	const n = Number(value);
	if (!Number.isFinite(n) || n <= 0)
		throw new UsageError("--budget must be a positive amount or none");
	return n;
}

/** A rounds flag: a whole number from `min` to 50, or `clear` (null) to drop the setting. */
function roundsFlag(r: Reader, name: string, min: number, clear: string) {
	const value = r.flag(name);
	if (value === undefined) return undefined;
	if (value === clear) return null;
	// Number("") is 0, which would quietly set a bot ceiling of none.
	const n = value.trim() === "" ? Number.NaN : Number(value);
	if (!Number.isInteger(n) || n < min || n > MAX_ROUNDS) {
		throw new UsageError(
			`--${name} must be a whole number from ${min} to ${MAX_ROUNDS} or ${clear}`,
		);
	}
	return n;
}

/** `--gate`: which findings must be answered before the commit status passes. */
function gateLevel(value: string | undefined): GateLevel | undefined {
	if (value === undefined) return undefined;
	if (!(GATE_LEVELS as readonly string[]).includes(value)) {
		throw new UsageError(`--gate must be one of ${GATE_LEVELS.join(", ")}`);
	}
	return value as GateLevel;
}

/** A flag whose value must be one of `allowed`. */
function oneOf<T extends string>(
	flag: string,
	allowed: readonly T[],
	value: string | undefined,
): T | undefined {
	if (value === undefined) return undefined;
	if (!(allowed as readonly string[]).includes(value))
		throw new UsageError(`--${flag} must be one of ${allowed.join(", ")}`);
	return value as T;
}

/** `--trusted-bots a[bot],b[bot]`, or `none` to trust none; the server checks each login. */
function trustedBotsFlag(value: string | undefined): string[] | null | undefined {
	if (value === undefined) return undefined;
	if (value.trim() === "none") return null;
	const logins = value
		.split(",")
		.map((login) => login.trim())
		.filter(Boolean);
	if (logins.length === 0) throw new UsageError("--trusted-bots takes <login[bot],...> or none");
	return logins;
}

/** `repos [--connectable [--query] [--owner] [--limit]]`. */
function parseRepoList(r: Reader): SetupCommand {
	const raw = r.flag("limit");
	const limit = raw === undefined ? undefined : Number(raw);
	if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > MAX_CONNECTABLE)) {
		throw new UsageError(`--limit must be a whole number from 1 to ${MAX_CONNECTABLE}`);
	}
	return {
		kind: "repos",
		connectable: r.bool("connectable"),
		query: r.flag("query"),
		owner: r.flag("owner"),
		limit,
	};
}

/** `repos setup <owner/name> [--cost] [--quality] [--max-auto-rounds]`. */
function parseRepoSetup(args: string[], r: Reader): SetupCommand {
	const rounds = roundsFlag(r, "max-auto-rounds", 1, "none");
	if (rounds === null) throw new UsageError("--max-auto-rounds takes a number for setup");
	const [cost, quality] = [goalLevel(r, "cost"), goalLevel(r, "quality")];
	return { kind: "repos.setup", repo: repoArg(args[0]), cost, quality, maxAutoRounds: rounds };
}

export function parseRepos(
	sub: string | undefined,
	args: string[],
	r: Reader,
): SetupCommand | SettingsCommand {
	noExtra(sub === undefined ? args : args.slice(1));
	switch (sub) {
		case undefined:
			return parseRepoList(r);
		case "connect":
			return { kind: "repos.connect", repo: repoArg(args[0]) };
		case "readiness":
			return { kind: "repos.readiness", repo: repoArg(args[0]) };
		case "setup":
			return parseRepoSetup(args, r);
		case "disconnect":
			return { kind: "repos.disconnect", repo: repoArg(args[0]) };
		case "resume":
			return { kind: "repos.resume", repo: repoArg(args[0]) };
		case "set": {
			const panel = r.flag("panel");
			return {
				kind: "repos.set",
				repo: repoArg(args[0]),
				autoReview: onOff("auto-review", r.flag("auto-review")),
				maxAutoRounds: roundsFlag(r, "max-auto-rounds", 1, "none"),
				botMaxRounds: roundsFlag(r, "bot-max-rounds", 0, "default"),
				trustedBotAuthors: trustedBotsFlag(r.flag("trusted-bots")),
				stepBackAfterRounds: roundsFlag(r, "step-back-after-rounds", 0, "default"),
				panelId: panel === "none" ? null : panel,
				gate: gateLevel(r.flag("gate")),
				gateMode: oneOf("gate-mode", GATE_MODES, r.flag("gate-mode")),
				noVerdict: oneOf("no-verdict", NO_VERDICT_POLICIES, r.flag("no-verdict")),
				inlineSuggestions: onOff("inline-suggestions", r.flag("inline-suggestions")),
				agentFiles: onOff("agent-files", r.flag("agent-files")),
				reviewSwitches: switchesFlag(r.flag("switches")),
				escalation: escalationFlag(r),
				crossFamilyReview: crossFamilyFlag(r),
				autoApproveOnPass: onOff("auto-approve", r.flag("auto-approve")),
				steward: onOff("steward", r.flag("steward")),
				pauseOnRedMain: onOff("pause-on-red-main", r.flag("pause-on-red-main")),
				descriptionRulesBlock: onOff("description-rules", r.flag("description-rules")),
			};
		}
		case "switches":
			return { kind: "repos.switches", repo: repoArg(args[0]) };
		default:
			throw new UsageError(`unknown repos command: ${sub}`);
	}
}

/**
 * With --role, the role fills in the name, instructions and effort, and the
 * model is suggested on the role's tier unless --provider or --model is given.
 * Without one, both are required, as before roles existed.
 */
function pathScopeFlag(r: Reader) {
	const raw = r.flag("path-scope");
	if (raw === undefined) return undefined;
	try {
		const value: unknown = JSON.parse(raw);
		if (value === null) return null;
		if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
		const scope = value as Record<string, unknown>;
		if (Object.keys(scope).some((k) => k !== "include" && k !== "exclude")) throw new Error();
		const include = scope.include ?? [],
			exclude = scope.exclude ?? [];
		if (
			!Array.isArray(include) ||
			!Array.isArray(exclude) ||
			[...include, ...exclude].some((p) => typeof p !== "string")
		)
			throw new Error();
		return { include: include as string[], exclude: exclude as string[] };
	} catch {
		throw new UsageError('--path-scope must be JSON {"include":["src/**"],"exclude":[]} or null');
	}
}
function parseAddReviewer(r: Reader): SetupCommand {
	const role = r.flag("role");
	const provider = role ? r.flag("provider") : r.required("provider");
	const modelId = role ? r.flag("model") : r.required("model");
	if (modelId && !provider) throw new UsageError("--model needs --provider");
	return {
		kind: "panel.addReviewer",
		panelId: r.flag("panel"),
		role,
		provider,
		modelId,
		reasoningEffort: r.effort(),
		name: r.flag("name"),
		systemPrompt: r.flag("prompt"),
		pathScope: pathScopeFlag(r),
	};
}

/**
 * `--fallbacks provider/model,provider/model` in order, `auto` to choose them
 * from the panel's other providers, or `none` to turn fallback off. The
 * provider is the text before a model's first slash.
 */
export function fallbacksFlag(
	value: string | undefined,
): { provider: string; modelId: string }[] | null | undefined {
	if (value === undefined) return undefined;
	if (value === "auto") return null;
	if (value === "none") return [];
	return value.split(",").map((entry) => {
		const at = entry.indexOf("/");
		if (at <= 0 || at === entry.length - 1)
			throw new UsageError(
				`--fallbacks takes provider/model entries, auto or none; got "${entry}"`,
			);
		return { provider: entry.slice(0, at).trim(), modelId: entry.slice(at + 1).trim() };
	});
}

function parseUpdateMember(r: Reader): SetupCommand {
	return {
		kind: "panel.updateMember",
		agentId: r.reviewerId(),
		name: r.flag("name"),
		instructions: r.flag("instructions"),
		provider: r.flag("provider"),
		modelId: r.flag("model"),
		reasoningEffort: r.effort(),
		systemPrompt: r.flag("prompt"),
		pathScope: pathScopeFlag(r),
		fallbacks: fallbacksFlag(r.flag("fallbacks")),
	};
}

/** `args` is what follows `panel`: a subcommand, which takes no positionals. */
export function parsePanel(args: string[], r: Reader): SetupCommand | PanelPlanCommand {
	const [sub, ...extra] = args;
	noExtra(extra);
	switch (sub) {
		case undefined:
			return { kind: "panel", repo: r.flag("repo"), panelId: r.flag("panel") };
		case "tools":
			return { kind: "panel.tools", repo: r.flag("repo") };
		case "roles":
			return { kind: "panel.roles" };
		case "add-reviewer":
			return parseAddReviewer(r);
		case "recommend":
		case "apply":
		case "restore":
			return parsePanelPlan(sub, r);
		case "remove-reviewer":
			return {
				kind: "panel.removeReviewer",
				panelId: r.flag("panel"),
				agentId: r.reviewerId(),
			};
		case "update-member":
			return parseUpdateMember(r);
		case "orchestrator":
			return {
				kind: "panel.orchestrator",
				panelId: r.flag("panel"),
				provider: r.required("provider"),
				modelId: r.required("model"),
				reasoningEffort: r.effort(),
			};
		case "set":
			return {
				kind: "panel.set",
				panelId: r.flag("panel"),
				name: r.flag("name"),
				budgetUsd: budget(r.flag("budget")),
			};
		default:
			throw new UsageError(`unknown panel command: ${sub}`);
	}
}
