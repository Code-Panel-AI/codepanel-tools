import { describe, expect, test } from "bun:test";
import { fakeClient, fakeGit, json, VIEW } from "../mcp/presenceFakes";
import { parseArgs } from "./args";
import { executePresence, formatPresence } from "./presenceCommand";
import { UsageError } from "./usageError";

describe("codepanel presence", () => {
	test("parses its flags", () => {
		expect(
			parseArgs(["presence", "--intent", "Rename ladder", "--agent", "codex"]).command,
		).toEqual({
			kind: "presence",
			intent: "Rename ladder",
			agent: "codex",
			sessionKey: undefined,
		});
		expect(() => parseArgs(["presence", "extra"])).toThrow(UsageError);
	});

	test("sends the checkout's state with the intent and an agent:branch:folder key", async () => {
		const { client, bodies } = fakeClient(json(VIEW));
		const result = await executePresence(
			{ kind: "presence", intent: "Rename ladder" },
			client,
			fakeGit(),
		);
		expect(bodies[0]).toMatchObject({
			repo: "Acme/App",
			sessionKey: "cli:feature:repo-wt",
			agent: "cli",
			branch: "feature",
			intent: "Rename ladder",
			files: ["src/a.ts", "src/b.ts", "src/new.ts"],
		});
		const text = formatPresence(result);
		expect(text).toContain("Overlap with codex on other: src/a.ts");
		expect(text).toContain("origin/main changed files you also change");
		expect(text).toContain("nextAction: coordinate");
	});

	test("an explicit --session-key wins", async () => {
		const { client, bodies } = fakeClient(json(VIEW));
		await executePresence({ kind: "presence", sessionKey: "mine" }, client, fakeGit());
		expect(bodies[0]?.sessionKey).toBe("mine");
	});

	test("refuses outside a GitHub checkout and for a repository not connected", async () => {
		const { client } = fakeClient(json(VIEW), []);
		await expect(executePresence({ kind: "presence" }, client, fakeGit())).rejects.toThrow(
			"acme/app is not connected",
		);
		await expect(
			executePresence({ kind: "presence" }, client, fakeGit({ "remote get-url origin": null })),
		).rejects.toThrow("inside a git checkout");
	});
});
