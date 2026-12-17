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

export type FleetCommand = {
	kind: "swarms";
	repo?: string;
	search?: string;
	state?: string;
	limit?: string;
	cursor?: string;
};

/** `positionals` are what follows `swarms`. */
export function parseSwarms(
	positionals: string[],
	r: { flag(name: string): string | undefined },
): FleetCommand {
	noExtra(positionals);
	return {
		kind: "swarms",
		repo: r.flag("repo"),
		search: r.flag("search"),
		state: r.flag("state"),
		limit: r.flag("limit"),
		cursor: r.flag("cursor"),
	};
}

export function executeFleet(command: FleetCommand, client: CodePanelClient): Promise<unknown> {
	const { repo, search, state, limit, cursor } = command;
	return client.request<Swarms>("GET", "/fleet/swarms", { repo, search, state, limit, cursor });
}

type Swarm = Swarms["swarms"][number];

function swarmLine(s: Swarm): string {
	const state = s.status;
	const progress = `${s.merged} merged, ${s.running} running, ${s.failed} failed of ${s.total}`;
	const spend = `${formatSpend(s.usd)} of ${formatSpend(s.capUsd)}`;
	return `${s.runId} ${state.padEnd(9)} ${s.team} · ${s.repo ?? "No project"} · ${s.title} · ${progress} · ${spend}`;
}

export function formatFleet(_command: FleetCommand, result: unknown): string {
	const { swarms, nextCursor } = result as Swarms;
	if (!swarms.length) return "No matching team runs.";
	const lines = swarms.map(swarmLine);
	if (nextCursor) lines.push(`More team runs with the same filters and --cursor ${nextCursor}`);
	return lines.join("\n");
}
