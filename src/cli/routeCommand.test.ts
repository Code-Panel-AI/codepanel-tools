import { describe, expect, test } from "bun:test";
import type { RoutePreview } from "@codepanel/client/apiTypes";
import { formatRoute } from "./routeCommand";

const facts = {
	pricing: "flat" as const,
	inputUsd: 1,
	outputUsd: 2,
	cacheReadUsd: null,
	contextTokens: 100_000,
	thinking: false,
};

function agent(name: string, unavailable: string | null): RoutePreview["agents"][number] {
	return {
		id: name as RoutePreview["agents"][number]["id"],
		name,
		role: "worker",
		harness: "codepanel",
		provider: "xai",
		providerName: "xAI (Grok)",
		modelId: "grok-4",
		modelName: "grok-4",
		source: "credits",
		facts,
		record: null,
		estimate: null,
		unavailable,
	};
}

describe("codepanel route", () => {
	test("says which CodePanel key is dead, and that an agent behind it cannot run", () => {
		const note =
			"CodePanel's xAI (Grok) key has expired; add your own key in Settings to use these models";
		const preview = {
			repoId: "r",
			repo: "acme/app",
			auto: { kind: "none" },
			agents: [agent("Grok", note), agent("Other", null)],
			models: [],
			teams: [],
			platformDown: [
				{ provider: "xai", providerName: "xAI (Grok)", status: "expired", at: 1, note },
			],
			sampleRuns: 0,
			recordDays: 90,
		} as unknown as RoutePreview;
		const lines = formatRoute(preview).split("\n");
		expect(lines[1]).toBe(`${note}.`);
		expect(lines[2]).toBe(`Grok (xai/grok-4, codepanel): cannot run: ${note}`);
		expect(lines[3]).toBe("Other (xai/grok-4, codepanel): no record here; no estimate");
	});
});
