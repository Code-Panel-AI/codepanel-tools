import { expect, test } from "bun:test";
import { parseArgs, UsageError } from "./args";
import { formatRules } from "./rulesCommand";

test("rules create takes the trigger and its flags; --repo all is every repository", () => {
	expect(
		parseArgs([
			"rules",
			"create",
			"pr_stalled",
			"--idle-minutes",
			"30",
			"--repo",
			"acme/app,acme/web",
			"--worker",
			"auto",
			"--task-usd",
			"1.5",
		]).command,
	).toEqual({
		kind: "rules.create",
		trigger: "pr_stalled",
		settings: { idleMinutes: 30, repos: ["acme/app", "acme/web"], worker: "auto", taskUsd: 1.5 },
	});
	expect(parseArgs(["rules", "update", "r1", "--repo", "all"]).command).toEqual({
		kind: "rules.update",
		ruleId: "r1",
		settings: { repos: null },
	});
});

test("enable and disable are one call each; a bad trigger or number is a usage error", () => {
	expect(parseArgs(["rules", "disable", "r1"]).command).toEqual({
		kind: "rules.update",
		ruleId: "r1",
		settings: { enabled: false },
	});
	expect(() => parseArgs(["rules", "create", "nope"])).toThrow(UsageError);
	expect(() => parseArgs(["rules", "create", "ci_failed", "--day-usd", "lots"])).toThrow(
		UsageError,
	);
	expect(() => parseArgs(["rules", "delete"])).toThrow(UsageError);
});

test("the list says when a rule is off and why", () => {
	const rule = {
		id: "r1",
		name: "Fix main",
		enabled: false,
		when: "CI fails on the default branch",
		repos: null,
		worker: "auto",
		workerName: null,
		host: "local",
		taskUsd: 2,
		dayUsd: 10,
		maxConcurrent: 2,
		disabled: { at: 1, by: "auto", reason: "Its last 3 tasks failed." },
	};
	expect(formatRules({ kind: "rules" }, { rules: [rule] })).toBe(
		"off r1 Fix main\n    CI fails on the default branch on all repositories; auto (local); $2/task, $10/day, 2 at once\n    off: Its last 3 tasks failed.",
	);
	expect(formatRules({ kind: "rules" }, { rules: [] })).toContain("codepanel rules create");
});

test("rules create supports --host cloud and rules rotate-secret parses ruleId", () => {
	expect(
		parseArgs(["rules", "create", "webhook", "--host", "cloud", "--repo", "acme/app"]).command,
	).toEqual({
		kind: "rules.create",
		trigger: "webhook",
		settings: { host: "cloud", repos: ["acme/app"] },
	});
	expect(parseArgs(["rules", "rotate-secret", "r1"]).command).toEqual({
		kind: "rules.rotateSecret",
		ruleId: "r1",
	});
});
