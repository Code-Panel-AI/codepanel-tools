/**
 * Agent presence on /api/v1 (/presence), shared by the MCP server's own
 * heartbeat and its list_peers and report_activity tools. Kept beside
 * client.ts rather than in it, on the same request.
 */
import type { FleetLive, PresenceView, ProjectActivity } from "./apiTypes";
import { type CodePanelClient, CodePanelError } from "./client";

export interface HeartbeatArgs {
	repo: string;
	sessionKey: string;
	agent?: string;
	model?: string;
	branch?: string;
	headSha?: string;
	worktree?: string;
	files?: string[];
	filesTruncated?: boolean;
	intent?: string;
}

export interface ListPeersArgs {
	repo: string;
	sessionKey?: string;
	filesPerPeer?: number;
}

export async function listProjects(c: CodePanelClient) {
	try {
		return await c.request<ProjectActivity>("GET", "/fleet/projects", {});
	} catch (error) {
		if (error instanceof CodePanelError && error.status === 404)
			throw new Error("This server cannot list project activity. Update the server and retry.", {
				cause: error,
			});
		throw error;
	}
}
export const sendHeartbeat = (c: CodePanelClient, args: HeartbeatArgs) =>
	c.request<PresenceView>("POST", "/presence", { ...args });
export const listPeers = (c: CodePanelClient, args: ListPeersArgs) =>
	c.request<PresenceView>("GET", "/presence", { ...args });
export async function listLiveAgents(
	c: CodePanelClient,
	repo?: string,
	filters: {
		status?: FleetLive["status"];
		order?: FleetLive["order"];
		names?: "omit";
		agent?: string;
		host?: string;
		search?: string;
	} = {},
) {
	const live = await c.request<FleetLive>("GET", "/fleet/live", { repo, ...filters });
	if (filters.status && live.status !== filters.status)
		throw new Error("This server cannot filter waiting runs. Update the server and retry.");
	if (filters.order && live.order !== filters.order)
		throw new Error("This server cannot order live agents. Update the server or omit order.");
	if ((filters.agent || filters.host || filters.search?.trim()) && !live.filtered)
		throw new Error("This server cannot filter live agents. Update the server and retry.");
	return live;
}
