/**
 * `codepanel route <owner/repo>`: what a task on that repository routes to
 * now and why (GET /api/v1/autopilot/route, as the MCP get_route_preview tool
 * and the desktop app's model picker): the team's member a worker subtask
 * goes to, the step up on a failed check, each agent's record there and the
 * models no agent runs yet, with a cost range for a task there.
 */
import type { RoutePreview } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type RouteCommand = { kind: "route"; repo: string };

const PERCENT = 100;

export function parseRoute(rest: string[]): RouteCommand {
	const [repo, ...extra] = rest;
	if (!repo) throw new UsageError("route needs a repository: codepanel route owner/name");
	noExtra(extra);
	return { kind: "route", repo };
}

export function executeRoute(command: RouteCommand, client: CodePanelClient): Promise<unknown> {
	return client.request<RoutePreview>("GET", "/autopilot/route", { repo: command.repo });
}

type Agent = RoutePreview["agents"][number];
type Estimate = Agent["estimate"];

const USD_DECIMALS = 4;
const usdText = (usd: number) => `$${usd.toFixed(USD_DECIMALS)}`;
const rangeText = (e: Estimate) =>
	e === null ? "no estimate" : `${usdText(e.lowUsd)}-${usdText(e.highUsd)} a task here`;

function recordLine(agent: Agent): string {
	const r = agent.record;
	if (r === null) return "no record here";
	if (r === "unread") return "record not read";
	const solved = r.tasks > 0 ? `${Math.round((r.changes / r.tasks) * PERCENT)}%` : "–";
	const usd = r.usdPerChange.value === null ? "–" : usdText(r.usdPerChange.value);
	return `solved ${solved} of ${r.tasks}, ${usd} per solved task`;
}

function autoLine(preview: RoutePreview): string {
	const name = (id: string | undefined) => preview.agents.find((a) => a.id === id)?.name ?? "–";
	const { auto } = preview;
	if (auto.kind === "none") return "Auto: no agent or team to route to.";
	if (auto.kind === "agent")
		return `Auto: no team serves ${preview.repo}; ${name(auto.agentId)} works it alone.`;
	if (auto.pick === null) return `Auto: ${auto.teamName} has no members to route to.`;
	const next = auto.next ? `; on a failed check, ${name(auto.next.agentId)}` : "";
	return `Auto: ${auto.teamName} routes a worker subtask to ${name(auto.pick.agentId)} (${auto.pick.reason}: ${auto.pick.note})${next}.`;
}

export function formatRoute(result: unknown): string {
	const preview = result as RoutePreview;
	const agents = preview.agents.map(
		(a) =>
			`${a.name} (${a.provider}/${a.modelId}, ${a.harness}): ${a.unavailable ? `cannot run: ${a.unavailable}` : `${recordLine(a)}; ${rangeText(a.estimate)}`}`,
	);
	const down = preview.platformDown.map((d) => `${d.note}.`);
	const models =
		preview.models.length > 0
			? [`${preview.models.length} more models reachable with no agent on them.`]
			: [];
	return [autoLine(preview), ...down, ...agents, ...models].join("\n");
}
