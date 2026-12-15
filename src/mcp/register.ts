/**
 * Every tool on an MCP SDK server: the stdio server (server.ts) and the
 * conformance tests, which connect an in-process client to the same server.
 */

import type { CodePanelClient } from "@codepanel/client/client";
import { stdioWaitCap } from "@codepanel/client/waitMessages";
import { toolArgs } from "@codepanel/mcp-tools/args";
import type { LocalRunnerPort, ToolDef } from "@codepanel/mcp-tools/define";
import { ALWAYS_LOAD, CORE_REVIEW_TOOLS } from "@codepanel/mcp-tools/profiles";
import { runTool } from "@codepanel/mcp-tools/run";
import { toolAnnotations } from "@codepanel/mcp-tools/shared";
import { listingDescription } from "@codepanel/mcp-tools/toolHelp";
import { ALL_TOOLS, withAgentName } from "@codepanel/mcp-tools/tools";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { progressReporter } from "./progress";

/** What the stdio server adds around each call: its presence session (presence.ts). */
export interface LocalHooks {
	/** Fills in arguments the local session knows, such as its session key. */
	prepare(tool: string, args: Record<string, unknown>): Record<string, unknown>;
	/** Adds to a successful result, or undefined to leave this tool's results alone. */
	decorate(tool: string): ((result: unknown) => unknown) | undefined;
	/** This machine's runner, for the run tools. */
	localRunner?: LocalRunnerPort;
	/** Optional subset of tools to register (e.g. from `toolsForProfile`). Defaults to `ALL_TOOLS`. */
	tools?: readonly ToolDef[];
}

export function registerTools(
	server: McpServer,
	client: CodePanelClient,
	local?: LocalHooks,
): void {
	for (const def of local?.tools ?? ALL_TOOLS) {
		server.registerTool(
			def.name,
			{
				title: def.title,
				description: listingDescription(def),
				// Strict: the SDK refuses an undeclared key by name, with the closest declared one, instead of dropping it.
				inputSchema: toolArgs(def),
				...(def.output ? { outputSchema: def.output } : {}),
				annotations: toolAnnotations(def),
				...(CORE_REVIEW_TOOLS.has(def.name) ? { _meta: ALWAYS_LOAD } : {}),
			},
			(args: Record<string, unknown>, extra) => {
				const clientName = server.server.getClientVersion()?.name;
				const named = withAgentName(def, args, clientName);
				return runTool(def, client, local ? local.prepare(def.name, named) : named, {
					signal: extra.signal,
					progress: progressReporter(extra),
					maxWaitMs: stdioWaitCap(clientName),
					decorate: local?.decorate(def.name),
					localRunner: local?.localRunner,
				});
			},
		);
	}
}
