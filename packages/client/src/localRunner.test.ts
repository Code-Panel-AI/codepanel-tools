/**
 * Finding and waking every runner on this machine: the one in the default
 * directory and each one the registry names whose process still runs, so
 * a runner started with its own CODEPANEL_RUNNER_DIR is woken too (the
 * launch test's missed wake cost 21 s).
 */
import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	LOCAL_RUNNER_WAKE_HEADER,
	liveLocalRunners,
	pickLocalRunner,
	REGISTRY_SUFFIX,
	RUNNER_ID_FILE,
	RUNNER_INFO_FILE,
	RUNNER_SECRET_FILE,
	wakeLocalRunner,
} from "./localRunner";

let root = "";
afterEach(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** A runner directory serving `port`, and its registry entry under `pid`. */
function runnerAt(name: string, port: number, pid: number) {
	const dir = join(root, name);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, RUNNER_INFO_FILE), JSON.stringify({ port, userId: "u1" }));
	writeFileSync(join(dir, RUNNER_SECRET_FILE), new Uint8Array(32));
	writeFileSync(join(dir, RUNNER_ID_FILE), `${name}-0000\n`);
	const registry = join(root, "registry");
	mkdirSync(registry, { recursive: true });
	const entry = { runnerId: `${name}-0000`, dir, pid };
	writeFileSync(join(registry, `${entry.runnerId}${REGISTRY_SUFFIX}`), JSON.stringify(entry));
	return dir;
}

function machine() {
	root = mkdtempSync(join(tmpdir(), "cp-machine-"));
	const home = runnerAt("default", 4870, 1);
	runnerAt("custom", 4971, 2);
	runnerAt("gone", 4972, 3);
	const env = { CODEPANEL_RUNNER_DIR: home, CODEPANEL_RUNNER_REGISTRY: join(root, "registry") };
	return { env, alive: (pid: number) => pid !== 3 };
}

test("every live runner on the machine is found once, the default directory's first", () => {
	const o = machine();
	expect(liveLocalRunners(o).map((r) => r.port)).toEqual([4870, 4971]);
});

test("a run's wait follows the runner that claimed it, else the first live one", () => {
	const o = machine();
	expect(pickLocalRunner("custom-0000", o)?.port).toBe(4971);
	expect(pickLocalRunner("gone-0000", o)?.port).toBe(4870);
	expect(pickLocalRunner(null, o)?.port).toBe(4870);
});

test("a wake goes to every live runner, and counts when any answers", async () => {
	const o = machine();
	const woken: string[] = [];
	const fetchImpl = (async (url: string, init: RequestInit) => {
		const headers = init.headers as Record<string, string>;
		if (headers[LOCAL_RUNNER_WAKE_HEADER] === "1") woken.push(url);
		return new Response(null, { status: url.includes("4870") ? 503 : 204 });
	}) as unknown as typeof fetch;
	expect(await wakeLocalRunner(fetchImpl, o)).toBe(true);
	expect(woken.sort()).toEqual(["http://127.0.0.1:4870/wake", "http://127.0.0.1:4971/wake"]);
});

test("nothing is sent when no runner has started on the machine", async () => {
	root = mkdtempSync(join(tmpdir(), "cp-machine-"));
	const env = {
		CODEPANEL_RUNNER_DIR: join(root, "none"),
		CODEPANEL_RUNNER_REGISTRY: join(root, "r"),
	};
	let calls = 0;
	const fetchImpl = (async () => {
		calls += 1;
		return new Response(null);
	}) as unknown as typeof fetch;
	expect(await wakeLocalRunner(fetchImpl, { env })).toBe(false);
	expect(calls).toBe(0);
});
