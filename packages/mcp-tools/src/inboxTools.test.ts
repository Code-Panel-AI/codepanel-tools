import { expect, test } from "bun:test";
import type { CodePanelClient } from "../../client/src/client";
import type { ToolContext, ToolDef } from "./define";
import { INBOX_TOOLS } from "./inboxTools";

const def = INBOX_TOOLS.find((d) => d.name === "wait_for_inbox") as ToolDef;

const STATS = {
	running: 0,
	queued: 0,
	waiting: 0,
	succeededToday: 0,
	counted: true,
	mergeRate: null,
	mergeSample: 0,
	spentTodayUsd: 0,
	dayCapUsd: 10,
};

test("wait_for_inbox reads GET /inbox, defaults known to none and holds the wait to the host's cap", async () => {
	const paths: string[] = [];
	const client = {
		request: async (method: string, path: string) => {
			paths.push(`${method} ${path}`);
			return { items: [], cut: false, stats: STATS };
		},
	} as unknown as CodePanelClient;
	let t = 0;
	const slept: number[] = [];
	const progress: string[] = [];
	const context: ToolContext = {
		maxWaitMs: 5_000,
		now: () => t,
		sleep: async (ms: number) => {
			slept.push(ms);
			t += ms;
		},
		progress: (m: string) => progress.push(m),
	} as ToolContext;
	const result = (await def.run(client, { timeoutSeconds: 600 }, context)) as {
		status: string;
		known: string[];
		waitedMs: number;
	};
	expect(result.status).toBe("timeout");
	expect(result.known).toEqual([]);
	// Capped at 5s, not the 600 asked: sleeps of 2s and 3s, the last cut to the deadline.
	expect(slept).toEqual([2_000, 3_000]);
	expect(paths).toEqual(["GET /inbox", "GET /inbox", "GET /inbox"]);
	expect(progress[0]).toBe("0 waiting, none new");
});
