import { describe, expect, test } from "bun:test";
import type { CodePanelClient } from "../../client/src/client";
import { FINDING_TOOLS } from "./findingTools";

// Closing a finding takes it off the merge gate, so only a deferral may do it.
const rate = FINDING_TOOLS.find((def) => def.name === "rate_finding");

function fake() {
	const calls: string[] = [];
	const answer = (name: string) => async () => {
		calls.push(name);
		return { ok: true, steer: "next" };
	};
	const client = {
		dismissFinding: answer("close"),
		rate: answer("rate"),
		rateMany: answer("rateMany"),
	} as unknown as CodePanelClient;
	const run = async (args: Record<string, unknown>) => {
		await rate?.run(client, { repo: "o/r", pr: 1, ...args } as never);
	};
	return { calls, run };
}

describe("rate_finding close", () => {
	test("closes one deferred finding, and only when asked", async () => {
		const { calls, run } = fake();
		await run({ ref: "F1", reason: "deferred", close: true });
		await run({ ref: "F1", reason: "deferred" });
		await run({ ratings: [{ ref: "F1", reason: "deferred" }], close: false });
		expect(calls).toEqual(["close", "rate", "rateMany"]);
	});

	test.each([
		{ ref: "F1", reason: "false_positive", close: true },
		{ ref: "F1", reason: "deferred", rating: "down", close: true },
		{ ref: "review", reason: "deferred", close: true },
		{ ratings: [{ ref: "F1", reason: "deferred" }], close: true },
	])("refuses %o without writing", async (args) => {
		const { calls, run } = fake();
		await expect(run(args)).rejects.toThrow();
		expect(calls).toEqual([]);
	});
});
