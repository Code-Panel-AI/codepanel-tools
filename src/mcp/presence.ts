/**
 * The local MCP server's presence heartbeat (docs/agent-presence-plan.md).
 * Every minute it reads the checkout's git state and, when it changed or a
 * few minutes have passed, tells CodePanel which branch and files this
 * session is working on. The answer, the other live agents and the files
 * you both change, is kept and added as `peers` to the next tool result when
 * there is an overlap, so an agent learns of a collision in the output it
 * already reads. The heartbeat never delays or fails a tool call.
 */
import type { PresenceView } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { sendHeartbeat } from "@codepanel/client/presenceClient";
import { LIST_PEERS_TOOL, REPORT_ACTIVITY_TOOL } from "@codepanel/mcp-tools/presenceTools";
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

export { type PeersBlock, PRESENCE_ENV, presenceEnabled } from "./presencePeers";

const TICK_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 5_000;
/** A view older than the server's live window says nothing about now. */
const VIEW_MAX_AGE_MS = 10 * 60_000;

export interface PresenceOptions {
	client: CodePanelClient;
	run: GitRunner;
	sessionKey: string;
	agentName: () => string | undefined;
	now?: () => number;
	env?: Record<string, string | undefined>;
}

const fingerprint = (s: GitState) => JSON.stringify([s.repo, s.branch, s.headSha, s.files]);

export class PresenceReporter {
	private stopped: boolean;
	private inFlight = false;
	private lastSent?: { fingerprint: string; at: number };
	private view?: { value: PresenceView; at: number };
	private state?: GitState;
	/** The repository as CodePanel spells it; a remote URL's case may differ. */
	private repo?: { remote: string; name: string };
	/** When the remote was last found not connected, so it is not asked again every minute. */
	private repoMissing?: { remote: string; at: number };
	private timer?: ReturnType<typeof setInterval>;
	private readonly now: () => number;

	constructor(private readonly options: PresenceOptions) {
		this.now = options.now ?? Date.now;
		this.stopped = !presenceEnabled(options.env ?? {});
	}

	start(): void {
		if (this.stopped) return;
		void this.tick();
		this.timer = setInterval(() => void this.tick(), TICK_MS);
		this.timer.unref?.();
	}

	stop(): void {
		this.stopped = true;
		if (this.timer) clearInterval(this.timer);
	}

	/** One heartbeat if due. Never throws. */
	async tick(): Promise<void> {
		if (this.stopped || this.inFlight) return;
		this.inFlight = true;
		try {
			// Undefined also after a git timeout, so this tick is skipped rather than presence stopped.
			const state = await collectGitState(this.options.run);
			if (!state) return;
			this.state = state;
			const repo = await this.resolveRepo(state.repo);
			if (!repo) return;
			const print = fingerprint(state);
			const due =
				!this.lastSent ||
				this.lastSent.fingerprint !== print ||
				this.now() - this.lastSent.at >= KEEPALIVE_MS;
			if (!due) return;
			const value = await sendHeartbeat(
				this.options.client.withSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS)),
				{
					repo,
					sessionKey: this.options.sessionKey,
					agent: this.options.agentName(),
					branch: state.branch,
					headSha: state.headSha,
					worktree: state.worktree,
					files: state.files,
					filesTruncated: state.filesTruncated || undefined,
				},
			);
			this.view = { value, at: this.now() };
			this.lastSent = { fingerprint: print, at: this.now() };
		} catch (error) {
			if (isFinalRefusal(error)) this.stop();
		} finally {
			this.inFlight = false;
		}
	}

	/**
	 * The connected repository the checkout's remote names, matched without
	 * case. One not connected is asked about again after RECHECK_REPO_MS, so
	 * connecting it later takes effect without a restart.
	 */
	private async resolveRepo(remote: string): Promise<string | undefined> {
		// Re-resolved when origin changes under a running server.
		if (this.repo?.remote === remote) return this.repo.name;
		const missing = this.repoMissing;
		if (missing?.remote === remote && this.now() - missing.at < RECHECK_REPO_MS) {
			return undefined;
		}
		const name = await connectedRepo(
			this.options.client.withSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS)),
			remote,
		);
		this.repo = name ? { remote, name } : undefined;
		this.repoMissing = name ? undefined : { remote, at: this.now() };
		return name;
	}

	/** list_peers and report_activity act on this session unless told otherwise. */
	localDefaults(tool: string, args: Record<string, unknown>): Record<string, unknown> {
		if (tool !== LIST_PEERS_TOOL && tool !== REPORT_ACTIVITY_TOOL) return args;
		if (args.sessionKey !== undefined) return args;
		return { ...args, sessionKey: this.options.sessionKey };
	}

	/** What to tell the agent now, or undefined when nothing needs its attention. */
	peers(): PeersBlock | undefined {
		if (!this.view || !this.state || this.now() - this.view.at > VIEW_MAX_AGE_MS) return undefined;
		return peersBlock(this.view.value, this.state);
	}

	/** Adds `peers` to a tool's object result when there is something to say. */
	readonly decorate = (result: unknown): unknown => {
		const block = this.peers();
		if (!block || typeof result !== "object" || result === null || Array.isArray(result))
			return result;
		// A result with its own peers (the presence tools' view) keeps them.
		if ("peers" in result) return result;
		return { ...result, peers: block };
	};
}
