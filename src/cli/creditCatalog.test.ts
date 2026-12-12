import { expect, test } from "bun:test";
import { formatKeys } from "./setupFormat";

test("keys distinguishes listed credit models from an unconfigured personal key", () => {
	const row = {
		provider: "sample", name: "Sample", configured: false, status: null,
		lastValidatedAt: null, lastError: null, modelCount: 0, consoleUrl: "",
		fallback: null, platform: null, health: null,
	};
	expect(formatKeys([row])).not.toContain("Credit catalog");
	expect(formatKeys([{ ...row, creditCatalog: { models: 5, lowCost: 2 } }])).toContain(
		"not configured  · Credit catalog: 5 models (2 low cost)",
	);
});
