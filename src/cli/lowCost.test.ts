import { expect, test } from "bun:test";
import { parseArgs } from "./args";
import { formatModels } from "./setupFormat";

test("model comparison is opt-in and distinguishes no matches from no keys", () => {
	expect(parseArgs(["models", "--low-cost", "--json"])).toEqual({
		command: { kind: "models", lowCost: true },
		json: true,
	});
	expect(parseArgs(["models"]).command).toEqual({ kind: "models" });
	expect(formatModels([], true)).toContain("No low-cost");
});

test("direct delegation retains a nested model, retry identity and acceptance check", () => {
	const args = ["task", "delegate", "acme/app", "--title", "Verify", "--model", "vendor/org/model",
		"--no-land", "--idempotency-key", "test-123", "--acceptance-command", "bun test", "Trace"];
	expect(parseArgs(args).command).toMatchObject({
		model: "vendor/org/model", idempotencyKey: "test-123", acceptanceCommand: "bun test", land: false,
	});
});

test("model output distinguishes discovery from agent payment", () => {
	const row = {
		id: "small",
		provider: "example",
		providerName: "Example",
		source: "own_key" as const,
		agentPayment: "credits_first" as const,
		sampleCallUsd: 0.003,
		inputUsdPerMTok: 0.1,
		outputUsdPerMTok: 0.2,
		typicalCallUsd: null,
		tiers: [],
	};
	expect(formatModels([row], true)).toContain("credits_first");
	expect(formatModels([row])).toContain("agent: credits_first");
});
