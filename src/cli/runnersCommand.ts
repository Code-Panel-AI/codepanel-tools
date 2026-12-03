/**
 * `codepanel runners`: the account's local runners, one per machine, with
 * whether each is checking in and the repositories it has a checkout for
 * (GET /api/v1/tasks/runners, as the MCP list_runners tool).
 */
import type { RunnerList } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";

export type RunnersCommand = { kind: "runners" };

const SECOND_MS = 1_000;
const MINUTE_S = 60;
const HOUR_S = 3_600;
const DAY_S = 86_400;

/** How long ago, in the largest whole unit. */
function ago(at: number, now: number): string {
	const s = Math.max(0, Math.floor((now - at) / SECOND_MS));
	if (s >= DAY_S) return `${Math.floor(s / DAY_S)}d ago`;
	if (s >= HOUR_S) return `${Math.floor(s / HOUR_S)}h ago`;
	if (s >= MINUTE_S) return `${Math.floor(s / MINUTE_S)}m ago`;
	return `${s}s ago`;
}

export function parseRunners(positionals: string[]): RunnersCommand {
	noExtra(positionals);
	return { kind: "runners" };
}

export function executeRunners(_command: RunnersCommand, client: CodePanelClient) {
	return client.request<RunnerList>("GET", "/tasks/runners");
}

export function formatRunners(result: unknown, now: number = Date.now()): string {
	const { runners } = result as RunnerList;
	if (runners.length === 0) {
		return "No runner has registered for this account. Connect one in the desktop app's Settings → Runners.";
	}
	return runners
		.map((r) => {
			const seen = r.lastSeenAt === null ? "never checked in" : `seen ${ago(r.lastSeenAt, now)}`;
			const checkouts = r.checkouts?.length ? r.checkouts.join(", ") : "no checkouts named";
			const id = r.runnerId ?? "no id";
			return `${r.name ?? "unnamed"} (${id}) ${r.state}, ${seen}: ${checkouts}`;
		})
		.join("\n");
}
