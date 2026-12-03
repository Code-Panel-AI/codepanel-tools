#!/usr/bin/env bun
/**
 * CodePanel MCP server.
 *
 * Lets a coding assistant set up and operate CodePanel: connect repositories,
 * edit the review panel, check which provider keys work, trigger a review,
 * follow its session, and read or dismiss findings. Every tool is a call to
 * the token-authenticated /api/v1; see docs/api-and-agents.md.
 *
 * Credentials come from the environment, else from `codepanel login`:
 *   CODEPANEL_URL    a deployment other than https://codepanel.ai, the default
 *   CODEPANEL_TOKEN  an API token from CodePanel Settings → API tokens (cpk_…);
 *                    personal, not a repository CI token
 * Run `bun apps/cli/codepanel.ts login` once and neither variable is needed.
 *
 * Give the token only the scopes the assistant needs: `read` to look,
 * `reviews:write` to trigger reviews and dismiss findings, `repos:write` and
 * `panel:write` for setup, `budget:write` to change the monthly limits,
 * `agents:write` to change coding agents, `tasks:write` to queue and cancel tasks.
 *
 * While it runs it reports this checkout's branch and changed files to
 * CodePanel every minute, so agents in the same repository see each other
 * (list_peers). CODEPANEL_PRESENCE=off turns that off.
 *
 * Example client config (Claude Code):
 *   claude mcp add codepanel -e CODEPANEL_URL=... -e CODEPANEL_TOKEN=... -- bun apps/mcp/server.ts
 */
import { randomUUID } from "node:crypto";
import { CodePanelClient } from "@codepanel/client/client";
import { loadConfig } from "@codepanel/client/loadConfig";
import { localRunnerPort } from "@codepanel/client/localRunner";
import { PRESENCE_TOOLS } from "@codepanel/mcp-tools/presenceTools";
import { resolveMcpProfile, toolsForProfile } from "@codepanel/mcp-tools/profiles";
import { SERVER_INFO, SERVER_INSTRUCTIONS } from "@codepanel/mcp-tools/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { exitWhenClosed } from "./lifecycle";
import { PresenceReporter } from "./presence";
import { gitRunner } from "./presenceGit";
import { registerTools } from "./register";

const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });

let client: CodePanelClient;
try {
	// The MCP client names itself when it connects, so the name is read per request.
	const caller = () => ({
		client: server.server.getClientVersion()?.name,
		pluginVersion: SERVER_INFO.version,
		surface: "mcp" as const,
	});
	client = new CodePanelClient({ ...(await loadConfig()), caller });
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}

// Tells CodePanel which branch and files this session works on, from git (docs/agent-presence-plan.md).
const presence = new PresenceReporter({
	client,
	run: gitRunner(process.cwd()),
	sessionKey: randomUUID(),
	agentName: () => server.server.getClientVersion()?.name,
	env: process.env,
});
const PRESENCE_TOOL_NAMES = new Set(PRESENCE_TOOLS.map((t) => t.name));

let profile: ReturnType<typeof resolveMcpProfile>;
try {
	profile = resolveMcpProfile(process.argv.slice(2), process.env);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}

registerTools(server, client, {
	prepare: (tool, args) => presence.localDefaults(tool, args),
	// The presence tools already answer with the whole view.
	decorate: (tool) => (PRESENCE_TOOL_NAMES.has(tool) ? undefined : presence.decorate),
	localRunner: localRunnerPort(),
	tools: toolsForProfile(profile),
});

// The transport closes itself on a bad frame; with no client left the process has nothing to do.
server.server.onclose = () => process.exit(0);
await server.connect(new StdioServerTransport());
presence.start();
exitWhenClosed(process.stdin, () => server.close(), process.exit);
