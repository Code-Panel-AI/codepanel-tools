import { expect, test } from "bun:test";
import { CodePanelClient } from "@codepanel/client/client";
import { parseArgs, UsageError } from "./args";
import { executeTask, formatTask } from "./taskCommand";

test("task start takes a repo, the coding agent, a title and the prompt", () => {
	const { command } = parseArgs([
		"task",
		"start",
		"acme/app",
		"--coding-agent",
		"a1",
		"--title",
		"Fix",
		"make",
		"it",
		"work",
	]);
	expect(command).toEqual({
		kind: "task.start",
		repo: "acme/app",
		codingAgentId: "a1",
		title: "Fix",
		prompt: "make it work",
	});
});

test("task get and stop take one task id", () => {
	expect(parseArgs(["task", "get", "t1"]).command).toEqual({ kind: "task.get", taskId: "t1" });
	expect(parseArgs(["task", "stop", "t1"]).command).toEqual({ kind: "task.stop", taskId: "t1" });
	// With neither --coding-agent nor --team, the server picks the repository's team or the default.
	expect(
		parseArgs(["task", "start", "acme/app", "--team", "t9", "--title", "x", "go"]).command,
	).toMatchObject({ teamId: "t9", codingAgentId: undefined });
	expect(() => parseArgs(["task", "start", "acme/app", "--title", "x"])).toThrow(UsageError);
	expect(() => parseArgs(["task", "run"])).toThrow(UsageError);
});

test("task start queues through /api/v1 and wakes a local runner", async () => {
	const calls: { url: string; body: unknown }[] = [];
	const task = { id: "t1", repo: "acme/app", title: "Fix", status: "queued" };
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
		return new Response(JSON.stringify({ task }), {
			headers: { "Content-Type": "application/json" },
		});
	}) as unknown as typeof fetch;
	const client = new CodePanelClient({
		url: "https://x.convex.site",
		token: `cpk_${"a".repeat(40)}`,
		fetch: fetchImpl,
	});
	const command = {
		kind: "task.start",
		repo: "acme/app",
		codingAgentId: "a1",
		title: "Fix",
		prompt: "go",
	} as const;
	const result = await executeTask(command, client, async () => true);
	expect(calls[0]).toEqual({
		url: "https://x.convex.site/api/v1/tasks",
		body: { repo: "acme/app", codingAgentId: "a1", title: "Fix", prompt: "go" },
	});
	expect(formatTask(command, result)).toContain(
		"A local runner on this machine was told to claim it.",
	);
});

test("task get says what started the task, and nothing for one from before origins", () => {
	const command = { kind: "task.get", taskId: "t1" } as const;
	const task = { id: "t1", status: "queued", repo: "acme/app", title: "Fix", usd: 0 };
	const from = formatTask(command, { task: { ...task, origin: "mcp" }, runs: [] });
	expect(from).toBe("t1 queued on acme/app: Fix ($0, 0 runs, from mcp)");
	const older = formatTask(command, { task: { ...task, origin: null }, runs: [] });
	expect(older).toBe("t1 queued on acme/app: Fix ($0, 0 runs)");
});

test("task get shows a cost under a cent as <$0.01, not $0.00", () => {
	const command = { kind: "task.get", taskId: "t1" } as const;
	const task = { id: "t1", status: "succeeded", repo: "acme/app", title: "Fix", usd: 0.0042 };
	expect(formatTask(command, { task, runs: [] })).toContain("(<$0.01, 0 runs)");
});
