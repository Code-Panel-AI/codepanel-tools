import { expect, test } from "bun:test";
import { z } from "zod";
import type { CodePanelClient } from "../../client/src/client";
import { ALL_TOOLS } from "./tools";

const task = { id: "task-1", title: "Trace", repo: "a/b", status: "queued", runCount: 0,
	usd: 0, activeMs: 0, createdAt: 0, startedAt: null, endedAt: null };
const taskUrl = "https://example.test/t/task-1";
const report = { state: "done", summary: "Found it", runId: "2", prNumber: null, nextAction: "Done", verification: "passed" };

async function call(name: string, request: (method: string, path: string) => unknown) {
	const def = ALL_TOOLS.find((t) => t.name === name);
	if (!def?.output) throw new Error(name);
	const client = { request, siteOrigin: "https://example.test" } as unknown as CodePanelClient;
	let clock = 0;
	const args = name === "delegate_task" ? { title: "Trace", repo: "a/b", prompt: "Trace" } : { taskId: task.id };
	return z.object(def.output).parse(await def.run(client, args, {
		now: () => clock, sleep: async (ms: number) => { clock += ms; },
	}));
}

test("delegate, wait past a retry and return to a verified task", async () => {
	expect(await call("delegate_task", () => ({ task }))).toMatchObject({
		taskUrl, nextAction: expect.stringContaining("wait_for_task"),
	});
	const states = ["failed", "queued", "succeeded"];
	const read = () => ({ task: { ...task, status: states.shift() ?? "succeeded", report }, runs: [] });
	expect(await call("wait_for_task", read)).toMatchObject({ status: "ended", taskUrl, report, task: { status: "succeeded" } });
	expect(await call("get_task", read)).toMatchObject({ taskUrl, task: { report } });
	expect(await call("list_handoffs", () => ({ handoffs: [task] }))).toMatchObject({ handoffs: [{ taskUrl }] });
});

test("an owner question stops the wait immediately", async () => {
	const result = await call("wait_for_task", () => ({ task: { ...task, status: "needs_you" }, runs: [] }));
	expect(result).toMatchObject({ status: "needs_you", taskUrl, waitedMs: 0 });
});
