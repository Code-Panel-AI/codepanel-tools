/*
 * Kept apart from waitMessages.ts, whose client types reach Convex's, so the
 * API Worker can read the cap (convex/lib/reviewTiming.ts) without them.
 */

/**
 * The longest one MCP tool call may block, on the remote server (/mcp) and
 * the stdio one alike. Clients built on the MCP SDK give up after 60 seconds
 * (CLIENT_TOOL_TIMEOUT_MS in convex/lib/reviewTiming.ts, whose test keeps
 * this cap under it), and progress notifications reset that clock only when
 * the client opted in (resetTimeoutOnProgress), which the server cannot see.
 * A call cancelled there reads as an opaque "operation timed out" instead of
 * CodePanel's "timeout, call again". The headroom covers the round trip and a
 * last poll that starts just before the cap. Tool descriptions interpolate
 * it; the prose in src/content/docs/pages/agents.md, mcp-server.md and
 * docs/roadmap.md does not.
 */
export const TOOL_WAIT_CAP_MS = 45 * 1000;

/**
 * Clients that let one tool call run for minutes, so a wait may block until
 * the review is done instead of returning every TOOL_WAIT_CAP_MS for the
 * agent to call again. Claude Code allows about 28 hours a call and cuts one
 * only after a stretch with no output: 30 minutes over stdio, 5 over HTTP
 * (code.claude.com/docs/en/mcp, "Time limits on MCP tool calls"). So the
 * stdio server sends a progress notification on every poll, and the remote
 * one answers over an event stream with a progress notification every
 * STREAM_HEARTBEAT_MS (packages/mcp-tools/src/remoteStream.ts). Every other
 * client keeps the short cap, since an MCP SDK client gives up at 60 seconds
 * unless it opted in to resetting on progress, which the server cannot see.
 * Names as clients give them in clientInfo, which the stdio server trusts
 * since it runs on the agent's own machine; the remote one goes by the OAuth
 * client id instead (LONG_WAIT_OAUTH_CLIENTS in remoteStream.ts).
 */
export const LONG_WAIT_CLIENTS: ReadonlySet<string> = new Set(["claude-code"]);

/**
 * The longest one call blocks for a client in LONG_WAIT_CLIENTS: longer than
 * a review round usually runs, and under the 10-minute action limit that ends
 * a remote call with no answer (reviewTiming.test.ts).
 */
export const LONG_TOOL_WAIT_CAP_MS = 8 * 60 * 1000;

/** How often a streamed remote call sends progress: well inside every idle limit it crosses (reviewTiming.test.ts). */
export const STREAM_HEARTBEAT_MS = 15 * 1000;

/** Whether any of the names a call carries is a client in LONG_WAIT_CLIENTS. */
export function isLongWaitClient(...names: (string | undefined)[]): boolean {
	return names.some((name) => name !== undefined && LONG_WAIT_CLIENTS.has(name));
}

/** How long one stdio tool call may block for this MCP client. */
export function stdioWaitCap(clientName: string | undefined): number {
	return isLongWaitClient(clientName) ? LONG_TOOL_WAIT_CAP_MS : TOOL_WAIT_CAP_MS;
}
