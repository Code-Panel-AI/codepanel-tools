/**
 * `codepanel presence [--intent text] [--agent name] [--session-key key]`:
 * one presence heartbeat from the checkout the command runs in (POST
 * /api/v1/presence), for an agent whose MCP server cannot read its checkout.
 * It reads the repository, branch and changed files from git like the local
 * MCP server does, and prints the other live agents and the files you both
 * change.
 */
import type { PresenceView } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { sendHeartbeat } from "@codepanel/client/presenceClient";
import { derivedSessionKey } from "@codepanel/mcp-tools/presenceTools";
import { collectGitState, type GitRunner, gitRunner } from "../mcp/presenceGit";
import { connectedRepo, type PeersBlock, peersBlock } from "../mcp/presencePeers";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type PresenceCommand = {
	kind: "presence";
	intent?: string;
	agent?: string;
	sessionKey?: string;
};

export interface PresenceResult {
	view: PresenceView;
	/** Overlaps and base-branch drift, when either needs the agent's attention. */
	attention?: PeersBlock;
}

interface FlagReader {
	flag(name: string): string | undefined;
}

const DEFAULT_AGENT = "cli";

export function parsePresence(positionals: string[], r: FlagReader): PresenceCommand {
	noExtra(positionals);
	return {
		kind: "presence",
		intent: r.flag("intent"),
		agent: r.flag("agent"),
		sessionKey: r.flag("session-key"),
	};
}

export async function executePresence(
	command: PresenceCommand,
	client: CodePanelClient,
	run: GitRunner = gitRunner(process.cwd()),
): Promise<PresenceResult> {
	const state = await collectGitState(run);
	if (!state) {
		throw new UsageError("run codepanel presence inside a git checkout whose origin is on GitHub");
	}
	const repo = await connectedRepo(client, state.repo);
	if (!repo) throw new UsageError(`${state.repo} is not connected to CodePanel`);
	const agent = command.agent ?? DEFAULT_AGENT;
	const view = await sendHeartbeat(client, {
		repo,
		sessionKey: command.sessionKey ?? derivedSessionKey(agent, state.branch, state.worktree),
		agent,
		branch: state.branch,
		headSha: state.headSha,
		worktree: state.worktree,
		files: state.files,
		filesTruncated: state.filesTruncated || undefined,
		intent: command.intent,
	});
	return { view, attention: peersBlock(view, state) };
}

export function formatPresence({ view, attention }: PresenceResult): string {
	const lines = [
		`${view.repo}: you are ${view.you?.sessionKey ?? "not found"}, ${view.peers.length} other live agent(s).`,
		...view.peers.map(
			(p) =>
				`  ${p.agent}${p.branch ? ` on ${p.branch}` : ""}: ${p.fileCount} file(s), seen ${p.secondsSinceSeen}s ago${p.intent ? ` (intent: ${p.intent})` : ""}`,
		),
		...view.overlaps.map(
			(o) => `Overlap with ${o.agent}${o.branch ? ` on ${o.branch}` : ""}: ${o.files.join(", ")}`,
		),
	];
	if (attention?.baseDrift) {
		lines.push(`${attention.baseDrift.note} ${attention.baseDrift.files.join(", ")}`);
	}
	lines.push(`nextAction: ${view.nextAction}. ${view.note}`);
	return lines.join("\n");
}
