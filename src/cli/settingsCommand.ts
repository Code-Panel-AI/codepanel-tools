/**
 * `codepanel budget …` (GET and POST /api/v1/budget), `codepanel
 * auto-reload …` (GET and POST /api/v1/auto-reload), `codepanel
 * credits-first …` (GET and POST /api/v1/credits-first), `codepanel
 * credits-low …` (GET and POST /api/v1/credits-low) and a repository's
 * review switches (`repos switches`, `repos set --switches`). The text
 * form says what changed; --json prints the whole state before and after.
 */
import {
	type AutoReload,
	type AutoReloadChange,
	type BudgetChange,
	type BudgetState,
	type CodePanelClient,
	type CreditsFirst,
	type CreditsLow,
	type CrossFamilySetting,
	ESCALATION_TRIGGERS,
	type EscalationSetting,
	type EscalationTrigger,
	REPO_SWITCHES,
	type RepoSwitch,
	type ReviewSwitchesUpdate,
	type ReviewSwitchStates,
} from "@codepanel/client/client";
import { noExtra, type Reader, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type SettingsCommand =
	| { kind: "budget"; repo?: string }
	| {
			kind: "budget.set";
			monthlyUsd?: number | "default" | null;
			repo?: string;
			capUsd?: number | null;
			agentCapUsd?: number | null;
	  }
	| { kind: "repos.switches"; repo: string }
	| { kind: "autoReload" }
	| {
			kind: "autoReload.set";
			enabled?: boolean;
			thresholdUsd?: number;
			packUsd?: number;
			monthlyCapUsd?: number;
	  }
	| { kind: "creditsFirst" }
	| { kind: "creditsFirst.set"; enabled: boolean | null }
	| { kind: "creditsLow" }
	| { kind: "creditsLow.set"; thresholdUsd: number | null };

const SETTINGS_KINDS: ReadonlySet<string> = new Set<SettingsCommand["kind"]>([
	"budget",
	"budget.set",
	"repos.switches",
	"autoReload",
	"autoReload.set",
	"creditsFirst",
	"creditsFirst.set",
	"creditsLow",
	"creditsLow.set",
]);

export function isSettingsCommand(command: { kind: string }): command is SettingsCommand {
	return SETTINGS_KINDS.has(command.kind);
}

function amount(flag: string, value: string): number {
	const n = value.trim() === "" ? Number.NaN : Number(value);
	if (!Number.isFinite(n) || n <= 0) throw new UsageError(`--${flag} must be a positive amount`);
	return n;
}

/** `--cap 20|none`; absent leaves the limit. */
function capFlag(r: Reader, flag = "cap"): number | null | undefined {
	const value = r.flag(flag);
	if (value === undefined) return undefined;
	return value === "none" ? null : amount(flag, value);
}

/** `--monthly 50|default|none`; absent leaves the budget. */
function monthlyFlag(r: Reader): number | "default" | null | undefined {
	const value = r.flag("monthly");
	if (value === undefined || value === "default") return value;
	return value === "none" ? null : amount("monthly", value);
}

export function parseBudget(positionals: string[], r: Reader): SettingsCommand {
	const [sub, ...rest] = positionals;
	if (sub !== "set") return { kind: "budget", repo: sub === undefined ? undefined : repoArg(sub) };
	if (rest.length > 0) throw new UsageError("budget set takes --repo, not a positional repository");
	const repoFlag = r.flag("repo");
	const command = {
		kind: "budget.set" as const,
		monthlyUsd: monthlyFlag(r),
		repo: repoFlag === undefined ? undefined : repoArg(repoFlag),
		capUsd: capFlag(r),
		agentCapUsd: capFlag(r, "agent-cap"),
	};
	if (command.agentCapUsd !== undefined && !command.repo)
		throw new UsageError("--agent-cap needs --repo");
	if (command.capUsd !== undefined && !command.repo) throw new UsageError("--cap needs --repo");
	if (
		command.monthlyUsd === undefined &&
		command.capUsd === undefined &&
		command.agentCapUsd === undefined
	) {
		throw new UsageError("budget set needs --monthly, or --repo with --cap");
	}
	return command;
}

function optionalAmount(r: Reader, flag: string): number | undefined {
	const value = r.flag(flag);
	return value === undefined ? undefined : amount(flag, value);
}

const AUTO_RELOAD_SUBCOMMANDS = ["on", "off", "set"];

/** `auto-reload`, or `auto-reload on|off|set [--threshold <usd>] [--pack <usd>] [--cap <usd>]`. */
export function parseAutoReload(positionals: string[], r: Reader): SettingsCommand {
	const [sub, ...rest] = positionals;
	noExtra(rest);
	if (sub === undefined) return { kind: "autoReload" };
	if (!AUTO_RELOAD_SUBCOMMANDS.includes(sub))
		throw new UsageError("auto-reload takes on, off or set");
	const values = {
		thresholdUsd: optionalAmount(r, "threshold"),
		packUsd: optionalAmount(r, "pack"),
		monthlyCapUsd: optionalAmount(r, "cap"),
	};
	if (sub === "set" && Object.values(values).every((v) => v === undefined)) {
		throw new UsageError("auto-reload set needs --threshold, --pack or --cap");
	}
	return { kind: "autoReload.set", enabled: sub === "set" ? undefined : sub === "on", ...values };
}

const SWITCH_VALUES: Record<string, boolean | null> = { on: true, off: false, default: null };

/** `credits-first`, or `credits-first on|off|default`. */
export function parseCreditsFirst(positionals: string[]): SettingsCommand {
	const [sub, ...rest] = positionals;
	noExtra(rest);
	if (sub === undefined) return { kind: "creditsFirst" };
	if (!Object.hasOwn(SWITCH_VALUES, sub)) {
		throw new UsageError("credits-first takes on, off or default");
	}
	return { kind: "creditsFirst.set", enabled: SWITCH_VALUES[sub] ?? null };
}

/** `credits-low`, or `credits-low <usd>|off|default`. */
export function parseCreditsLow(positionals: string[]): SettingsCommand {
	const [sub, ...rest] = positionals;
	noExtra(rest);
	if (sub === undefined) return { kind: "creditsLow" };
	if (sub === "off") return { kind: "creditsLow.set", thresholdUsd: 0 };
	if (sub === "default") return { kind: "creditsLow.set", thresholdUsd: null };
	return { kind: "creditsLow.set", thresholdUsd: amount("credits-low", sub) };
}

/** `--switches NAME=on,NAME=off,NAME=default`. */
export function switchesFlag(value: string | undefined): ReviewSwitchesUpdate | undefined {
	if (value === undefined) return undefined;
	const update: ReviewSwitchesUpdate = {};
	for (const pair of value.split(",")) {
		const [name = "", setting = ""] = pair.trim().split("=");
		if (
			!(REPO_SWITCHES as readonly string[]).includes(name) ||
			!Object.hasOwn(SWITCH_VALUES, setting)
		) {
			throw new UsageError(
				`--switches takes NAME=on|off|default, comma separated; NAME is one of ${REPO_SWITCHES.join(", ")}`,
			);
		}
		update[name as RepoSwitch] = SWITCH_VALUES[setting] ?? null;
	}
	return update;
}

/**
 * `--escalate-to alice,bob` (or `none` to clear) and `--escalate-on
 * upheld_critical,round_limit`; the server checks the logins.
 */
export function escalationFlag(r: Reader): EscalationSetting | null | undefined {
	const to = r.flag("escalate-to");
	const on = r.flag("escalate-on");
	if (to === undefined) {
		if (on !== undefined) throw new UsageError("--escalate-on needs --escalate-to");
		return undefined;
	}
	if (to === "none") {
		if (on !== undefined) throw new UsageError("--escalate-on cannot go with --escalate-to none");
		return null;
	}
	const contacts = to
		.split(",")
		.map((c) => c.trim())
		.filter(Boolean);
	if (contacts.length === 0)
		throw new UsageError("--escalate-to takes GitHub logins, comma separated, or none");
	if (on === undefined) return { contacts };
	const triggers = on.split(",").map((t) => t.trim());
	const known: readonly string[] = ESCALATION_TRIGGERS;
	if (!triggers.every((t) => known.includes(t))) {
		throw new UsageError(`--escalate-on takes ${ESCALATION_TRIGGERS.join(", ")}, comma separated`);
	}
	return { contacts, triggers: triggers as EscalationTrigger[] };
}

/**
 * `--cross-family on|off|none` (none clears it) with `--full-lane-paths
 * glob,glob` and `--full-lane-marker "## heading"`; the server checks the globs.
 */
export function crossFamilyFlag(r: Reader): CrossFamilySetting | null | undefined {
	const mode = r.flag("cross-family");
	const paths = r.flag("full-lane-paths");
	const marker = r.flag("full-lane-marker");
	if (mode === undefined) {
		if (paths !== undefined || marker !== undefined) {
			throw new UsageError("--full-lane-paths and --full-lane-marker need --cross-family on");
		}
		return undefined;
	}
	if (mode === "none") {
		if (paths !== undefined || marker !== undefined) {
			throw new UsageError("--full-lane-* cannot go with --cross-family none");
		}
		return null;
	}
	if (mode !== "on" && mode !== "off") throw new UsageError("--cross-family takes on, off or none");
	const globs = paths
		?.split(",")
		.map((g) => g.trim())
		.filter(Boolean);
	return {
		enabled: mode === "on",
		...(globs ? { fullLanePaths: globs } : {}),
		...(marker === undefined ? {} : { fullLaneMarker: marker }),
	};
}

export function executeSettings(command: SettingsCommand, client: CodePanelClient) {
	switch (command.kind) {
		case "budget":
			return client.getBudget(command.repo);
		case "budget.set": {
			const { kind: _, ...args } = command;
			return client.setBudget(args);
		}
		case "repos.switches":
			return client.getRepoSwitches(command.repo);
		case "autoReload":
			return client.getAutoReload();
		case "autoReload.set": {
			const { kind: _, ...args } = command;
			return client.setAutoReload(args);
		}
		case "creditsFirst":
			return client.getCreditsFirst();
		case "creditsFirst.set":
			return client.setCreditsFirst(command.enabled);
		case "creditsLow":
			return client.request<CreditsLow>("GET", "/credits-low");
		case "creditsLow.set":
			return client.request<CreditsLow>(
				"POST",
				"/credits-low",
				{ thresholdUsd: command.thresholdUsd },
				{ idempotent: true },
			);
	}
}

function creditsLowLine(s: CreditsLow): string {
	const which = s.source === "default" ? " (default)" : "";
	if (!s.enabled) return `Credits-low alert: off${which}`;
	return `Credits-low alert: under $${s.thresholdUsd.toFixed(2)}${which}: you are emailed once when spending takes the balance below it`;
}

function creditsFirstLine(s: CreditsFirst): string {
	const how = s.enabled
		? "reviews and agent calls try credits first, then your own keys"
		: "your own keys first; credits only where you have none";
	return `Credits first: ${s.enabled ? "on" : "off"}${s.source === "default" ? " (default)" : ""}: ${how}`;
}

/** A null amount is no limit, never zero: "left unlimited" must not read as "left $0". */
const UNLIMITED = "unlimited";
const usd = (n: number | null) => (n === null ? UNLIMITED : `$${n.toFixed(2)}`);

function budgetLines(s: BudgetState): string[] {
	const a = s.account;
	// Before enforcement a limit can read "reached" while no round is refused.
	const status = (st: string) => (s.enforced ? `[${st}]` : `[${st}, not enforced]`);
	const lines = [
		`${s.month}${s.enforced ? "" : " (not enforced yet)"}`,
		`Account budget (review limits): ${usd(a.limitUsd)} (${a.source === "none" ? "no limit set" : a.source}); spent ${usd(a.spentUsd)}, held ${usd(a.heldUsd)}, left ${usd(a.remainingUsd)} ${status(a.status)}`,
	];
	if (s.agentCalls) {
		const { day, monthly } = s.agentCalls;
		lines.push(
			`Daily agent cap (${day.day} UTC, keys and credits): ${usd(day.capUsd)} cap, ${usd(day.usedUsd)} counted, ${usd(day.heldUsd)} held, ${usd(day.remainingUsd)} left`,
			`Monthly budget for agent calls (own keys, including account holds): ${usd(monthly.heldUsd)} held, ${usd(monthly.remainingUsd)} left`,
		);
	}
	const r = s.repo;
	if (!r) return lines;
	const cap = r.capUsd === null ? "no cap (account budget only)" : usd(r.capUsd);
	lines.push(
		`${r.repo} cap: ${cap}; spent ${usd(r.spentUsd)}, held ${usd(r.heldUsd)}, left ${usd(r.remainingUsd)} ${status(r.status)}`,
		`Next round: ${r.review.status}, ${r.review.remainingUsd === null ? "no limit applies" : `${usd(r.review.remainingUsd)} left`}${r.review.limitedBy ? ` (${r.review.limitedBy} limit)` : ""}`,
	);
	const models = r.agentModels;
	if (models)
		lines.push(
			`Agent models: ${usd(models.spentUsd)} spent, ${usd(models.heldUsd)} held, ${usd(models.remainingUsd)} left of ${usd(models.capUsd)} this month`,
		);
	if (r.review.refusal) lines.push(`Refused: ${r.review.refusal}`);
	return lines;
}

function autoReloadLines(s: AutoReload): string[] {
	const pending = !s.pendingSince ? "" : ` since ${new Date(s.pendingSince).toISOString()}`;
	const last = !s.lastReloadAt ? "" : `; last reload ${new Date(s.lastReloadAt).toISOString()}`;
	const lines = [
		`Auto-reload: ${s.status}${s.offReason ? ` (${s.offReason})` : ""}${pending}`,
		`Below ${usd(s.thresholdUsd)}, buy ${usd(s.packUsd)} of credits (${usd(s.chargeUsd)} with the fee); at most ${usd(s.monthlyCapUsd)} a month`,
		`${s.month}: reloaded ${usd(s.reloadedUsd)}${last}`,
	];
	// Absent from a server older than this CLI, hence the truthiness check.
	if (s.retryAfter) {
		lines.push(
			`Stripe was unavailable; the next try waits until ${new Date(s.retryAfter).toISOString()}`,
		);
	}
	if (s.message) lines.push(s.message);
	return lines;
}

function switchLines(states: ReviewSwitchStates): string[] {
	return REPO_SWITCHES.map((name) => {
		const s = states[name];
		const value = s.effective ? "on" : "off";
		if (s.source === "default") return `${name}: ${value} (default)`;
		const own = s.override === null ? "follows the deployment" : `set ${s.override ? "on" : "off"}`;
		return `${name}: ${value} (${own}; deployment ${s.deployment ? "on" : "off"})`;
	});
}

export function formatSettings(command: SettingsCommand, result: unknown): string {
	switch (command.kind) {
		case "budget":
			return budgetLines(result as BudgetState).join("\n");
		case "budget.set": {
			const { before, after, changed } = result as BudgetChange;
			return [
				`Changed: ${changed.join(", ")}`,
				"Before:",
				...budgetLines(before),
				"After:",
				...budgetLines(after),
			].join("\n");
		}
		case "repos.switches":
			return switchLines((result as { reviewSwitches: ReviewSwitchStates }).reviewSwitches).join(
				"\n",
			);
		case "autoReload":
			return autoReloadLines(result as AutoReload).join("\n");
		case "autoReload.set": {
			const { before, after } = result as AutoReloadChange;
			return ["Before:", ...autoReloadLines(before), "After:", ...autoReloadLines(after)].join(
				"\n",
			);
		}
		case "creditsFirst":
			return creditsFirstLine(result as CreditsFirst);
		case "creditsFirst.set":
			return creditsFirstLine(result as CreditsFirst);
		case "creditsLow":
		case "creditsLow.set":
			return creditsLowLine(result as CreditsLow);
	}
}

/** `repos set` prints the switches when it changed them. */
export function formatRepoSet(result: unknown, changedSwitches: boolean): string {
	if (!changedSwitches) return "Done.";
	return [
		"Done.",
		...switchLines((result as { reviewSwitches: ReviewSwitchStates }).reviewSwitches),
	].join("\n");
}
