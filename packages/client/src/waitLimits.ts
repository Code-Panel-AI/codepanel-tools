/*
 * Kept apart from waitMessages.ts, whose client types reach Convex's, so the
 * API Worker can read the cap (convex/lib/reviewTiming.ts) without them.
 */

/**
 * How long one MCP tool call may block. It depends on the client, since each
 * cuts a call off on its own and then reads it as an opaque "operation timed
 * out" instead of CodePanel's "timeout, call again":
 *
 * - Claude Code, connected to the server itself, allows hours a call and cuts
 *   one only after minutes with no output (code.claude.com/docs/en/mcp, "Time
 *   limits on MCP tool calls"): LONG_TOOL_WAIT_CAP_MS.
 * - A Claude connector (claude.ai, Desktop, and Claude Code through it) has a
 *   hard 240 seconds a call (claude.com/docs/connectors/building):
 *   CONNECTOR_WAIT_CAP_MS.
 * - Any other client may be built on the MCP SDK, which gives up at 60
 *   seconds, and the server cannot tell: TOOL_WAIT_CAP_MS.
 *
 * Past TOOL_WAIT_CAP_MS the hosted server answers over an event stream
 * (packages/mcp-tools/src/remoteStream.ts), so the first byte goes out at once
 * and no proxy or client timer ends a silent request.
 */
export const TOOL_WAIT_CAP_MS = 45 * 1000;

/** A Claude connector's cap: its 240-second limit less room for the last poll and the answer. */
export const CONNECTOR_WAIT_CAP_MS = 210 * 1000;

/** Claude Code's cap: longer than a review round usually runs. */
export const LONG_TOOL_WAIT_CAP_MS = 8 * 60 * 1000;

/** How often a streamed call writes: well inside every idle limit it crosses. */
export const STREAM_HEARTBEAT_MS = 15 * 1000;

/** The User-Agent a Claude connector sends from Anthropic's servers. */
const CONNECTOR_AGENT = /^claude-user\b/i;
/** Claude Code, as it names itself in clientInfo or in its User-Agent. */
const CLAUDE_CODE = /^claude-code(?![\w-])/i;

/**
 * How long one call from this client may block, by the names it gives itself.
 * Anyone can send those names, so a long cap is not a trust decision: each
 * held wait costs a Worker request and its polling, which the per-call rate
 * limit and the hosted server's per-instance bound on long waits limit.
 */
export function waitCapFor(client: { name?: string; userAgent?: string }): number {
	if (client.userAgent && CONNECTOR_AGENT.test(client.userAgent)) return CONNECTOR_WAIT_CAP_MS;
	const isClaudeCode = [client.name, client.userAgent].some((n) => n && CLAUDE_CODE.test(n));
	return isClaudeCode ? LONG_TOOL_WAIT_CAP_MS : TOOL_WAIT_CAP_MS;
}

/** How long one stdio tool call may block for this MCP client. */
export function stdioWaitCap(clientName: string | undefined): number {
	return waitCapFor({ name: clientName });
}
