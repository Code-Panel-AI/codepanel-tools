import { describe, expect, test } from "bun:test";
import type { RunDetail } from "@codepanel/client/apiTypes";
import { formatRun } from "./runCommand";

const SEEN = Date.UTC(2026, 10, 19, 12, 0);

function detail(
	endedAt: number | null,
	state: RunDetail["runner"]["state"],
	agents: unknown[] = [],
): RunDetail {
	return {
		run: { id: "r1", status: "working", outcome: null, endedAt },
		task: { repo: "acme/app", title: "Fix it" },
		waiting: [],
		diff: null,
		agents,
		runner: { state, lastSeenAt: SEEN },
	} as unknown as RunDetail;
}

const get = (d: RunDetail) => formatRun({ kind: "run.get", runId: "r1", detail: false }, d);

describe("codepanel run get", () => {
	test("says when an unfinished run's runner has stopped checking in", () => {
		expect(get(detail(null, "offline"))).toContain(
			"runner offline since 2026-11-19T12:00:00.000Z: start the desktop app",
		);
	});

	test("says nothing of a runner that is up, unknown, or whose run is over", () => {
		for (const d of [detail(null, "online"), detail(null, "unknown"), detail(5, "offline")]) {
			expect(get(d)).not.toContain("runner");
		}
	});

	test("lists a team run's subagents, each review with its verdict, cost and why", () => {
		const note = "a.ts:1 · warning · x";
		const review = { verdict: "blocked", usd: 0.012, findings: 2, blocking: 1, note };
		const agents = [
			{ nodeId: "a#1", provider: "openai", modelId: "gpt-5.4", usd: 0.25, review },
			{ nodeId: "b#1", provider: "deepseek", modelId: "v4", usd: 0.1, review: null },
		];
		expect(
			get(detail(5, "online", agents))
				.split("\n")
				.slice(1),
		).toEqual([
			"  agent a#1 openai/gpt-5.4 $0.25",
			"    review blocked $0.01: a.ts:1 · warning · x",
			"  agent b#1 deepseek/v4 $0.10",
		]);
	});
});
