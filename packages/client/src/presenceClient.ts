/**
 * Agent presence on /api/v1 (/presence), shared by the MCP server's own
 * heartbeat and its list_peers and report_activity tools. Kept beside
 * client.ts rather than in it, on the same request.
 */
import type { PresenceView } from "./apiTypes";
import type { CodePanelClient } from "./client";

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

export const sendHeartbeat = (c: CodePanelClient, args: HeartbeatArgs) =>
	c.request<PresenceView>("POST", "/presence", { ...args });
export const listPeers = (c: CodePanelClient, args: ListPeersArgs) =>
	c.request<PresenceView>("GET", "/presence", { ...args });
