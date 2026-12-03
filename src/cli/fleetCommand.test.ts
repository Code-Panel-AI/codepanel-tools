import { expect, test } from "bun:test";
import type { Swarms, TasksBulked } from "@codepanel/client/apiTypes";
import { parseArgs, UsageError } from "./args";
import { formatFleet } from "./fleetCommand";
import { formatTask } from "./taskCommand";

test("task bulk takes stop or retry and one or more task ids", () => {
	expect(parseArgs(["task", "bulk", "stop", "t1", "t2"]).command).toEqual({
		kind: "task.bulk",
		action: "stop",
		taskIds: ["t1", "t2"],
	});
	expect(parseArgs(["task", "bulk", "pause", "t1"]).command).toMatchObject({ action: "pause" });
	expect(() => parseArgs(["task", "bulk", "nap", "t1"])).toThrow(UsageError);
	expect(() => parseArgs(["task", "bulk", "retry"])).toThrow(UsageError);
});

test("task bulk says how many took and why each other did not", () => {
	const result: TasksBulked = {
		done: 1,
		failed: 1,
		results: [
			{ taskId: "t1", ok: true, error: null },
			{ taskId: "t2", ok: false, error: "This task already succeeded." },
		],
	};
	const command = { kind: "task.bulk" as const, action: "retry" as const, taskIds: ["t1", "t2"] };
	expect(formatTask(command, result)).toBe(
		"1 queued again, 1 refused.\n  t2: This task already succeeded.",
	);
});

test("swarms prints each team run's progress and spend against its cap", () => {
	expect(parseArgs(["swarms"]).command).toEqual({ kind: "swarms" });
	expect(() => parseArgs(["swarms", "extra"])).toThrow(UsageError);
	const swarms = {
		swarms: [
			{
				runId: "r1",
				taskId: "t1",
				title: "Split it",
				team: "Core",
				repo: "acme/app",
				status: "working",
				live: true,
				total: 5,
				merged: 2,
				running: 2,
				failed: 1,
				usd: 3.5,
				capUsd: 20,
				startedAt: 0,
			},
		],
	} as unknown as Swarms;
	expect(formatFleet({ kind: "swarms" }, swarms)).toBe(
		"r1 live      Core: Split it; 2 merged, 2 running, 1 failed of 5; $3.50 of $20.00",
	);
	expect(formatFleet({ kind: "swarms" }, { swarms: [] })).toBe("No team runs yet.");
});
