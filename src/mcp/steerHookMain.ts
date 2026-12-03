/**
 * The Claude Code plugin's Bash JIT steering hook (plugins/codepanel/hooks).
 * Bun bundles this into one Node script, plugins/codepanel/hooks/steer.mjs
 * (`bun run build:hook`), since an installed plugin has no dependencies.
 * Always exits 0 and fails open so offline or unauthenticated work is never blocked.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { CodePanelClient } from "@codepanel/client/client";
import { configFromEnv } from "@codepanel/client/clientConfig";
import { loadCredentials } from "@codepanel/client/credentials";
import { gitRunner } from "./presenceGit";
import { runSteerHook, type SteerHookInput, type SteerHookState } from "./steerHook";

const REQUEST_TIMEOUT_MS = 3_000;
const GIT_TIMEOUT_MS = 2_000;
const GH_TIMEOUT_MS = 2_500;
const HOOK_CLIENT = "codepanel-steer-hook";

async function readStdin(): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
	return Buffer.concat(chunks).toString("utf8");
}

async function signedInClient(): Promise<CodePanelClient | undefined> {
	try {
		const config = configFromEnv(process.env, await loadCredentials(process.env));
		return new CodePanelClient(
			{ ...config, caller: () => ({ client: HOOK_CLIENT }) },
			AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		);
	} catch {
		return undefined;
	}
}

function ghPrNumber(dir: string): Promise<number | undefined> {
	return new Promise((resolve) => {
		execFile(
			"gh",
			["pr", "view", "--json", "number,state"],
			{ cwd: dir, timeout: GH_TIMEOUT_MS },
			(error, stdout) => {
				if (error) return resolve(undefined);
				try {
					const parsed = JSON.parse(stdout) as { number?: unknown; state?: unknown };
					if (parsed.state === "OPEN" && typeof parsed.number === "number") {
						return resolve(parsed.number);
					}
					resolve(undefined);
				} catch {
					resolve(undefined);
				}
			},
		);
	});
}

async function readState(path: string): Promise<SteerHookState | undefined> {
	try {
		const parsed = JSON.parse(await readFile(path, "utf8")) as SteerHookState;
		return typeof parsed.prs === "object" && parsed.prs !== null ? parsed : undefined;
	} catch {
		return undefined;
	}
}

async function writeState(path: string, state: SteerHookState): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temp = `${path}.${process.pid}.tmp`;
	try {
		await writeFile(temp, JSON.stringify(state));
		await rename(temp, path);
	} catch (error) {
		await rm(temp, { force: true });
		throw error;
	}
}

async function main(): Promise<void> {
	let input: SteerHookInput;
	try {
		input = JSON.parse(await readStdin()) as SteerHookInput;
	} catch {
		return;
	}
	const decision = await runSteerHook(input, {
		env: process.env,
		now: Date.now,
		git: (dir) => gitRunner(dir, GIT_TIMEOUT_MS),
		ghPrNumber,
		client: signedInClient,
		readState,
		writeState,
	});
	if (!decision) return;
	const output =
		decision.kind === "deny"
			? JSON.stringify({
					hookSpecificOutput: {
						hookEventName: "PreToolUse",
						permissionDecision: "deny",
						permissionDecisionReason: decision.reason,
					},
				})
			: JSON.stringify({
					hookSpecificOutput: {
						hookEventName: "PostToolUse",
						additionalContext: decision.text,
					},
				});
	await new Promise<void>((resolve) => process.stdout.write(output, () => resolve()));
}

main().then(
	() => process.exit(0),
	() => process.exit(0),
);
