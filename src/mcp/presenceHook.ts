/**
 * Presence for agents on the hosted MCP server (docs/agent-presence-plan.md,
 * phase 1b). The hosted server cannot read the agent's checkout, so the
 * Claude Code plugin runs this after each file edit instead: one heartbeat
 * from the edited file's checkout, throttled through a state file in the
 * git directory, and, when another live agent changes the same files or the
 * base branch changed them, a short note the model reads right after the
 * edit. It never fails or blocks the edit: every problem ends it quietly.
 */
import { dirname, isAbsolute, join } from "node:path";
import type { CodePanelClient } from "@codepanel/client/client";
import { sendHeartbeat } from "@codepanel/client/presenceClient";
import { collectGitState, type GitRunner, type GitState } from "./presenceGit";
import {
	connectedRepo,
	isFinalRefusal,
	KEEPALIVE_MS,
	type PeersBlock,
	peersBlock,
	presenceEnabled,
	RECHECK_REPO_MS,
} from "./presencePeers";

/** A changed checkout is reported at most this often, so a burst of edits is one request. */
export const MIN_INTERVAL_MS = 15_000;
/** After a final refusal (no scope, a revoked token) the hook waits this long before trying again. */
export const REFUSED_PAUSE_MS = 60 * 60_000;
/** Sessions not heard from for this long are dropped from the state file. */
const FORGET_SESSION_MS = 24 * 60 * 60_000;
const STATE_FILE = "codepanel-presence.json";
const AGENT = "claude-code";
const MAX_SESSION_KEY_CHARS = 80;
const FILES_PER_OVERLAP = 10;
const STOP_EVENT = "Stop";

/** The part of Claude Code's PostToolUse input the hook reads. */
export interface HookInput {
	session_id?: unknown;
	cwd?: unknown;
	hook_event_name?: unknown;
	tool_input?: { file_path?: unknown; notebook_path?: unknown } | null;
}

interface SessionState {
	/** The checkout state last sent; empty after a failed attempt, so the next due run sends again. */
	fingerprint: string;
	/** The last attempt, sent or failed: the throttle counts from it. */
	sentAt: number;
	/** The overlap last told to the agent, so the same note is not repeated on every edit. */
	told?: string;
	/** A final refusal, per session since sessions in one checkout may use different tokens. */
	refusedAt?: number;
}

/**
 * Kept in the checkout's git directory, outside the working tree, so it never
 * shows as a changed file. Read and rewritten without a lock: two hooks
 * finishing at once can drop one's update, which costs a repeated heartbeat
 * or note, never a lost edit, so throttling is best-effort by design.
 */
export interface HookState {
	repo?: { remote: string; name: string };
	repoMissing?: { remote: string; at: number };
	sessions: Record<string, SessionState>;
}

export interface HookDeps {
	env: Record<string, string | undefined>;
	now: () => number;
	runner: (dir: string) => GitRunner;
	/** A signed-in client, or undefined without CODEPANEL_TOKEN or a saved `codepanel login`. */
	client: () => Promise<CodePanelClient | undefined>;
	readState: (path: string) => Promise<HookState | undefined>;
	writeState: (path: string, state: HookState) => Promise<void>;
}

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** The folder of the edited file, so a file in another checkout is reported from that checkout. */
function checkoutDir(input: HookInput): string | undefined {
	const file = text(input.tool_input?.file_path) ?? text(input.tool_input?.notebook_path);
	if (file && isAbsolute(file)) return dirname(file);
	return text(input.cwd);
}

const fingerprint = (s: GitState) => JSON.stringify([s.repo, s.branch, s.headSha, s.files]);

/**
 * Whether this run may skip git entirely: paused after a refusal, or inside
 * the minimum interval. At the end of a turn (Stop) the interval does not
 * apply, so the last edit of a burst is still reported.
 */
function resting(session: SessionState | undefined, now: number, turnEnded: boolean): boolean {
	if (!session) return false;
	if (session.refusedAt !== undefined && now - session.refusedAt < REFUSED_PAUSE_MS) return true;
	return !turnEnded && now - session.sentAt < MIN_INTERVAL_MS;
}

/** Past the minimum interval: send when the checkout changed, or to stay live. */
function due(session: SessionState | undefined, print: string, now: number): boolean {
	return !session || session.fingerprint !== print || now - session.sentAt >= KEEPALIVE_MS;
}

async function resolveRepo(
	hook: HookState,
	remote: string,
	client: CodePanelClient,
	now: number,
): Promise<string | undefined> {
	if (hook.repo?.remote === remote) return hook.repo.name;
	if (hook.repoMissing?.remote === remote && now - hook.repoMissing.at < RECHECK_REPO_MS) {
		return undefined;
	}
	const name = await connectedRepo(client, remote);
	hook.repo = name ? { remote, name } : undefined;
	hook.repoMissing = name ? undefined : { remote, at: now };
	return name;
}

function forgetOld(hook: HookState, now: number): void {
	for (const [key, session] of Object.entries(hook.sessions)) {
		if (now - session.sentAt > FORGET_SESSION_MS) delete hook.sessions[key];
	}
}

/** Longest path put in the note. */
const MAX_PATH_CHARS = 120;
/** Letters, digits, spaces and path punctuation; anything else (newlines, backticks, bidi controls) becomes `_`. */
const PATH_UNSAFE = /[^\p{L}\p{N}._/@+ -]/gu;

const pathLabel = (value: string) =>
	`\`${value.slice(0, MAX_PATH_CHARS).replace(PATH_UNSAFE, "_")}\``;

const filesText = (files: string[], count: number) =>
	`${files.slice(0, FILES_PER_OVERLAP).map(pathLabel).join(", ")}${count > FILES_PER_OVERLAP ? ` (+${count - FILES_PER_OVERLAP} more)` : ""}`;

/**
 * The note for the model. It quotes nothing another agent wrote: a peer is
 * named by its server id, and the files are ones this checkout changes too,
 * so the agent reads the peer's name, branch and intent in list_peers, as
 * data, rather than in its context unasked. Phase 1's server note follows
 * the same rule.
 */
export function formatPeersContext(block: PeersBlock): string {
	const lines = [`CodePanel presence in ${block.repo}:`];
	for (const o of block.overlaps) {
		lines.push(
			`- Another live agent (list_peers id ${pathLabel(o.with)}) changes files you change: ${filesText(o.files, o.fileCount)}`,
		);
	}
	if (block.baseDrift) {
		const d = block.baseDrift;
		lines.push(
			`- ${d.ref} changed files you change since your branch left it: ${filesText(d.files, d.fileCount)}`,
		);
	}
	if (block.overlaps.length > 0) {
		lines.push(
			"Before you change those files further, call list_peers for that agent's branch and read it or its pull request, or split the work.",
		);
	}
	return lines.join("\n");
}

const toldKey = (block: PeersBlock) =>
	JSON.stringify([block.overlaps.map((o) => [o.with, o.files]), block.baseDrift?.files ?? []]);

/** One run of the hook: the note to add to the model's context, if any. Never throws. */
export async function runPresenceHook(
	input: HookInput,
	deps: HookDeps,
): Promise<string | undefined> {
	try {
		return await heartbeatOnce(input, deps);
	} catch {
		return undefined;
	}
}

async function gitDir(run: GitRunner): Promise<string | undefined> {
	try {
		return (await run(["rev-parse", "--absolute-git-dir"])).trim() || undefined;
	} catch {
		return undefined;
	}
}

async function heartbeatOnce(input: HookInput, deps: HookDeps): Promise<string | undefined> {
	const sessionKey = text(input.session_id)?.slice(0, MAX_SESSION_KEY_CHARS);
	const dir = checkoutDir(input);
	if (!presenceEnabled(deps.env) || !sessionKey || !dir) return undefined;
	const run = deps.runner(dir);
	const git = await gitDir(run);
	if (!git) return undefined;
	const statePath = join(git, STATE_FILE);
	const now = deps.now();
	const hook = (await deps.readState(statePath)) ?? { sessions: {} };
	const session = hook.sessions[sessionKey];
	// Stop knows only the session's starting folder: it reports only a session already
	// reporting from this checkout, so a read-only session or one editing elsewhere adds no row.
	const turnEnded = input.hook_event_name === STOP_EVENT;
	if (turnEnded && !session) return undefined;
	// The cheap checks first, so most edits cost one git call and a file read.
	// Stop carries no tool output to add a note to, so it only reports.
	if (resting(session, now, turnEnded)) return undefined;
	const client = await deps.client();
	if (!client) return undefined;
	const state = await collectGitState(run);
	if (!state) return undefined;
	const print = fingerprint(state);
	if (!due(session, print, now)) return undefined;
	let note: string | undefined;
	try {
		const repo = await resolveRepo(hook, state.repo, client, now);
		if (!repo) return undefined;
		const view = await sendHeartbeat(client, {
			repo,
			sessionKey,
			agent: AGENT,
			branch: state.branch,
			headSha: state.headSha,
			worktree: state.worktree,
			files: state.files,
			filesTruncated: state.filesTruncated || undefined,
		});
		const block = peersBlock(view, state);
		const told = turnEnded ? session?.told : block ? toldKey(block) : undefined;
		if (block && !turnEnded && told !== session?.told) note = formatPeersContext(block);
		hook.sessions[sessionKey] = { fingerprint: print, sentAt: now, told };
	} catch (error) {
		// Throttled like a send: a server outage gets one try per interval, not one per edit.
		hook.sessions[sessionKey] = {
			fingerprint: "",
			sentAt: now,
			told: session?.told,
			...(isFinalRefusal(error) ? { refusedAt: now } : {}),
		};
	} finally {
		forgetOld(hook, now);
		// A state file that cannot be written costs only throttling, never the note.
		await deps.writeState(statePath, hook).catch(() => undefined);
	}
	return note;
}
