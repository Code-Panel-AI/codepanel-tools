/**
 * What every presence reporter shares (docs/agent-presence-plan.md): the
 * local MCP server's heartbeat, the `codepanel presence` CLI command and the
 * plugin's edit hook. Finding the connected repository a checkout's remote
 * names, telling a final refusal from a retryable one, and turning the
 * server's view plus the checkout's git state into what the agent is told.
 */
import type { PresenceView } from "@codepanel/client/apiTypes";
import { type CodePanelClient, CodePanelError } from "@codepanel/client/client";
import type { GitState } from "./presenceGit";

export const PRESENCE_ENV = "CODEPANEL_PRESENCE";
/** A heartbeat is sent at least this often while nothing changes, inside the server's 10-minute window. */
export const KEEPALIVE_MS = 4 * 60_000;
/** How long an unconnected repository waits before it is checked again. */
export const RECHECK_REPO_MS = 10 * 60_000;
const BASE_FILES_SHOWN = 20;
const TOO_MANY_REQUESTS = 429;

/**
 * A refusal retrying will not change (no scope, a bad token, input the
 * server rejects): any 4xx but a rate limit. Server and network errors are
 * retried later.
 */
export function isFinalRefusal(error: unknown): boolean {
	return (
		error instanceof CodePanelError &&
		error.status >= 400 &&
		error.status < 500 &&
		error.status !== TOO_MANY_REQUESTS
	);
}

/** False when CODEPANEL_PRESENCE turns presence off. */
export function presenceEnabled(env: Record<string, string | undefined>): boolean {
	return !["off", "0", "false"].includes((env[PRESENCE_ENV] ?? "").trim().toLowerCase());
}

/** The connected repository `remote` (owner/name from git) names, matched without case, else undefined. */
export async function connectedRepo(
	client: CodePanelClient,
	remote: string,
): Promise<string | undefined> {
	const wanted = remote.toLowerCase();
	const repos = await client.listRepos();
	return repos.find((r) => r.isActive && r.githubFullName.toLowerCase() === wanted)?.githubFullName;
}

export interface PeersBlock {
	repo: string;
	nextAction: PresenceView["nextAction"];
	note: string;
	peerCount: number;
	overlaps: PresenceView["overlaps"];
	/** Files the base branch changed since you branched that you change too: a likely merge conflict. */
	baseDrift?: { ref: string; fileCount: number; files: string[]; note: string };
}

/** What to tell the agent, or undefined when nothing needs its attention. */
export function peersBlock(view: PresenceView, state: GitState): PeersBlock | undefined {
	if (state.repo.toLowerCase() !== view.repo.toLowerCase()) return undefined;
	const mine = new Set(state.files);
	const drift = state.baseChanged.filter((file) => mine.has(file));
	if (view.overlaps.length === 0 && drift.length === 0) return undefined;
	return {
		repo: view.repo,
		nextAction: view.nextAction,
		note: view.note,
		peerCount: view.peers.length,
		overlaps: view.overlaps,
		...(drift.length > 0
			? {
					baseDrift: {
						ref: state.baseRef,
						fileCount: drift.length,
						files: drift.slice(0, BASE_FILES_SHOWN),
						note: `${state.baseRef} changed files you also change since your branch left it (as of your last fetch): expect a merge conflict there.`,
					},
				}
			: {}),
	};
}
