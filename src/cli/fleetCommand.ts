/**
 * `codepanel swarms` prints the account's team runs (GET /fleet/swarms),
 * live first: each one's team, task title, subtasks merged, running and
 * failed of the total, and spend against the team's cap. The same call as
 * the MCP tool list_swarms (packages/mcp-tools/src/fleetTools.ts).
 */

import type { Swarms } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { formatSpend } from "@codepanel/client/money";
import { noExtra } from "./tokens";

export type FleetCommand = { kind: "swarms" };

/** `positionals` are what follows `swarms`. */
export function parseSwarms(positionals: string[]): FleetCommand {
	noExtra(positionals);
	return { kind: "swarms" };
}

export function executeFleet(_command: FleetCommand, client: CodePanelClient): Promise<unknown> {
	return client.request<Swarms>("GET", "/fleet/swarms");
}

type Swarm = Swarms["swarms"][number];

function swarmLine(s: Swarm): string {
	const state = s.live ? "live" : s.status;
	const progress = `${s.merged} merged, ${s.running} running, ${s.failed} failed of ${s.total}`;
	const spend = `${formatSpend(s.usd)} of ${formatSpend(s.capUsd)}`;
	return `${s.runId} ${state.padEnd(9)} ${s.team}: ${s.title}; ${progress}; ${spend}`;
}

export function formatFleet(_command: FleetCommand, result: unknown): string {
	const { swarms } = result as Swarms;
	return swarms.length === 0 ? "No team runs yet." : swarms.map(swarmLine).join("\n");
}
