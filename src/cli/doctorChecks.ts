/**
 * Local multi-agent environment audit (`codepanel doctor`): inspects the
 * current git repository and host machine for common parallel-agent hazards
 * (stale worktrees, git performance settings, heavy `.worktreeinclude` entries,
 * oversized instruction files, iCloud-synced checkouts, and missing macOS
 * Time Machine exclusions). Pure Node built-ins so `apps/cli` exports cleanly
 * to `codepanel-tools` with zero extra dependencies.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { checkGitConfig, checkWorktrees } from "./doctorGit";
import { checkIcloudSync, checkMacosExclusions } from "./doctorMacos";

export { TIME_MACHINE_XATTR, TIME_MACHINE_XATTR_HEX } from "./doctorMacos";

export type CheckStatus = "ok" | "warn";

export interface DoctorCheck {
	id: string;
	status: CheckStatus;
	summary: string;
	detail?: string;
	fixable: boolean;
	fixed: boolean;
	nextAction?: string;
}

export interface DoctorReport {
	status: CheckStatus;
	repoRoot: string | null;
	platform: string;
	checks: DoctorCheck[];
	summary: { ok: number; warn: number; fixed: number };
	nextAction: string;
}

export interface RunResult {
	status: number;
	stdout: string;
	stderr: string;
	errorCode?: string;
}

export type RunSync = (cmd: string, args: readonly string[], cwd?: string) => RunResult;

export interface DoctorOptions {
	cwd: string;
	fix: boolean;
	platform?: NodeJS.Platform;
	homeDir?: string;
	runnerDir?: string;
	run?: RunSync;
}

/** Recommended ceiling for root instruction files loaded into every parallel agent session. */
export const MAX_RULES_LINES = 300;
/** Active worktrees above this count usually mean merged branches were never removed. */
export const MAX_ACTIVE_WORKTREES = 15;
/** Upper bound per local subprocess so a hung git/xattr call never stalls doctor indefinitely. */
const COMMAND_TIMEOUT_MS = 15_000;

/** Heavy dependency/build folders that should never be copied via `.worktreeinclude`. */
export const HEAVY_WORKTREEINCLUDE_DIRS: ReadonlySet<string> = new Set([
	"node_modules",
	".venv",
	"venv",
	"target",
	"dist",
	".next",
	".turbo",
	".cache",
	"build",
]);

export function okCheck(id: string, summary: string, fixed = false): DoctorCheck {
	return { id, status: "ok", summary, fixable: fixed, fixed };
}

export function warnCheck(
	id: string,
	summary: string,
	nextAction: string,
	opts: { detail?: string; fixable?: boolean; fixed?: boolean } = {},
): DoctorCheck {
	return {
		id,
		status: "warn",
		summary,
		...(opts.detail ? { detail: opts.detail } : {}),
		fixable: opts.fixable ?? false,
		fixed: opts.fixed ?? false,
		nextAction,
	};
}

function defaultRun(cmd: string, args: readonly string[], cwd?: string): RunResult {
	const out = spawnSync(cmd, args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		timeout: COMMAND_TIMEOUT_MS,
		env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
	});
	const errorCode =
		out.error && "code" in out.error && typeof out.error.code === "string"
			? out.error.code
			: undefined;
	const fallbackErr = out.error?.message ?? (out.signal ? `terminated by ${out.signal}` : "");
	const stderr = (out.stderr ?? "").trim() || fallbackErr;
	return {
		status: out.status ?? -1,
		stdout: (out.stdout ?? "").trim(),
		stderr,
		...(errorCode ? { errorCode } : {}),
	};
}

function safeRealpath(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return resolve(path);
	}
}

type RepoLookup =
	| { kind: "ok"; root: string }
	| { kind: "not-repo" }
	| { kind: "git-missing" }
	| { kind: "error"; detail: string };

function findRepoRoot(cwd: string, run: RunSync): RepoLookup {
	const res = run("git", ["rev-parse", "--show-toplevel"], cwd);
	if (res.errorCode === "ENOENT") return { kind: "git-missing" };
	if (res.status === 0 && res.stdout !== "") return { kind: "ok", root: safeRealpath(res.stdout) };
	if (res.errorCode || res.status < 0) {
		return { kind: "error", detail: res.stderr || res.errorCode || "git process failed" };
	}
	if (/not a git repository/i.test(res.stderr) || (res.status === 128 && res.stderr === "")) {
		return { kind: "not-repo" };
	}
	return { kind: "error", detail: res.stderr || `git rev-parse exited ${res.status}` };
}

function isHeavyIncludePattern(line: string): boolean {
	const raw = line.replace(/^\/+/, "");
	const isSubtree = raw.endsWith("/") || /(?:^|\/)\*{1,2}\/?$/.test(raw);
	const stripped = raw.replace(/(?:\/+\*{1,2})+\/?$|\/+$/g, "");
	const segs = stripped.split("/").filter(Boolean);
	if (segs.length === 0) return false;
	const last = segs[segs.length - 1] ?? "";
	if (HEAVY_WORKTREEINCLUDE_DIRS.has(last)) return true;
	return isSubtree && segs.some((s) => HEAVY_WORKTREEINCLUDE_DIRS.has(s));
}

function checkWorktreeInclude(repoRoot: string): DoctorCheck {
	const path = join(repoRoot, ".worktreeinclude");
	if (!existsSync(path)) {
		return okCheck("worktreeinclude", "no .worktreeinclude file (nothing heavy copied)");
	}
	let lines: string[];
	try {
		lines = readFileSync(path, "utf8")
			.split("\n")
			.map((l) => l.trim())
			.filter((l) => l !== "" && !l.startsWith("#") && !l.startsWith("!"));
	} catch {
		return warnCheck(
			"worktreeinclude",
			"could not read .worktreeinclude",
			"Check permissions on .worktreeinclude.",
		);
	}
	const heavy = lines.filter(isHeavyIncludePattern);
	if (heavy.length === 0) {
		const noun = lines.length === 1 ? "pattern" : "patterns";
		return okCheck(
			"worktreeinclude",
			`.worktreeinclude lists ${lines.length} small config ${noun}`,
		);
	}
	return warnCheck(
		"worktreeinclude",
		`.worktreeinclude copies heavy directories: ${heavy.join(", ")}`,
		"Remove dependency and build folders from .worktreeinclude; install from a shared package store instead.",
	);
}

function countLines(text: string): number {
	return text === "" ? 0 : text.replace(/\r?\n$/, "").split(/\r?\n/).length;
}

function checkRulesFiles(repoRoot: string): DoctorCheck {
	const seen = new Set<string>();
	const checked: { name: string; lines: number }[] = [];
	for (const name of ["AGENTS.md", "CLAUDE.md"]) {
		const full = join(repoRoot, name);
		if (!existsSync(full)) continue;
		const real = safeRealpath(full);
		if (seen.has(real)) continue;
		seen.add(real);
		try {
			checked.push({ name, lines: countLines(readFileSync(full, "utf8")) });
		} catch {
			// Skip unreadable file.
		}
	}
	if (checked.length === 0) return okCheck("rules-files", "no AGENTS.md or CLAUDE.md found");
	const oversized = checked.filter((f) => f.lines > MAX_RULES_LINES);
	const label = checked.map((f) => `${f.name} (${f.lines} lines)`).join(", ");
	if (oversized.length === 0)
		return okCheck("rules-files", `instruction files stay lean: ${label}`);
	return warnCheck(
		"rules-files",
		`instruction file exceeds ${MAX_RULES_LINES} lines: ${label}`,
		"Move deep reference material into linked docs/ files so every parallel agent session starts with lean context.",
	);
}

function lookupChecks(cwd: string, lookup: RepoLookup, fix: boolean, run: RunSync): DoctorCheck[] {
	if (!existsSync(cwd)) {
		return [
			warnCheck(
				"git-repo",
				`path does not exist: ${cwd}`,
				"Pass an existing directory with --path <dir>.",
			),
		];
	}
	if (lookup.kind === "git-missing") {
		return [
			warnCheck(
				"git-repo",
				"git executable not found on PATH",
				"Install Git and ensure `git` is available on PATH before running parallel agents.",
			),
		];
	}
	if (lookup.kind === "error") {
		return [
			warnCheck(
				"git-repo",
				`could not inspect git repository (${lookup.detail})`,
				"Run `git rev-parse --show-toplevel` to inspect git permissions or configuration.",
				{ detail: lookup.detail },
			),
		];
	}
	if (lookup.kind === "not-repo") {
		return [
			warnCheck(
				"git-repo",
				"not inside a git repository",
				"Run from inside a git repository or pass --path <dir>.",
			),
		];
	}
	return [
		checkWorktrees(lookup.root, fix, run),
		checkGitConfig(lookup.root, fix, run),
		checkWorktreeInclude(lookup.root),
		checkRulesFiles(lookup.root),
	];
}

function summarizeReport(
	repoRoot: string | null,
	platform: string,
	checks: DoctorCheck[],
): DoctorReport {
	const warn = checks.filter((c) => c.status === "warn").length;
	const fixed = checks.filter((c) => c.fixed).length;
	const hasFixable = checks.some((c) => c.status === "warn" && c.fixable);
	const nextAction =
		warn === 0
			? "Environment looks healthy for parallel coding agents."
			: hasFixable
				? "Run `codepanel doctor --fix` to apply safe local fixes, then review remaining warnings."
				: "Review the warnings above before running parallel coding agents.";
	return {
		status: warn === 0 ? "ok" : "warn",
		repoRoot,
		platform,
		checks,
		summary: { ok: checks.length - warn, warn, fixed },
		nextAction,
	};
}

/** Audits the current repository and local host for parallel-agent hygiene issues. */
export function runDoctor(options: DoctorOptions): DoctorReport {
	const run = options.run ?? defaultRun;
	const platform = options.platform ?? process.platform;
	const homeDir = safeRealpath(options.homeDir ?? homedir());
	const runnerDir = options.runnerDir ?? join(homeDir, ".codepanel", "runner");
	const cwd = safeRealpath(options.cwd);
	const lookup: RepoLookup = existsSync(cwd) ? findRepoRoot(cwd, run) : { kind: "not-repo" };
	const repoRoot = lookup.kind === "ok" ? lookup.root : null;

	const checks = lookupChecks(cwd, lookup, options.fix, run);
	if (platform === "darwin") {
		if (repoRoot !== null) checks.push(checkIcloudSync(repoRoot, homeDir));
		checks.push(checkMacosExclusions(repoRoot, runnerDir, options.fix, run));
	}
	return summarizeReport(repoRoot, platform, checks);
}
