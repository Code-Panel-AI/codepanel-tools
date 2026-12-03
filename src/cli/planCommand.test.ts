import { describe, expect, test } from "bun:test";
import type { TrackedPlan } from "@codepanel/client/apiTypes";
import { parseArgs } from "./args";
import { formatPlan } from "./planCommand";

const cmd = (line: string) => parseArgs(line.split(" ")).command;

describe("plan commands", () => {
	test("parse lists, one plan, create and step", () => {
		expect(cmd("plans")).toEqual({
			kind: "plans",
			repo: undefined,
			status: undefined,
			subplans: false,
		});
		expect(cmd("plans acme/app --status active --all")).toEqual({
			kind: "plans",
			repo: "acme/app",
			status: "active",
			subplans: true,
		});
		expect(cmd("plan p1")).toEqual({ kind: "plan", planId: "p1" });
		expect(cmd("plan create plan.json")).toEqual({ kind: "plan.create", source: "plan.json" });
		expect(cmd("plan step p1 S3 blocked --reason waiting")).toMatchObject({
			kind: "plan.step",
			planId: "p1",
			step: "S3",
			status: "blocked",
			reason: "waiting",
		});
		expect(() => cmd("plan step p1 S3 finished")).toThrow("one of");
		expect(() => cmd("plans --status open")).toThrow("--status");
		expect(() => cmd("plan")).toThrow("plan id");
		expect(() => cmd("plan create")).toThrow("JSON file");
	});

	test("prints the next action and each step's mark", () => {
		const plan = {
			planId: "p1",
			title: "Ship",
			status: "active",
			repo: "acme/app",
			goal: "Agents keep plans",
			nextAction: {
				action: "start",
				step: "S2",
				steps: [],
				planId: "p1",
				reason: "it is the next pending step",
			},
			steps: [
				{
					ref: "S1",
					title: "Schema",
					status: "done",
					reason: null,
					acceptance: null,
					evidence: "PR 4",
					subplans: [],
				},
				{
					ref: "S2",
					title: "API",
					status: "pending",
					reason: null,
					acceptance: "tested",
					evidence: null,
					subplans: [],
				},
			],
		} as unknown as TrackedPlan;
		const text = formatPlan({ kind: "plan", planId: "p1" }, plan);
		expect(text).toContain("Next: start S2 in p1");
		expect(text).toContain("[x] S1 Schema");
		expect(text).toContain("[ ] S2 API");
		expect(text).toContain("acceptance: tested");
	});
});
