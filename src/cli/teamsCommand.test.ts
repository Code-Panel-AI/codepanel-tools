import { describe, expect, test } from "bun:test";
import { parseArgs } from "./args";

const parse = (...argv: string[]) => parseArgs(argv).command;

describe("codepanel teams and keys order", () => {
	test("create reads members, rules as JSON, the caps and --default", () => {
		const rules = '[{"match":"work","work":"tests","agentId":"a2"}]';
		expect(
			parse(
				"teams",
				"create",
				"--name",
				"Core",
				"--orchestrator",
				"a1",
				"--members",
				"a2,a3",
				"--rules",
				rules,
				"--run-usd",
				"5",
				"--default",
			),
		).toEqual({
			kind: "teams.create",
			fields: {
				name: "Core",
				orchestratorId: "a1",
				memberIds: ["a2", "a3"],
				delegation: [{ match: "work", work: "tests", agentId: "a2" }],
				maxDepth: undefined,
				maxRunning: undefined,
				maxSubtasks: undefined,
				runUsd: 5,
				repo: undefined,
				isDefault: true,
			},
		});
	});

	test("update with --repo none clears the repository; bad rules or numbers are usage errors", () => {
		expect(parse("teams", "update", "t1", "--repo", "none")).toMatchObject({
			kind: "teams.update",
			teamId: "t1",
			fields: { repo: null },
		});
		expect(() => parse("teams", "update", "t1", "--rules", "{}")).toThrow("JSON array");
		expect(() => parse("teams", "update", "t1", "--max-depth", "two")).toThrow("a number");
		expect(() => parse("teams", "rename", "t1")).toThrow("expected teams");
	});

	test("keys order takes the shared orders and on|off, and nothing that looks like a key", () => {
		expect(
			parse("keys", "order", "openai", "--order", "fallback_first", "--fallback", "off"),
		).toEqual({
			kind: "keys.order",
			provider: "openai",
			keyOrder: "fallback_first",
			fallbackEnabled: false,
		});
		expect(() => parse("keys", "order", "openai", "--order", "second")).toThrow("primary_first");
		expect(() => parse("keys", "order")).toThrow("provider");
		expect(parse("keys")).toEqual({ kind: "keys" });
	});
});
