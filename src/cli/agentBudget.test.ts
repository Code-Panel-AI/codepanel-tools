import { expect, test } from "bun:test";
import { parseArgs } from "./args";

test("changing an agent limit preserves the parent cap unless explicitly cleared", () => {
	const set = ["budget", "set", "--repo", "acme/web", "--agent-cap"];
	const change = (amount: string, ...rest: string[]) =>
		parseArgs([...set, amount, ...rest]).command;
	expect(change("12.50")).toMatchObject({ agentCapUsd: 12.5, capUsd: undefined });
	expect(change("none")).toMatchObject({ agentCapUsd: null, capUsd: undefined });
	expect(change("none", "--cap", "none")).toMatchObject({ agentCapUsd: null, capUsd: null });
	expect(() => change("0")).toThrow();
	expect(() => parseArgs(["budget", "set", "--agent-cap", "20"])).toThrow();
});
