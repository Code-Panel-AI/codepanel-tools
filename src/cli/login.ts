/**
 * `codepanel login` and `codepanel logout`: the commands that need no token.
 */
import { homedir, hostname } from "node:os";
import { openBrowser } from "@codepanel/client/browser";
import { CodePanelClient } from "@codepanel/client/client";
import { apiUrlFor, HOSTED_API_URL, HOSTED_SITE_URL } from "@codepanel/client/clientConfig";
import {
	clearCredentials,
	credentialsPath,
	loadCredentials,
	saveCredentials,
} from "@codepanel/client/credentials";
import {
	type DeviceCode,
	type LoginResult,
	login,
	scopesNotGranted,
} from "@codepanel/client/deviceLogin";
import type { Command } from "./args";
import { UsageError } from "./usageError";

const MS = 1000;
/** What a shell reports for a command ended by Ctrl-C. */
const SIGINT_EXIT_CODE = 130;
/** The exit code of a login that was approved with fewer scopes than it asked for. */
export const SCOPES_NOT_GRANTED_EXIT_CODE = 3;
/** The stable code printed with that shortfall, for a script to branch on. */
export const SCOPES_NOT_GRANTED_CODE = "scopes_not_granted";
const SECONDS_PER_MINUTE = 60;
const BOLD = "\x1b[1m";
const RESET_BOLD = "\x1b[22m";

type LoginCommand = Extract<Command, { kind: "login" }>;

/**
 * Named scope sets for `--for`. setup is what connecting a repository and
 * `repos setup` need; none grants budget, agent, rule or interrupt scopes,
 * which the owner ticks by hand.
 */
export const SCOPE_PRESETS: Readonly<Record<string, readonly string[]>> = {
	setup: ["read", "repos:write", "panel:write"],
};

/** The scope parameter the login asks for: --scopes, a --for preset, or the deployment's default. */
export function requestedScope(command: Pick<LoginCommand, "scopes" | "for">): string | undefined {
	if (command.for !== undefined) {
		if (command.scopes !== undefined) throw new UsageError("pass --scopes or --for, not both");
		const preset = SCOPE_PRESETS[command.for];
		if (!preset) throw new UsageError(`--for takes ${Object.keys(SCOPE_PRESETS).join(", ")}`);
		return preset.join(" ");
	}
	return command.scopes
		?.split(/[\s,]+/)
		.filter(Boolean)
		.join(" ");
}
type Say = (line: string) => void;

export interface LoginIo {
	env?: Record<string, string | undefined>;
	fetch?: typeof fetch;
	signal?: AbortSignal;
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	/** Where the instructions go: stdout, since they are what the person came for. */
	say?: (line: string) => void;
	/** Whether `say` reaches a terminal, which gets the code in bold. */
	isTTY?: boolean;
	/** Where failures and warnings go: stderr. */
	warn?: (line: string) => void;
	/** Opens a link in the browser; false when it could not. */
	openBrowser?: (url: string) => Promise<boolean>;
}

/** The deployment a login signs in to, and what chose it, to say so. */
export interface LoginTarget {
	url: string;
	source: "--url" | "CODEPANEL_URL" | "your last login" | "default";
}

/** The same path with the home directory shortened to ~, as people write it. */
function tildePath(path: string): string {
	const home = homedir();
	return home && path.startsWith(home) ? `~${path.slice(home.length)}` : path;
}

async function announce(
	code: DeviceCode,
	io: { say: (line: string) => void; bold: (text: string) => string; open: LoginIo["openBrowser"] },
): Promise<void> {
	const minutes = Math.round(code.expiresInSeconds / SECONDS_PER_MINUTE);
	const link = code.verificationUriComplete;
	io.say(`Your one-time code: ${io.bold(code.userCode)}\n`);
	const opened = io.open ? await io.open(link) : false;
	io.say(
		opened
			? `Opened this link in your browser (open it yourself if no tab appeared):\n\n  ${link}\n`
			: `Open this link in your browser:\n\n  ${link}\n`,
	);
	io.say(
		"Check that the page shows the same code, then approve. Approve only a sign-in you started.",
	);
	io.say(`Waiting for approval (the code expires in ${minutes} minutes)...`);
}

/** The flag, then the environment, then the last login, then codepanel.ai. */
export async function resolveUrl(
	command: LoginCommand,
	env: Record<string, string | undefined>,
): Promise<LoginTarget> {
	if (command.url) return { url: apiUrlFor(command.url), source: "--url" };
	const fromEnv = env.CODEPANEL_URL?.trim();
	if (fromEnv) return { url: apiUrlFor(fromEnv), source: "CODEPANEL_URL" };
	const saved = (await loadCredentials(env))?.url;
	if (saved) return { url: apiUrlFor(saved), source: "your last login" };
	return { url: HOSTED_API_URL, source: "default" };
}

const nameOf = (url: string) => (url === HOSTED_API_URL ? "codepanel.ai" : url);
const fromWhere = ({ source }: LoginTarget) => (source === "default" ? "" : ` (from ${source})`);

/**
 * Why the link the deployment sent cannot work, or null when it can. A
 * deployment without SITE_URL links to codepanel.ai, whose page looks codes
 * up in codepanel.ai's own deployment and so would never find this one.
 */
export function linkMismatch(code: DeviceCode, target: LoginTarget): string | null {
	let site: string;
	try {
		site = new URL(code.verificationUri).origin;
	} catch {
		return null;
	}
	if (site !== HOSTED_SITE_URL || target.url === HOSTED_API_URL) return null;
	const unset = target.source === "CODEPANEL_URL" ? ", and unset CODEPANEL_URL" : "";
	return [
		`Stopped before opening the browser: ${target.url}${fromWhere(target)} sent a ${site}/device link, ` +
			`but ${site} signs in through ${HOSTED_API_URL}, so its page would say the code isn't valid.`,
		`- To sign in to codepanel.ai: codepanel login --url ${HOSTED_SITE_URL}${unset}.`,
		`- To sign in to ${target.url}: set SITE_URL on that deployment to the site that serves its /device page.`,
	].join("\n");
}

/** Variables that will win over the login just saved, so the person is not surprised later. */
function overrides(env: Record<string, string | undefined>, url: string): string[] {
	const lines: string[] = [];
	if (env.CODEPANEL_TOKEN?.trim()) {
		lines.push(
			"CODEPANEL_TOKEN is set in this shell and wins over the saved login; unset it to use this one.",
		);
	}
	const envUrl = env.CODEPANEL_URL?.trim();
	if (envUrl && apiUrlFor(envUrl) !== url) {
		lines.push(
			`CODEPANEL_URL is set to ${envUrl}, so other commands use that deployment, not this login; unset it to use this one.`,
		);
	}
	return lines;
}

/** A value safe to paste into a shell: single-quoted, with embedded single quotes escaped. */
function shellQuote(value: string): string {
	return `'${value.replaceAll("'", "'\\''")}'`;
}

/** The command that asks again for the same access, as the person typed it. */
function retryCommand(command: LoginCommand, scope: string, target: LoginTarget): string {
	const parts = ["codepanel login", `--scopes ${shellQuote(scope.split(" ").join(","))}`];
	if (command.url || target.source === "--url") parts.push(`--url ${shellQuote(target.url)}`);
	if (command.name) parts.push(`--name ${shellQuote(command.name)}`);
	return parts.join(" ");
}

/**
 * Says which requested scopes the approval left out and why, since the
 * approval page starts at Read only whatever the tool asked for.
 */
function reportShortfall(missing: string[], retry: string, allowed: boolean, warn: Say): void {
	warn(
		`${allowed ? "Note" : "Warning"}: you asked for ${missing.join(", ")}, which the approval did not grant ` +
			`(code: ${SCOPES_NOT_GRANTED_CODE}, missing: ${missing.join(" ")}).`,
	);
	if (allowed) return;
	warn(
		"If a scope above is not one the API defines (a typo), no approval can grant it: check the names " +
			"in https://codepanel.ai/docs/api#scopes.",
	);
	warn(
		"The approval page starts at Read only, whatever the tool asked for. The person approving must raise " +
			"those areas (Full access, or Custom) before pressing Approve.",
	);
	warn(`Try again with: ${retry}`);
	warn(
		"This token is saved and works for what it was granted. Pass --allow-fewer-scopes to accept that.",
	);
}

interface FinishIo {
	env: Record<string, string | undefined>;
	fetch?: typeof fetch;
	signal?: AbortSignal;
	say: Say;
	warn: Say;
}

/** Save the approved token; the path, or null after saying why it could not be saved. */
async function save(
	target: LoginTarget,
	result: Extract<LoginResult, { status: "approved" }>,
	io: FinishIo,
): Promise<string | null> {
	const now = Date.now();
	const credentials = {
		url: target.url,
		token: result.token,
		scopes: result.scopes,
		expiresAt: result.expiresInSeconds ? now + result.expiresInSeconds * MS : undefined,
		savedAt: now,
	};
	try {
		return await saveCredentials(credentials, io.env);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		io.warn(
			`Approved, but the login could not be saved to ${tildePath(credentialsPath(io.env))}: ${reason}. ` +
				"Make that directory writable (or set CODEPANEL_CONFIG_DIR) and run `codepanel login` again; " +
				"revoke the unused token in Settings → API tokens.",
		);
		return null;
	}
}

async function finish(
	target: LoginTarget,
	result: Extract<LoginResult, { status: "approved" }>,
	io: FinishIo,
	shortfall: { missing: string[]; retry: string; allowed: boolean },
): Promise<number> {
	const path = await save(target, result, io);
	if (path === null) return 1;
	const saved = `(${result.scopes.join(", ")}). Saved to ${tildePath(path)}.`;
	const report = () => {
		if (shortfall.missing.length > 0) {
			reportShortfall(shortfall.missing, shortfall.retry, shortfall.allowed, io.warn);
		}
	};
	const client = new CodePanelClient(
		{ url: target.url, token: result.token, fetch: io.fetch },
		io.signal,
	);
	try {
		const me = await client.me();
		io.say(`\nSigned in as ${me.githubUsername ?? "unknown"} ${saved}`);
	} catch (error) {
		// The token is saved and good; only the greeting failed, or was cut short.
		if (io.signal?.aborted) {
			io.say(`\nSigned in ${saved}`);
			report();
			return SIGINT_EXIT_CODE;
		}
		const reason = error instanceof Error ? error.message : String(error);
		io.say(`\nSigned in ${saved} Could not look up the account just now: ${reason}`);
	}
	for (const line of overrides(io.env, target.url)) io.warn(line);
	if (shortfall.missing.length === 0) return 0;
	report();
	return shortfall.allowed ? 0 : SCOPES_NOT_GRANTED_EXIT_CODE;
}

/** Run the device flow and save the token. Returns the process exit code. */
export async function runLogin(command: LoginCommand, io: LoginIo = {}): Promise<number> {
	const env = io.env ?? process.env;
	const say = io.say ?? ((line: string) => console.log(line));
	const warn = io.warn ?? ((line: string) => console.error(line));
	const tty = (io.isTTY ?? process.stdout.isTTY) && !env.NO_COLOR;
	const bold = (text: string) => (tty ? `${BOLD}${text}${RESET_BOLD}` : text);
	const open = io.openBrowser ?? ((link: string) => openBrowser(link, { env }));
	const scope = requestedScope(command);
	const target = await resolveUrl(command, env);
	say(`Signing in to ${nameOf(target.url)}${fromWhere(target)}.`);
	const result = await login({
		url: target.url,
		clientName: command.name ?? `codepanel CLI on ${hostname()}`,
		scope,
		signal: io.signal,
		fetch: io.fetch,
		sleep: io.sleep,
		onCode: (code) => {
			const mismatch = linkMismatch(code, target);
			if (mismatch) throw new Error(mismatch);
			return announce(code, { say, bold, open });
		},
	});

	switch (result.status) {
		case "approved":
			return finish(
				target,
				result,
				{ env, fetch: io.fetch, signal: io.signal, say, warn },
				{
					missing: scopesNotGranted(scope, result.scopes),
					retry: scope ? retryCommand(command, scope, target) : "",
					allowed: command.allowFewerScopes,
				},
			);
		case "denied":
			warn("The login was denied in the browser.");
			return 1;
		case "expired":
			warn("The code expired before it was approved. Run `codepanel login` again.");
			return 1;
		case "aborted":
			warn("Login cancelled.");
			return SIGINT_EXIT_CODE;
	}
}

/** Forget the saved login. The token itself stays valid until revoked in Settings. */
export async function runLogout(env: Record<string, string | undefined> = process.env) {
	const had = await clearCredentials(env);
	console.log(
		had
			? `Signed out: removed ${credentialsPath(env)}. Revoke the token in Settings → API tokens to disable it.`
			: "No saved login.",
	);
	return 0;
}
