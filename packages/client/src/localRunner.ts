/**
 * Finding the local runner on this machine (apps/runner/host.ts), for the
 * CLI and the stdio MCP server: its directory, the port and user it serves
 * (runner.json) and its ticket secret (ticket.key, owner-readable only). A
 * reader on the same machine as the owner may mint a socket ticket from
 * the secret, as the desktop app does; nothing here is sent anywhere else.
 *
 * A machine can run several runners (one per runner directory, a second
 * on another port for a `bun run dev` check), so each one also writes an entry
 * in a small registry under ~/.codepanel/runners naming its directory and
 * pid, and removes it when it stops (apps/runner/host.ts). A wake goes to
 * every live one: the default directory, `$CODEPANEL_RUNNER_DIR`, and each
 * registered runner whose process is still running.
 */
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The runner's names, as apps/runner/protocol.ts defines them: the tools
 * ship on their own, so they are repeated here and checked against the
 * runner in runSocket.backend.test.ts.
 */
export const RUNNER_INFO_FILE = "runner.json";
export const RUNNER_SECRET_FILE = "ticket.key";
/** The runner's stable id, kept in its directory (apps/runner/runnerId.ts). */
export const RUNNER_ID_FILE = "runner-id";
export const LOCAL_RUNNER_WAKE_HEADER = "x-codepanel-wake";
const LOCAL_HOST = "127.0.0.1";
export const localRunnerUrl = (port: number): string => `ws://${LOCAL_HOST}:${port}/runs`;
export const localWakeUrl = (port: number): string => `http://${LOCAL_HOST}:${port}/wake`;

const TICKET_TTL_MS = 60_000;
const SETUP_NONCE_BYTES = 12;
const LOCAL_RUNNER_SETUP_HEADER = "x-codepanel-setup";
const LOCAL_ORIGIN = "https://codepanel.ai";
const CHECKPOINT_CALL_TIMEOUT_MS = 30_000;

/** A read ticket for one run, in the runner's HMAC shape, valid for 60 seconds. */
export function mintRunTicket(
	secret: Uint8Array,
	userId: string,
	runId: string,
	now: number,
): string {
	const claims = { userId, runId, scope: "read", exp: now + TICKET_TTL_MS };
	const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
	const signature = createHmac("sha256", secret).update(payload).digest("base64url");
	return `${payload}.${signature}`;
}

/** A single-use setup ticket for local runner HTTP endpoints (e.g. checkpoints). */
export function mintSetupTicket(secret: Uint8Array, userId: string, now: number): string {
	const claims = {
		userId,
		runId: "setup",
		scope: "setup",
		exp: now + TICKET_TTL_MS,
		nonce: randomBytes(SETUP_NONCE_BYTES).toString("base64url"),
	};
	const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
	const signature = createHmac("sha256", secret).update(payload).digest("base64url");
	return `${payload}.${signature}`;
}

/** How long a wake waits for a runner to answer; none listening is fine. */
const WAKE_TIMEOUT_MS = 300;

export interface RunnerInfo {
	port: number;
	userId: string;
}

export interface LocalRunner extends RunnerInfo {
	/** Null for a runner from before runner ids. */
	runnerId: string | null;
	url: string;
	secret: Uint8Array;
	/** A read ticket for one of its runs. */
	ticket(runId: string): string;
}

/** `$CODEPANEL_RUNNER_DIR`, else `~/.codepanel/runner`. */
export function runnerDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
	return env.CODEPANEL_RUNNER_DIR || join(homedir(), ".codepanel", "runner");
}

function isRunnerInfo(value: unknown): value is RunnerInfo {
	if (typeof value !== "object" || value === null) return false;
	const v = value as Record<string, unknown>;
	return Number.isInteger(v.port) && typeof v.userId === "string";
}

/** `$CODEPANEL_RUNNER_REGISTRY`, else `~/.codepanel/runners`: one entry per runner started on this machine. */
export function runnerRegistryDir(
	env: Readonly<Record<string, string | undefined>> = process.env,
): string {
	return env.CODEPANEL_RUNNER_REGISTRY || join(homedir(), ".codepanel", "runners");
}

/** A runner's entry in the registry: its directory and the process serving it. */
export interface RegistryEntry {
	runnerId: string;
	dir: string;
	pid: number;
}

export const REGISTRY_SUFFIX = ".json";

function isEntry(value: unknown): value is RegistryEntry {
	if (typeof value !== "object" || value === null) return false;
	const v = value as Record<string, unknown>;
	return typeof v.runnerId === "string" && typeof v.dir === "string" && Number.isInteger(v.pid);
}

/** Every entry in the registry; a file that does not parse is skipped. */
export function readRegistry(registry: string): RegistryEntry[] {
	if (!existsSync(registry)) return [];
	const entries: RegistryEntry[] = [];
	for (const file of readdirSync(registry)) {
		if (!file.endsWith(REGISTRY_SUFFIX)) continue;
		try {
			const entry: unknown = JSON.parse(readFileSync(join(registry, file), "utf8"));
			if (isEntry(entry)) entries.push(entry);
		} catch {
			// A half-written or foreign file: not a runner to wake.
		}
	}
	return entries;
}

/** Whether a process is running: signal 0 checks without sending; EPERM means it runs as someone else. */
export function processAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as { code?: string }).code === "EPERM";
	}
}

export interface FindOptions {
	env?: Readonly<Record<string, string | undefined>>;
	alive?: (pid: number) => boolean;
}

/**
 * Every runner live on this machine, each once by its port: the one in
 * runnerDir() first, then each registered one whose process still runs.
 */
export function liveLocalRunners(o: FindOptions = {}): LocalRunner[] {
	const env = o.env ?? process.env;
	const alive = o.alive ?? processAlive;
	const registered = readRegistry(runnerRegistryDir(env)).filter((e) => alive(e.pid));
	const dirs = [runnerDir(env), ...registered.map((e) => e.dir)];
	const byPort = new Map<number, LocalRunner>();
	for (const dir of dirs) {
		const runner = readLocalRunner(dir);
		if (runner && !byPort.has(runner.port)) byPort.set(runner.port, runner);
	}
	return [...byPort.values()];
}

/** The runner this directory holds, or null when none has started there. */
export function readLocalRunner(dir: string): LocalRunner | null {
	const infoPath = join(dir, RUNNER_INFO_FILE);
	const secretPath = join(dir, RUNNER_SECRET_FILE);
	if (!existsSync(infoPath) || !existsSync(secretPath)) return null;
	try {
		const info: unknown = JSON.parse(readFileSync(infoPath, "utf8"));
		if (!isRunnerInfo(info)) return null;
		const secret = new Uint8Array(readFileSync(secretPath));
		const ticket = (runId: string) => mintRunTicket(secret, info.userId, runId, Date.now());
		const idPath = join(dir, RUNNER_ID_FILE);
		const runnerId = existsSync(idPath) ? readFileSync(idPath, "utf8").trim() || null : null;
		return { ...info, runnerId, url: localRunnerUrl(info.port), secret, ticket };
	} catch {
		return null;
	}
}

async function wakeOne(fetchImpl: typeof fetch, port: number): Promise<boolean> {
	try {
		const response = await fetchImpl(localWakeUrl(port), {
			method: "POST",
			headers: { [LOCAL_RUNNER_WAKE_HEADER]: "1" },
			signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
		});
		return response.ok;
	} catch {
		return false;
	}
}

/**
 * Tells every runner live on this machine (liveLocalRunners) to check for
 * queued tasks now, at once; true when one answered. The one with a
 * checkout of the task's repository claims it. Nothing is sent when none
 * has started here.
 */
export async function wakeLocalRunner(
	fetchImpl: typeof fetch = fetch,
	o: FindOptions = {},
): Promise<boolean> {
	const woken = await Promise.all(liveLocalRunners(o).map((r) => wakeOne(fetchImpl, r.port)));
	return woken.some(Boolean);
}

/**
 * The live runner on this machine that claimed a run (get_run's
 * runner.runnerId), else the first live one, whose socket refuses a run it
 * does not hold, so the wait falls back to the API.
 */
export function pickLocalRunner(runnerId: string | null, o: FindOptions = {}): LocalRunner | null {
	const live = liveLocalRunners(o);
	return live.find((r) => runnerId !== null && r.runnerId === runnerId) ?? live[0] ?? null;
}

export interface LocalCheckpoint {
	runId: string;
	turn: number;
	ref: string;
	sha: string;
	createdAt: number;
}

export interface LocalCheckpointList {
	runId: string;
	worktreePresent: boolean;
	checkpoints: LocalCheckpoint[];
}

export interface LocalCheckpointRewind {
	runId: string;
	turn: number;
	ref: string;
	sha: string;
	savedRef: string;
}

async function localSetupPost<T>(
	runner: LocalRunner,
	path: string,
	body: Record<string, unknown>,
	fetchImpl: typeof fetch = fetch,
): Promise<T> {
	const ticket = mintSetupTicket(runner.secret, runner.userId, Date.now());
	const response = await fetchImpl(`http://${LOCAL_HOST}:${runner.port}/setup${path}`, {
		method: "POST",
		headers: {
			origin: LOCAL_ORIGIN,
			[LOCAL_RUNNER_SETUP_HEADER]: "1",
			"content-type": "application/json",
		},
		body: JSON.stringify({ ...body, ticket }),
		signal: AbortSignal.timeout(CHECKPOINT_CALL_TIMEOUT_MS),
	});
	const parsed = (await response.json().catch(() => null)) as { error?: unknown } | null;
	if (!response.ok) {
		throw new Error(
			typeof parsed?.error === "string"
				? parsed.error
				: `Local runner returned ${response.status}.`,
		);
	}
	if (parsed === null) throw new Error("Local runner returned invalid JSON.");
	return parsed as T;
}

/** Lists checkpoints for a run on a local runner on this machine. */
export function listLocalCheckpoints(
	runner: LocalRunner,
	runId: string,
	fetchImpl: typeof fetch = fetch,
): Promise<LocalCheckpointList> {
	return localSetupPost<LocalCheckpointList>(runner, "/checkpoints/list", { runId }, fetchImpl);
}

/** Rewinds a run's worktree to a saved checkpoint turn on a local runner. */
export function rewindLocalCheckpoint(
	runner: LocalRunner,
	runId: string,
	turn: number,
	fetchImpl: typeof fetch = fetch,
): Promise<LocalCheckpointRewind> {
	return localSetupPost<LocalCheckpointRewind>(
		runner,
		"/checkpoints/rewind",
		{ runId, turn },
		fetchImpl,
	);
}

/** The runner port the stdio MCP server hands its tools (packages/mcp-tools/src/define.ts ToolContext). */
export function localRunnerPort(o: FindOptions = {}) {
	return {
		find: (runnerId: string | null = null) => pickLocalRunner(runnerId, o),
		wake: () => wakeLocalRunner(fetch, o),
	};
}
