/**
 * The local checkout's state for agent presence: which repository and branch
 * the MCP server runs in, the files this worktree changed against the default
 * branch, and the files the default branch changed since this branch left it.
 * Only the local stdio server imports this (the remote one cannot run git),
 * and it never fetches: it reads the remote-tracking ref as it is.
 */
import { execFile } from "node:child_process";
import { basename } from "node:path";

/** Runs one git command in the checkout and returns its stdout. */
export type GitRunner = (args: string[]) => Promise<string>;

const GIT_TIMEOUT_MS = 5_000;
/** Room for a large checkout's file list; the cap is applied after it is read. */
const GIT_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
/** Paths as written, not quoted and escaped, so non-ASCII names still match. */
const GIT_OPTIONS = ["-c", "core.quotePath=false"];
const DEFAULT_BASE_REF = "origin/main";
/** Files sent per heartbeat; more are cut and flagged, as the server caps them too. */
export const MAX_REPORTED_FILES = 200;
/** Longer paths are left out, as the server would drop them. */
const MAX_PATH_CHARS = 300;

export function gitRunner(cwd: string, timeoutMs = GIT_TIMEOUT_MS): GitRunner {
	return (args) =>
		new Promise((resolve, reject) => {
			execFile(
				"git",
				[...GIT_OPTIONS, ...args],
				{ cwd, timeout: timeoutMs, maxBuffer: GIT_MAX_BUFFER_BYTES },
				(error, stdout) => (error ? reject(error) : resolve(stdout)),
			);
		});
}

export interface GitState {
	repo: string;
	branch?: string;
	headSha?: string;
	worktree: string;
	baseRef: string;
	files: string[];
	filesTruncated: boolean;
	/** Files the base ref changed since the merge base, for spotting a conflict before a merge. */
	baseChanged: string[];
}

/** owner/name from a GitHub remote URL (ssh or https), else undefined. */
export function repoFromRemote(url: string): string | undefined {
	const match = url.trim().match(/(?:^|[@/])github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
	return match ? `${match[1]}/${match[2]}` : undefined;
}

const lines = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);

/** stdout, or undefined when the command fails: a missing ref is normal, not an error. */
async function soft(run: GitRunner, args: string[]): Promise<string | undefined> {
	try {
		return (await run(args)).trim();
	} catch {
		return undefined;
	}
}

async function baseRefOf(run: GitRunner): Promise<string> {
	const head = await soft(run, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
	return head || DEFAULT_BASE_REF;
}

/** The checkout's state, or undefined outside a git repository with a GitHub origin. */
export async function collectGitState(run: GitRunner): Promise<GitState | undefined> {
	const [toplevel, remote, branch, headSha, baseRef] = await Promise.all([
		soft(run, ["rev-parse", "--show-toplevel"]),
		soft(run, ["remote", "get-url", "origin"]),
		soft(run, ["rev-parse", "--abbrev-ref", "HEAD"]),
		soft(run, ["rev-parse", "HEAD"]),
		baseRefOf(run),
	]);
	const repo = remote ? repoFromRemote(remote) : undefined;
	if (!toplevel || !repo) return undefined;
	const mergeBase = await soft(run, ["merge-base", "HEAD", baseRef]);
	const since = mergeBase ?? "HEAD";
	const [changed, untracked, baseChanged] = await Promise.all([
		soft(run, ["diff", "--name-only", since]),
		// From a subdirectory ls-files lists only that folder: `:/` is the whole tree, and
		// --full-name keeps paths root-relative like diff's.
		soft(run, ["ls-files", "--others", "--exclude-standard", "--full-name", "--", ":/"]),
		mergeBase ? soft(run, ["diff", "--name-only", mergeBase, baseRef]) : undefined,
	]);
	const every = [...new Set([...lines(changed ?? ""), ...lines(untracked ?? "")])];
	const all = every.filter((file) => file.length <= MAX_PATH_CHARS).sort();
	return {
		repo,
		branch: branch && branch !== "HEAD" ? branch : undefined,
		headSha: headSha || undefined,
		worktree: basename(toplevel),
		baseRef,
		files: all.slice(0, MAX_REPORTED_FILES),
		filesTruncated: all.length > MAX_REPORTED_FILES || all.length < every.length,
		baseChanged: lines(baseChanged ?? ""),
	};
}
