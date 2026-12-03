import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { closestName, toolArgs, unknownToolMessage, withoutCallerKey } from "./args";

const def = { input: { repo: z.string(), pr: z.number(), status: z.string().optional() } };

describe("toolArgs", () => {
	test("keeps declared keys", () => {
		expect(toolArgs(def).parse({ repo: "a/b", pr: 1 })).toEqual({ repo: "a/b", pr: 1 });
	});

	test("refuses an undeclared key with the closest declared one and the accepted list", () => {
		const result = toolArgs(def).safeParse({ repo: "a/b", pr: 1, staus: "open" });
		expect(result.success).toBe(false);
		expect(z.prettifyError(result.error as z.ZodError)).toContain(
			'Unrecognized key: "staus" (did you mean "status"?). Accepted: repo, pr, status',
		);
	});

	test("names a key with no close match plainly", () => {
		const result = toolArgs(def).safeParse({ repo: "a/b", pr: 1, verbose: true });
		expect(z.prettifyError(result.error as z.ZodError)).toContain('Unrecognized key: "verbose".');
	});
});

describe("closestName", () => {
	test("finds a near miss, ignoring case, and nothing for a far one", () => {
		expect(closestName("pullRequest", ["pr", "repo"])).toBeUndefined();
		expect(closestName("Repo", ["pr", "repo"])).toBe("repo");
		expect(closestName("get_reveiw", ["get_review", "get_run"])).toBe("get_review");
	});
});

describe("unknownToolMessage", () => {
	const listed = ["get_review", "list_findings"];
	const everywhere = [...listed, "get_spend"];

	test("suggests a listed tool, else says where an unlisted one is", () => {
		expect(unknownToolMessage("get_reveiw", listed, everywhere)).toBe(
			"Unknown tool: get_reveiw. Did you mean get_review?",
		);
		expect(unknownToolMessage("get_spend", listed, everywhere)).toContain(
			"get_spend is not on this server",
		);
		expect(unknownToolMessage("frobnicate", listed, everywhere)).toBe(
			"Unknown tool: frobnicate. tools/list names the tools this server has.",
		);
	});
});

describe("refusal edges", () => {
	test("a tool with no arguments says so; many keys are counted past five", () => {
		const none = toolArgs({ input: {} }).safeParse({ foo: 1 });
		expect(z.prettifyError(none.error as z.ZodError)).toContain("This tool takes no arguments.");
		const many = toolArgs(def).safeParse({
			repo: "a/b",
			pr: 1,
			a: 1,
			b: 2,
			c: 3,
			d: 4,
			e: 5,
			f: 6,
			g: 7,
		});
		expect(z.prettifyError(many.error as z.ZodError)).toContain("and 2 more.");
	});

	test("a local-only tool says where it is even when a listed name is close", () => {
		expect(unknownToolMessage("get_run", ["get_run_diff"], ["get_run_diff", "get_run"])).toContain(
			"get_run is not on this server",
		);
	});

	test("short or very long names get no suggestion", () => {
		expect(closestName("ab", ["pr", "id"])).toBeUndefined();
		expect(closestName("x".repeat(500), ["repo"])).toBeUndefined();
	});
});

describe("withoutCallerKey", () => {
	test("drops agent only where the tool does not declare it", () => {
		expect(withoutCallerKey(def, { repo: "a/b", agent: "x" })).toEqual({ repo: "a/b" });
		const named = { input: { ...def.input, agent: z.string().optional() } };
		expect(withoutCallerKey(named, { repo: "a/b", agent: "x" })).toEqual({
			repo: "a/b",
			agent: "x",
		});
		expect(withoutCallerKey(def, { repo: "a/b", agnet: "x" })).toEqual({ repo: "a/b", agnet: "x" });
	});
});
