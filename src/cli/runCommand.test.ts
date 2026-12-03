import { expect, test } from "bun:test";
import { parseArgs, UsageError } from "./args";

test("run wait takes --until, --after and --timeout", () => {
	const { command } = parseArgs([
		"run",
		"wait",
		"r1",
		"--until",
		"end",
		"--after",
		"12",
		"--timeout",
		"30",
	]);
	expect(command).toEqual({
		kind: "run.wait",
		runId: "r1",
		until: "end",
		afterSeq: 12,
		timeoutSeconds: 30,
	});
	expect(parseArgs(["run", "wait", "r1"]).command).toMatchObject({
		until: "attention",
		afterSeq: 0,
	});
	expect(() => parseArgs(["run", "wait", "r1", "--until", "soon"])).toThrow(UsageError);
	expect(() => parseArgs(["run", "wait", "r1", "--after", "x"])).toThrow(UsageError);
});

test("run answer takes an interrupt id and allow or deny", () => {
	expect(parseArgs(["run", "answer", "r1", "i1", "deny", "--agent", "codex"]).command).toEqual({
		kind: "run.answer",
		runId: "r1",
		interruptId: "i1",
		answer: "deny",
		agent: "codex",
	});
	expect(() => parseArgs(["run", "answer", "r1", "i1", "maybe"])).toThrow(UsageError);
});

test("tasks and agents parse their filters and fields", () => {
	expect(parseArgs(["tasks", "--status", "queued", "--repo", "acme/app"]).command).toEqual({
		kind: "tasks",
		status: "queued",
		repo: "acme/app",
	});
	const update = parseArgs(["agents", "update", "a1", "--budget", "5", "--rules-preset", "strict"]);
	expect(update.command).toMatchObject({
		kind: "agents.update",
		agentId: "a1",
		fields: { budgetUsd: 5, rulesPreset: "strict" },
	});
	expect(() => parseArgs(["agents", "update", "a1", "--budget", "-1"])).toThrow(UsageError);
});

test("run checkpoints and run rewind parse arguments", () => {
	expect(parseArgs(["run", "checkpoints", "r1"]).command).toEqual({
		kind: "run.checkpoints",
		runId: "r1",
	});
	expect(parseArgs(["run", "rewind", "r1", "3"]).command).toEqual({
		kind: "run.rewind",
		runId: "r1",
		turn: 3,
	});
	expect(() => parseArgs(["run", "rewind", "r1"])).toThrow(UsageError);
	expect(() => parseArgs(["run", "rewind", "r1", "0"])).toThrow(UsageError);
	expect(() => parseArgs(["run", "rewind", "r1", "abc"])).toThrow(UsageError);
});

test("run message parses text and optional --mode", () => {
	expect(parseArgs(["run", "message", "r1", "focus", "on", "tests"]).command).toEqual({
		kind: "run.message",
		runId: "r1",
		text: "focus on tests",
		mode: "steer",
	});
	expect(parseArgs(["run", "message", "r1", "check", "docs", "--mode", "queue"]).command).toEqual({
		kind: "run.message",
		runId: "r1",
		text: "check docs",
		mode: "queue",
	});
	expect(() => parseArgs(["run", "message", "r1"])).toThrow(UsageError);
	expect(() => parseArgs(["run", "message", "r1", "hi", "--mode", "fast"])).toThrow(UsageError);
});
