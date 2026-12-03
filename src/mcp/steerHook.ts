/**
 * Just-in-time boundary steering for Claude Code's Bash tool
 * (docs/jit-steering.md). Runs on PreToolUse and PostToolUse:
 * - PreToolUse on `git push`: blocks only when a CodePanel round is running,
 *   pending disputes are settling, or the PR is already green / suggestions-only.
 *   Escape hatch: CODEPANEL_FORCE_PUSH=1 (or CODEPANEL_STEER=off).
 * - PreToolUse on `gh pr comment` with `/feedback` or `/review`: points to
 *   CodePanel's structured tools when the repo is connected to CodePanel.
 *   Escape hatch: CODEPANEL_RAW_GH=1.
 * - PostToolUse on `git push` or `gh pr create`: steers forward to
 *   `wait_for_review` with the commit SHA instead of polling `gh`.
 *
 * Always fails open on missing auth, network errors, timeouts or unknown repos.
 */
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { CodePanelClient, ReviewSnapshot, ReviewStatus } from "@codepanel/client/client";
import { type GitRunner, repoFromRemote } from "./presenceGit";
import { connectedRepo, RECHECK_REPO_MS } from "./presencePeers";

export const STEER_ENV = "CODEPANEL_STEER";
export const FORCE_PUSH_ENV = "CODEPANEL_FORCE_PUSH";
export const RAW_GH_ENV = "CODEPANEL_RAW_GH";

const STATE_FILE = "codepanel-steer.json";
const PR_CACHE_TTL_MS = 10 * 60_000;
const SHORT_SHA = 7;

export interface SteerHookInput {
	hook_event_name?: unknown;
	cwd?: unknown;
	tool_name?: unknown;
	tool_input?: { command?: unknown } | null;
	tool_response?: unknown;
}

export interface SteerHookState {
	repo?: { remote: string; name: string };
	repoMissing?: { remote: string; at: number };
	prs: Record<string, { pr: number; checkedAt: number }>;
}

export type SteerClient = Pick<CodePanelClient, "listRepos" | "getReviewStatus" | "getReview">;

export interface SteerHookDeps {
	env: Record<string, string | undefined>;
	now: () => number;
	git: (dir: string) => GitRunner;
	ghPrNumber: (dir: string) => Promise<number | undefined>;
	client: () => Promise<SteerClient | undefined>;
	readState: (path: string) => Promise<SteerHookState | undefined>;
	writeState: (path: string, state: SteerHookState) => Promise<void>;
}

export type SteerDecision = { kind: "deny"; reason: string } | { kind: "context"; text: string };

export interface BashMatch {
	kind: "git_push" | "gh_pr_create" | "gh_pr_comment_command";
	/** Leading inline KEY=VAL env prefixes on the matched command segment only. */
	prefixes: Record<string, string>;
	/** Ordered directory changes from preceding `cd` segments and `git -C` flags. */
	chdirs?: string[];
}

const OFF_VALUES = new Set(["off", "0", "false"]);
const ON_VALUES = new Set(["1", "true", "yes"]);
const SHELL_WRAPPERS = new Set(["env", "command", "exec", "nohup", "time"]);
const GIT_FLAGS_WITH_ARG = new Set([
	"-C",
	"-c",
	"--git-dir",
	"--work-tree",
	"--namespace",
	"--super-prefix",
	"--config-env",
]);
const ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
/** Matches `/feedback` or `/review` only at the start of a comment line, never mid-sentence. */
const CODEPANEL_COMMENT_LINE = /^\s*\/(?:feedback|review)(?=$|\s)/m;

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** Splits a shell line into command segments on `;`, `&&`, `||`, `|`, and newlines outside quotes. */
function splitSegments(command: string): string[] {
	const segments: string[] = [];
	let cur = "";
	let quote: "'" | '"' | null = null;
	for (let i = 0; i < command.length; i++) {
		const ch = command[i] ?? "";
		if (quote) {
			cur += ch;
			if (ch === "\\" && quote === '"' && i + 1 < command.length) cur += command[++i] ?? "";
			else if (ch === quote) quote = null;
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			cur += ch;
		} else if (ch === "\\" && i + 1 < command.length) {
			cur += ch + (command[++i] ?? "");
		} else if (ch === ";" || ch === "\n" || ch === "|") {
			if (cur.trim()) segments.push(cur.trim());
			cur = "";
			if (ch === "|" && command[i + 1] === "|") i++;
		} else if (ch === "&" && command[i + 1] === "&") {
			if (cur.trim()) segments.push(cur.trim());
			cur = "";
			i++;
		} else {
			cur += ch;
		}
	}
	if (cur.trim()) segments.push(cur.trim());
	return segments;
}

/** Splits one segment into shell tokens, unquoting single/double quotes. */
function tokenize(segment: string): string[] {
	const tokens: string[] = [];
	let cur = "";
	let quote: "'" | '"' | null = null;
	let inToken = false;
	for (let i = 0; i < segment.length; i++) {
		const ch = segment[i] ?? "";
		if (quote) {
			if (ch === "\\" && quote === '"' && i + 1 < segment.length) cur += segment[++i] ?? "";
			else if (ch === quote) quote = null;
			else cur += ch;
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			inToken = true;
		} else if (ch === "\\" && i + 1 < segment.length) {
			cur += segment[++i] ?? "";
			inToken = true;
		} else if (/\s/.test(ch)) {
			if (inToken) {
				tokens.push(cur);
				cur = "";
				inToken = false;
			}
		} else {
			cur += ch;
			inToken = true;
		}
	}
	if (inToken) tokens.push(cur);
	return tokens;
}

/** Extracts leading KEY=VAL env prefixes and shell wrappers (`env`, `command`, `exec`, `nohup`, `time`). */
function peelPrefixes(tokens: string[]): { prefixes: Record<string, string>; rest: string[] } {
	const prefixes: Record<string, string> = {};
	let i = 0;
	while (i < tokens.length) {
		const tok = tokens[i] ?? "";
		if (SHELL_WRAPPERS.has(tok)) {
			i++;
			continue;
		}
		const m = tok.match(ENV_ASSIGNMENT);
		if (!m?.[1]) break;
		prefixes[m[1]] = m[2] ?? "";
		i++;
	}
	return { prefixes, rest: tokens.slice(i) };
}

/** Expands a leading `~` or `~/` to the user's home directory, then resolves against `base`. */
function resolveShellPath(base: string, target: string): string {
	const expanded =
		target === "~"
			? homedir()
			: target.startsWith("~/")
				? join(homedir(), target.slice(2))
				: target;
	return resolve(base, expanded);
}

/** Finds the git subcommand and any `-C <dir>` switches after global git flags. */
function gitSubcommand(
	args: string[],
): { sub: string; rest: string[]; chdirs: string[] } | undefined {
	let i = 0;
	const chdirs: string[] = [];
	while (i < args.length) {
		const tok = args[i] ?? "";
		if (tok === "--") return undefined;
		if (!tok.startsWith("-")) return { sub: tok, rest: args.slice(i + 1), chdirs };
		if (tok === "-C" && args[i + 1]) {
			chdirs.push(args[i + 1]!);
			i += 2;
		} else if (GIT_FLAGS_WITH_ARG.has(tok)) {
			i += 2;
		} else {
			i += 1;
		}
	}
	return undefined;
}

/** Extracts the directory from a `cd <dir>` segment, skipping `-L`/`-P`/`--`. */
function cdTarget(args: string[]): string | undefined {
	for (const tok of args) {
		if (tok === "--" || tok === "-L" || tok === "-P") continue;
		if (tok.startsWith("-")) return undefined;
		return tok;
	}
	return undefined;
}

/** Extracts `--body`/`-b` text from `gh pr comment` tokens, or returns undefined for heredocs. */
function ghCommentBody(args: string[]): string | undefined {
	for (let i = 0; i < args.length; i++) {
		const tok = args[i] ?? "";
		if ((tok === "--body" || tok === "-b") && args[i + 1] !== undefined) return args[i + 1];
		if (tok.startsWith("--body=")) return tok.slice("--body=".length);
		if (tok.startsWith("-b=")) return tok.slice("-b=".length);
	}
	return undefined;
}

/** Checks process env or leading KEY=VAL prefixes on the matched command only (never body text). */
function flagSet(
	env: Record<string, string | undefined>,
	prefixes: Record<string, string>,
	name: string,
	values: ReadonlySet<string>,
): boolean {
	const fromEnv = (env[name] ?? "").trim().toLowerCase();
	if (values.has(fromEnv)) return true;
	const fromPrefix = (prefixes[name] ?? "").trim().toLowerCase();
	return values.has(fromPrefix);
}

/** Purely lexical classification of the Bash command before touching git or the network. */
export function classifyBashCommand(command: string): BashMatch | null {
	const cdDirs: string[] = [];
	for (const segment of splitSegments(command)) {
		const { prefixes, rest } = peelPrefixes(tokenize(segment));
		const bin = rest[0];
		if (bin === "cd") {
			const target = cdTarget(rest.slice(1));
			if (target) cdDirs.push(target);
			continue;
		}
		if (bin === "git") {
			const parsed = gitSubcommand(rest.slice(1));
			if (parsed?.sub === "push") {
				if (parsed.rest.some((a) => a === "--dry-run" || a === "-n")) continue;
				const chdirs = [...cdDirs, ...parsed.chdirs];
				return { kind: "git_push", prefixes, ...(chdirs.length > 0 ? { chdirs } : {}) };
			}
		} else if (bin === "gh" && rest[1] === "pr") {
			const chdirs = cdDirs.length > 0 ? { chdirs: [...cdDirs] } : {};
			if (rest[2] === "create") return { kind: "gh_pr_create", prefixes, ...chdirs };
			if (rest[2] === "comment") {
				const body = ghCommentBody(rest.slice(3));
				const candidate = body ?? (segment.includes("<<") ? command : undefined);
				if (candidate && CODEPANEL_COMMENT_LINE.test(candidate)) {
					return { kind: "gh_pr_comment_command", prefixes, ...chdirs };
				}
			}
		}
	}
	return null;
}

/** Pulls owner/repo and PR number out of `gh pr create` output when present. */
export function prFromResponse(response: unknown): { repo: string; pr: number } | undefined {
	const text =
		typeof response === "string"
			? response
			: typeof response === "object" && response !== null
				? [
						str((response as { stdout?: unknown }).stdout),
						str((response as { stderr?: unknown }).stderr),
					]
						.filter(Boolean)
						.join("\n")
				: "";
	const match = text.match(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/);
	if (!match?.[1] || !match[2]) return undefined;
	return { repo: match[1], pr: Number.parseInt(match[2], 10) };
}

function responseFailed(response: unknown): boolean {
	if (typeof response !== "object" || response === null) return false;
	const r = response as { interrupted?: unknown; is_error?: unknown; exitCode?: unknown };
	return (
		r.interrupted === true ||
		r.is_error === true ||
		(typeof r.exitCode === "number" && r.exitCode !== 0)
	);
}

async function softGit(run: GitRunner, args: string[]): Promise<string | undefined> {
	try {
		return (await run(args)).trim() || undefined;
	} catch {
		return undefined;
	}
}

async function resolveRepo(
	state: SteerHookState,
	remote: string,
	client: SteerClient,
	now: number,
): Promise<string | undefined> {
	if (state.repo?.remote === remote) return state.repo.name;
	if (state.repoMissing?.remote === remote && now - state.repoMissing.at < RECHECK_REPO_MS) {
		return undefined;
	}
	const name = await connectedRepo(client as CodePanelClient, remote);
	state.repo = name ? { remote, name } : undefined;
	state.repoMissing = name ? undefined : { remote, at: now };
	return name;
}

async function resolvePrNumber(
	state: SteerHookState,
	repo: string,
	branch: string,
	dir: string,
	deps: SteerHookDeps,
	now: number,
): Promise<number | undefined> {
	const key = `${repo}:${branch}`;
	const cached = state.prs[key];
	if (cached && now - cached.checkedAt < PR_CACHE_TTL_MS) return cached.pr;
	const pr = await deps.ghPrNumber(dir);
	if (pr !== undefined) state.prs[key] = { pr, checkedAt: now };
	return pr;
}

/** Decides whether a `git push` should be steered before it runs, based on live CodePanel state. */
export function evaluatePushGuard(
	pr: number,
	status: ReviewStatus,
	review: ReviewSnapshot | null,
): SteerDecision | undefined {
	if (!status.found || status.prState === "merged" || status.prState === "closed") return undefined;
	if (!status.finished) {
		return {
			kind: "deny",
			reason: `A CodePanel review is running on PR #${pr}; pushing cancels it and wastes spend. Call wait_for_review first, or re-run with ${FORCE_PUSH_ENV}=1.`,
		};
	}
	const next = review?.payload?.nextAction;
	if ((status.disputes?.pending ?? 0) > 0 && (!next || next.action === "wait")) {
		return {
			kind: "deny",
			reason: `PR #${pr} has ${status.disputes.pending} pending CodePanel dispute(s) settling shortly. Call wait_for_review first, or re-run with ${FORCE_PUSH_ENV}=1.`,
		};
	}
	if (next?.action === "done" && review?.payload?.nextRound === "will-run-on-push") {
		return {
			kind: "deny",
			reason: `PR #${pr} is already green on CodePanel; pushing triggers a full new review round. Stop here unless behavior changed, or re-run with ${FORCE_PUSH_ENV}=1.`,
		};
	}
	if (
		next?.action === "rate" &&
		review &&
		review.open.critical === 0 &&
		review.open.warning === 0 &&
		review.payload?.nextRound === "will-run-on-push"
	) {
		return {
			kind: "deny",
			reason: `PR #${pr} has only suggestions open (nothing blocks); pushing starts another review round. Rate them with rate_finding instead, or re-run with ${FORCE_PUSH_ENV}=1.`,
		};
	}
	return undefined;
}

async function handlePreComment(
	dir: string,
	deps: SteerHookDeps,
): Promise<SteerDecision | undefined> {
	const run = deps.git(dir);
	const [gitDir, remoteUrl] = await Promise.all([
		softGit(run, ["rev-parse", "--absolute-git-dir"]),
		softGit(run, ["remote", "get-url", "origin"]),
	]);
	const remote = remoteUrl ? repoFromRemote(remoteUrl) : undefined;
	if (!gitDir || !remote) return undefined;
	const client = await deps.client();
	if (!client) return undefined;
	const statePath = join(gitDir, STATE_FILE);
	const now = deps.now();
	const state: SteerHookState = (await deps.readState(statePath)) ?? { prs: {} };
	try {
		const repo = await resolveRepo(state, remote, client, now);
		if (!repo) return undefined;
		return {
			kind: "deny",
			reason: `Use CodePanel's rate_finding or trigger_review tool (or codepanel feedback) instead of gh pr comment so you get immediate gate status. Re-run with ${RAW_GH_ENV}=1 to comment directly.`,
		};
	} finally {
		await deps.writeState(statePath, state).catch(() => undefined);
	}
}

async function handlePrePush(dir: string, deps: SteerHookDeps): Promise<SteerDecision | undefined> {
	const run = deps.git(dir);
	const [gitDir, remoteUrl, branch] = await Promise.all([
		softGit(run, ["rev-parse", "--absolute-git-dir"]),
		softGit(run, ["remote", "get-url", "origin"]),
		softGit(run, ["rev-parse", "--abbrev-ref", "HEAD"]),
	]);
	const remote = remoteUrl ? repoFromRemote(remoteUrl) : undefined;
	if (!gitDir || !remote || !branch || branch === "HEAD") return undefined;
	const client = await deps.client();
	if (!client) return undefined;
	const statePath = join(gitDir, STATE_FILE);
	const now = deps.now();
	const state: SteerHookState = (await deps.readState(statePath)) ?? { prs: {} };
	try {
		const repo = await resolveRepo(state, remote, client, now);
		if (!repo) return undefined;
		const pr = await resolvePrNumber(state, repo, branch, dir, deps, now);
		if (!pr) return undefined;
		const status = await client.getReviewStatus(repo, pr);
		if (!status.found) return undefined;
		const review =
			status.finished && status.prState === "open"
				? await client.getReview(repo, pr).catch(() => null)
				: null;
		return evaluatePushGuard(pr, status, review);
	} finally {
		await deps.writeState(statePath, state).catch(() => undefined);
	}
}

async function handlePostPushOrCreate(
	kind: "git_push" | "gh_pr_create",
	input: SteerHookInput,
	dir: string,
	deps: SteerHookDeps,
): Promise<SteerDecision | undefined> {
	if (responseFailed(input.tool_response)) return undefined;
	const run = deps.git(dir);
	const [gitDir, remoteUrl, branch, headSha] = await Promise.all([
		softGit(run, ["rev-parse", "--absolute-git-dir"]),
		softGit(run, ["remote", "get-url", "origin"]),
		softGit(run, ["rev-parse", "--abbrev-ref", "HEAD"]),
		softGit(run, ["rev-parse", "HEAD"]),
	]);
	const created = kind === "gh_pr_create" ? prFromResponse(input.tool_response) : undefined;
	const remote = created?.repo ?? (remoteUrl ? repoFromRemote(remoteUrl) : undefined);
	if (!gitDir || !remote || !branch || !headSha) return undefined;
	const client = await deps.client();
	if (!client) return undefined;
	const statePath = join(gitDir, STATE_FILE);
	const now = deps.now();
	const state: SteerHookState = (await deps.readState(statePath)) ?? { prs: {} };
	try {
		const repo = await resolveRepo(state, remote, client, now);
		if (!repo) return undefined;
		const pr = created?.pr ?? (await resolvePrNumber(state, repo, branch, dir, deps, now));
		if (!pr) return undefined;
		if (created) state.prs[`${repo}:${branch}`] = { pr: created.pr, checkedAt: now };
		const short = headSha.slice(0, SHORT_SHA);
		const verb = kind === "gh_pr_create" ? `Opened PR #${pr}` : `Pushed ${short} to PR #${pr}`;
		return {
			kind: "context",
			text: `${verb} (${repo}). Call wait_for_review(repo: "${repo}", pr: ${pr}, headSha: "${short}") to wait for the verdict instead of polling gh.`,
		};
	} finally {
		await deps.writeState(statePath, state).catch(() => undefined);
	}
}

/** Runs one PreToolUse or PostToolUse steering check. Always fails open (returns undefined). */
export async function runSteerHook(
	input: SteerHookInput,
	deps: SteerHookDeps,
): Promise<SteerDecision | undefined> {
	try {
		const event = str(input.hook_event_name);
		const command = str(input.tool_input?.command);
		if (!event || !command) return undefined;
		const matched = classifyBashCommand(command);
		if (!matched) return undefined;
		if (flagSet(deps.env, matched.prefixes, STEER_ENV, OFF_VALUES)) return undefined;
		const dir = str(input.cwd);
		if (!dir) return undefined;
		const targetDir = (matched.chdirs ?? []).reduce(resolveShellPath, dir);
		if (event === "PreToolUse") {
			if (matched.kind === "gh_pr_comment_command") {
				if (flagSet(deps.env, matched.prefixes, RAW_GH_ENV, ON_VALUES)) return undefined;
				return await handlePreComment(targetDir, deps);
			}
			if (matched.kind === "git_push") {
				if (flagSet(deps.env, matched.prefixes, FORCE_PUSH_ENV, ON_VALUES)) return undefined;
				return await handlePrePush(targetDir, deps);
			}
			return undefined;
		}
		if (
			event === "PostToolUse" &&
			(matched.kind === "git_push" || matched.kind === "gh_pr_create")
		) {
			return await handlePostPushOrCreate(matched.kind, input, targetDir, deps);
		}
		return undefined;
	} catch {
		return undefined;
	}
}
