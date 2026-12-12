/**
 * `codepanel peers`: every agent live on the account by repository (GET
 * /api/v1/fleet/live), sessions and cloud or runner runs, with each pair
 * that changes the same files.
 *
 * `codepanel presence [--intent text] [--agent name] [--session-key key]`:
 * one presence heartbeat from the checkout the command runs in (POST
 * /api/v1/presence), for an agent whose MCP server cannot read its checkout.
 * It reads the repository, branch and changed files from git like the local
 * MCP server does, and prints the other live agents and the files you both
 * change.
 */
import type {
	FleetLive,
	PresencePeer,
	PresenceView,
	ProjectActivity,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { listLiveAgents, listProjects, sendHeartbeat } from "@codepanel/client/presenceClient";
import { derivedSessionKey } from "@codepanel/mcp-tools/presenceTools";
import { collectGitState, type GitRunner, gitRunner } from "../mcp/presenceGit";
import { connectedRepo, type PeersBlock, peersBlock } from "../mcp/presencePeers";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type PresenceCommand = {
	kind: "presence";
	/** `codepanel peers`: list the account's live agents, sending no heartbeat. */
	list?: true;
	projects?: true;
	search?: string;
	host?: string;
	repo?: string;
	intent?: string;
	agent?: string;
	sessionKey?: string;
};

export type PresenceResult =
	| {
			view: PresenceView;
			/** Overlaps and base-branch drift, when either needs the agent's attention. */
			attention?: PeersBlock;
	  }
	| ProjectActivity
	| { live: FleetLive };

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

export function parsePeers(positionals: string[], r: FlagReader): PresenceCommand {
	noExtra(positionals);
	const repo = r.flag("repo");
	return {
		kind: "presence",
		list: true,
		search: r.flag("search"),
		host: r.flag("host"),
		agent: r.flag("agent"),
		repo: repo ? repoArg(repo) : undefined,
	};
}

export async function executePresence(
	command: PresenceCommand,
	client: CodePanelClient,
	run: GitRunner = gitRunner(process.cwd()),
): Promise<PresenceResult> {
	if (command.projects) return listProjects(client);
	if (command.list)
		return {
			live: await listLiveAgents(client, command.repo, {
				agent: command.agent,
				host: command.host,
				search: command.search,
			}),
		};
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

const HOST_LABEL = { session: "session", cloud: "cloud run", runner: "runner run" } as const;

/** Seconds as the largest whole unit: a run can have been seen days ago, a session only minutes. */
function seenAgo(seconds: number): string {
	const units: [number, string][] = [
		[86_400, "d"],
		[3_600, "h"],
		[60, "m"],
	];
	const [size, unit] = units.find(([n]) => seconds >= n) ?? [1, "s"];
	return `${Math.floor(seconds / size)}${unit} ago`;
}

function peerLine(p: PresencePeer): string {
	const where = `${HOST_LABEL[p.host]} · ${p.id}${p.branch ? ` on ${p.branch}` : ""}`;
	const what = [p.ticket ? `ticket ${p.ticket}` : null, p.intent ? `intent: ${p.intent}` : null]
		.filter(Boolean)
		.join(", ");
	return `  ${p.agent} (${where}): ${p.fileCount} file(s), seen ${seenAgo(p.secondsSinceSeen)}${what ? ` (${what})` : ""}`;
}

function formatLive(live: FleetLive): string {
	if (!live.repos.length && !live.truncated && !live.searchLimited)
		return live.filtered ? "No matching live agents." : "No agents reporting here.";
	const lines = [
		`${live.agents}${live.totalAgents == null ? "" : ` of ${live.totalAgents}`} live agent(s), ${live.overlapCount} overlap(s).`,
	];
	for (const r of live.repos) {
		lines.push(`${r.repo}:`, ...r.peers.map(peerLine));
		if (r.overlappingIds)
			lines.push(
				`  Showing ${r.overlaps.length} of ${r.overlapCount} overlaps. Narrow the search for details.`,
			);
		for (const o of r.overlaps)
			lines.push(
				`  Overlap: ${o.a.agent} (${o.a.id}) and ${o.b.agent} (${o.b.id}) both change ${o.files.join(", ")}`,
			);
	}
	if (live.searchLimited)
		lines.push("Searched the latest 1,024 sessions and 1,024 runs. Narrow by project.");
	if (live.truncated)
		lines.push("Partial activity. Narrow by project to check for additional overlaps.");
	lines.push(`nextAction: ${live.nextAction}.`);
	return lines.join("\n");
}

export function formatPresence(result: PresenceResult): string {
	if ("projects" in result)
		return (
			result.projects
				.map(
					(p) =>
						`${p.fullName}  ${p.sessions} sessions  ${p.cloud} cloud  ${p.runner} local  ${p.openPrs} open PRs`,
				)
				.join("\n") || "No connected projects."
		);
	if ("live" in result) return formatLive(result.live);
	const { view, attention } = result;
	const lines = [
		`${view.repo}: you are ${view.you?.sessionKey ?? "not found"}, ${view.peers.length} other live agent(s).`,
		...view.peers.map(peerLine),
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
