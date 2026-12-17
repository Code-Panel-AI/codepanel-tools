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

import { PRESENCE_LIMITS } from "@codepanel/client/agentLimits";
import { LIVE_ORDERS, LIVE_STATUSES } from "@codepanel/client/agentLiterals";
import type {
	FleetLive,
	PresencePeer,
	PresenceView,
	ProjectActivity,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { agentMix } from "@codepanel/client/liveNames";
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
	status?: FleetLive["status"];
	order?: FleetLive["order"];
	names?: "omit";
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
	const requestedStatus = r.flag("status");
	const status = LIVE_STATUSES.find((value) => value === requestedStatus);
	if (requestedStatus !== undefined && !status)
		throw new UsageError(
			"Use --status waiting, question or permission, or omit it for all live agents.",
		);
	const requested = r.flag("order");
	const order = LIVE_ORDERS.find((value) => value === requested);
	if (requested !== undefined && !order)
		throw new UsageError("Use --order recent, waiting, deadline, longest or quietest.");
	const names = r.flag("names");
	if (names !== undefined && names !== "omit")
		throw new UsageError("Use --names omit or leave --names out.");
	return {
		kind: "presence",
		list: true,
		status,
		order,
		names,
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
				status: command.status,
				order: command.order,
				names: command.names,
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

const HOST_LABEL = { session: "session", cloud: "cloud run", runner: "local run" } as const;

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
	const what = [
		p.status === "waiting" ? "waiting on you" : null,
		p.ticket ? `ticket ${p.ticket}` : null,
		p.intent ? `intent: ${p.intent}` : null,
	]
		.filter(Boolean)
		.join(", ");
	const ask = p.request;
	const detail = ask
		? ` · ${ask.kind} ${ask.interruptId} (until ${new Date(ask.deadlineAt).toISOString()}): ${ask.summary}`
		: "";
	return `  ${p.agent} (${where}): ${p.fileCount} file(s), seen ${seenAgo(p.secondsSinceSeen)}${what ? ` (${what})` : ""}${detail}`.replace(
		/[\p{Cc}\p{Zl}\p{Zp}]/gu,
		" ",
	);
}

function projectCounts(repo: FleetLive["repos"][number]) {
	const { top, other } = repo.agentMix ?? agentMix(repo.peers);
	const parts = top.map(({ agent, count }) => `${agent} (${count})`);
	if (other) parts.push(`Other (${other})`);
	return `  Shown agents: ${parts.join(" · ")}`.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
}

function emptyLive(status: FleetLive["status"]) {
	if (status === "permission") return "No matching open permission requests.";
	if (status === "question") return "No matching open questions.";
	return status ? "No matching runs waiting on you." : "No matching live agents.";
}

function formatLive(live: FleetLive): string {
	if (!live.repos.length && !live.truncated && !live.searchLimited && !live.totalAgents)
		return live.filtered ? emptyLive(live.status) : "No agents reporting here.";
	const lines: string[] = [];
	if (!live.agents && live.filtered && !live.searchLimited) {
		lines.push(emptyLive(live.status));
	} else {
		lines.push(
			`${live.agents}${live.totalAgents == null || live.totalAgents === live.agents ? "" : ` of ${live.totalAgents}`} live agent(s), ${live.overlapCount} overlap(s).`,
		);
		if (live.status === "question") lines.push("Only runs with open questions.");
		else if (live.status === "permission") lines.push("Only runs with open permission requests.");
		else if (live.status) lines.push("Only runs waiting on you.");
		else if (live.order === "waiting") lines.push("Runs waiting on you first by project.");
		if (live.order === "deadline") lines.push("Earliest matching request first by project.");
		if (live.order === "longest") lines.push("Longest running first by project.");
		if (live.order === "quietest") lines.push("Least recent report first by project.");
	}
	if (live.sourceTotals) {
		const { cloud, runner, session } = live.sourceTotals;
		lines.push(`Before filters: ${cloud} cloud · ${runner} local · ${session} external`);
	}
	if (live.agentTotals?.length) {
		const names = live.agentTotals.map(({ agent, count }) => `${agent} (${count})`);
		lines.push(`Agents before filters: ${names.join(" · ")}`);
		if (live.agentTotalsLimited)
			lines.push(`Top ${PRESENCE_LIMITS.liveNames} names shown. Narrow by project or use --agent.`);
	}
	for (const r of live.repos) {
		const waiting = r.peers.filter((peer) => peer.status === "waiting").length;
		lines.push(
			waiting ? `${r.repo} · ${waiting} waiting on you:` : `${r.repo}:`,
			projectCounts(r),
			...r.peers.map((p) =>
				live.order === "longest"
					? `${peerLine(p)} · started ${new Date(p.startedAt).toISOString()}`
					: peerLine(p),
			),
		);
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
		lines.push(
			`Searched up to ${PRESENCE_LIMITS.searchWindow.toLocaleString("en-US")} sessions and as many runs after filters. Narrow by project, source or agent.`,
		);
	if (live.truncated)
		lines.push(
			"Partial activity. Waiting counts cover shown runs. Narrow by project to check for more runs and overlaps.",
		);
	lines.push(`nextAction: ${live.nextAction}.`);
	return lines.join("\n");
}

export function formatPresence(result: PresenceResult): string {
	if ("projects" in result)
		return (
			result.projects
				.map(
					(p) =>
						`${p.fullName}  ${p.sessions} sessions  ${p.cloud} cloud  ${p.runner} local  ${p.openPrs} open PRs${p.blockedPrs === undefined ? "" : ` (${p.blockedPrs} blocked)`}`,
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
