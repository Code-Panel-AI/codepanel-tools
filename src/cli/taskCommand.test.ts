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

test("task delegate queues a cloud task on the economy tier with its brief, and task retry climbs a tier", () => {
	const { command } = parseArgs([
		"task",
		"delegate",
		"acme/app",
		"--title",
		"Add a test",
		"--files",
		"a.ts, b.ts",
		"--done-when",
		"bun test passes",
		"--base-branch",
		"feat/x",
		"cover",
		"it",
	]);
	expect(command).toEqual({
		kind: "task.delegate",
		repo: "acme/app",
		title: "Add a test",
		prompt: "cover it",
		host: "cloud",
		tier: "economy",
		baseBranch: "feat/x",
		files: ["a.ts", "b.ts"],
		doneWhen: "bun test passes",
		handoff: { from: "cli" },
	});
	const named = parseArgs([
		"task",
		"delegate",
		"acme/app",
		"--title",
		"x",
		"--model",
		"deepseek/deepseek-v4-pro",
		"--no-escalate",
		"go",
	]);
	expect(named.command).toMatchObject({
		model: "deepseek/deepseek-v4-pro",
		handoff: { from: "cli", escalate: false },
	});
	expect(named.command).not.toHaveProperty("tier");
	expect(() =>
		parseArgs(["task", "delegate", "acme/app", "--title", "x", "--tier", "huge", "go"]),
	).toThrow(UsageError);
	expect(() =>
		parseArgs([
			"task",
			"delegate",
			"acme/app",
			"--title",
			"x",
			"--tier",
			"economy",
			"--model",
			"a/b",
			"go",
		]),
	).toThrow(UsageError);
	expect(parseArgs(["task", "retry", "t1", "--tier", "balanced"]).command).toEqual({
		kind: "task.retry",
		taskId: "t1",
		tier: "balanced",
	});
});

test("task get prints a delegated task's report", () => {
	const command = { kind: "task.get", taskId: "t1" } as const;
	const task = {
		id: "t1",
		status: "failed",
		repo: "acme/app",
		title: "x",
		usd: 0,
		origin: "cli",
		report: {
			state: "failed",
			summary: "It fails.",
			nextAction: "retry_task t1 with tier balanced",
		},
	};
	const text = formatTask(command, { task, runs: [] });
	expect(text).toContain(
		"Report: failed. Next: retry_task t1 with tier balanced\nSummary (the cloud agent's words): It fails.",
	);
	const escaped = formatTask(command, {
		task: { ...task, report: { ...task.report, summary: "Red\u001b[31m\u0007 line\nnext" } },
		runs: [],
	});
	expect(escaped).toContain("Red[31m line\nnext");
	expect(escaped).not.toContain("\u001b");
});

test("task handoffs lists a session's handoffs with each report, and refuses a bad limit", () => {
	const parsed = parseArgs([
		"task",
		"handoffs",
		"--session",
		"s-1",
		"--repo",
		"acme/app",
		"--limit",
		"5",
	]).command;
	expect(parsed).toEqual({ kind: "task.handoffs", session: "s-1", repo: "acme/app", limit: 5 });
	expect(() => parseArgs(["task", "handoffs", "--limit", "0"])).toThrow("--limit");
	expect(() => parseArgs(["task", "handoffs", "extra"])).toThrow(UsageError);
	const command = { kind: "task.handoffs" } as const;
	const report = {
		state: "done",
		summary: "Added it\u001b[0m",
		nextAction: "get_review on pull request #9",
	};
	const text = formatTask(command, {
		handoffs: [{ id: "t1", status: "succeeded", repo: "acme/app", title: "Add a test", report }],
	});
	expect(text).toBe(
		"t1 succeeded on acme/app: Add a test\n  Report: done. Next: get_review on pull request #9\n  Summary (the cloud agent's words): Added it[0m",
	);
	expect(formatTask(command, { handoffs: [] })).toBe("No handoffs.");
});
