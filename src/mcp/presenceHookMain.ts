/**
 * The Claude Code plugin's PostToolUse hook (plugins/codepanel/hooks). Bun
 * bundles this into one Node script, plugins/codepanel/hooks/presence.mjs
 * (`bun run build:hook`), since an installed plugin has only its own folder
 * and no dependencies. It reads the hook input on stdin and prints the
 * hook's JSON only when there is something for the model to read. It always
 * exits 0, so an edit never fails because of it.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { CodePanelClient } from "@codepanel/client/client";
import { configFromEnv } from "@codepanel/client/clientConfig";
import { loadCredentials } from "@codepanel/client/credentials";
import { gitRunner } from "./presenceGit";
import { type HookInput, type HookState, runPresenceHook } from "./presenceHook";

const REQUEST_TIMEOUT_MS = 4_000;
/** Per git command; the hook runs at most about five in sequence, inside hooks.json's 20 s timeout. */
const GIT_TIMEOUT_MS = 2_000;
const HOOK_CLIENT = "codepanel-plugin-hook";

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
		// Not signed in: presence through the hook is off until `codepanel login` or CODEPANEL_TOKEN.
		return undefined;
	}
}

async function readState(path: string): Promise<HookState | undefined> {
	try {
		const parsed = JSON.parse(await readFile(path, "utf8")) as HookState;
		return typeof parsed.sessions === "object" && parsed.sessions !== null ? parsed : undefined;
	} catch {
		return undefined;
	}
}

async function writeState(path: string, state: HookState): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	// Renamed into place, so a concurrent hook never reads half a file.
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
	let input: HookInput;
	try {
		input = JSON.parse(await readStdin()) as HookInput;
	} catch {
		return;
	}
	const note = await runPresenceHook(input, {
		env: process.env,
		now: Date.now,
		runner: (dir) => gitRunner(dir, GIT_TIMEOUT_MS),
		client: signedInClient,
		readState,
		writeState,
	});
	if (!note) return;
	const output = JSON.stringify({
		hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: note },
	});
	// A write to a pipe can still be queued when it returns (on macOS): exit only once it is flushed.
	await new Promise<void>((resolve) => process.stdout.write(output, () => resolve()));
}

main().then(
	() => process.exit(0),
	() => process.exit(0),
);
