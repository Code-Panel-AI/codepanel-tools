/**
 * Where the CLI and MCP server find their deployment and token, and the
 * caller's trace context. Re-exported from ./client.
 */
import type { CallerSurface } from "./agentLiterals";
import type { StoredCredentials } from "./credentials";
import type { RateLimitRetry } from "./rateLimitRetry";

export const TOKEN_PATTERN = /^cpk_[A-Za-z0-9_-]{43}$/;

/**
 * The API of the hosted service: codepanel.ai itself, whose site forwards
 * /api/v1 to the backend (src/lib/convexPassthrough.ts), so clients name an
 * address the backend can move behind. `codepanel login` uses it when
 * nothing names a deployment; another, such as a development one, is chosen
 * with --url or CODEPANEL_URL.
 */
export const HOSTED_API_URL = "https://codepanel.ai";
/**
 * The hosted backend's own address, which clients used before
 * HOSTED_API_URL moved to the site. A saved login or CODEPANEL_URL naming it
 * still works and is read as HOSTED_API_URL, so it moves with the site.
 */
export const LEGACY_HOSTED_API_URL = "https://zealous-schnauzer-450.convex.site";
/**
 * The hosted site, where the /device page that approves logins lives: the
 * server's DEFAULT_SITE_URL (convex/lib/reviewLinks.ts, kept equal by a
 * test), the site a deployment links to when SITE_URL is unset.
 */
export const HOSTED_SITE_URL = "https://codepanel.ai";

const LEGACY_HOSTED_HOST = new URL(LEGACY_HOSTED_API_URL).hostname;
/** Every host that means the hosted service, read as HOSTED_API_URL. */
const HOSTED_HOSTS = new Set([
	"codepanel.ai",
	"www.codepanel.ai",
	LEGACY_HOSTED_HOST,
	LEGACY_HOSTED_HOST.replace(/\.convex\.site$/, ".convex.cloud"),
]);
/** Hosts plain http may reach: a deployment on this machine, as in local development. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** A Convex deployment serves its functions on .convex.cloud and its HTTP routes on .convex.site. */
const CONVEX_CLOUD_HOST = /\.convex\.cloud$/;

/**
 * The API URL a person meant: trimmed, without trailing slashes, and with
 * the easy mix-ups corrected. Any name of the hosted service (www, or its
 * backend's old .convex.site or .convex.cloud address) is HOSTED_API_URL; a
 * self-hosted deployment's .convex.cloud URL serves no HTTP routes, its
 * .convex.site twin does. Throws on anything that is not an https URL, or
 * http to this machine.
 */
export function apiUrlFor(raw: string): string {
	const trimmed = raw.trim().replace(/\/+$/, "");
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new Error(
			`"${raw}" is not a URL. Use https://codepanel.ai, or your own deployment's address.`,
		);
	}
	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		throw new Error(`"${raw}" is not an http(s) URL.`);
	}
	// The device flow and every later request carry the token.
	if (parsed.protocol === "http:" && !LOCAL_HOSTS.has(parsed.hostname)) {
		throw new Error(`"${raw}" would send your token unencrypted. Use https://.`);
	}
	if (HOSTED_HOSTS.has(parsed.hostname)) return HOSTED_API_URL;
	if (CONVEX_CLOUD_HOST.test(parsed.hostname)) {
		return trimmed.replace(parsed.host, parsed.host.replace(CONVEX_CLOUD_HOST, ".convex.site"));
	}
	return trimmed;
}

/**
 * Headers that say which client made a call and which tools version it runs,
 * so the server can tell guidance versions apart (convex/loop/caller.ts reads
 * them, with the same names).
 */
export const CLIENT_HEADER = "X-CodePanel-Client";
export const PLUGIN_VERSION_HEADER = "X-CodePanel-Plugin-Version";
/** Which surface the call came through (`mcp` or `cli`), recorded as a task's origin; absent is the API. */
export const SURFACE_HEADER = "X-CodePanel-Surface";

/** Who is calling: read on every request, since an MCP client names itself only after connecting. */
export interface CallerInfo {
	client?: string;
	pluginVersion?: string;
	surface?: CallerSurface;
}

export interface ClientConfig {
	url: string;
	token: string;
	fetch?: typeof fetch;
	caller?: () => CallerInfo;
	/**
	 * The caller's W3C traceparent, sent with every review it triggers so the
	 * review can be joined to the caller's trace. From $TRACEPARENT, the
	 * OpenTelemetry convention for passing trace context to a child process.
	 */
	traceparent?: string;
	/**
	 * How a call refused with a 429 is retried (rateLimitRetry.ts); false
	 * reports the first 429 instead. Only calls safe to repeat are retried.
	 */
	rateLimitRetry?: RateLimitRetry | false;
}

/**
 * Mirrors the rules of parseTraceparent in convex/lib/traceparent.ts, which
 * the tools cannot import: this shape, less RESERVED_TRACEPARENT. Upper-case
 * hex passes here as there; the server lower-cases it.
 */
const TRACEPARENT_PATTERN = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i;

/** Values of the right shape that W3C Trace Context reserves as invalid. */
const RESERVED_TRACEPARENT = /^ff-|^[0-9a-f]{2}-0{32}-|-0{16}-[0-9a-f]{2}$/i;

/** A traceparent from the environment, or undefined when it is absent, malformed or reserved. */
export function traceparentFromEnv(env: Record<string, string | undefined>): string | undefined {
	const value = env.TRACEPARENT?.trim();
	if (!value || !TRACEPARENT_PATTERN.test(value) || RESERVED_TRACEPARENT.test(value))
		return undefined;
	return value;
}

const NOT_SIGNED_IN =
	"Not signed in. Run `codepanel login`, or set CODEPANEL_TOKEN (an API token from Settings → API tokens); " +
	"set CODEPANEL_URL too only for a deployment other than codepanel.ai.";

/**
 * A saved login's URL as apiUrlFor reads it, so a login saved on the hosted
 * backend's old address goes to HOSTED_API_URL with the rest; a hand-edited
 * value apiUrlFor rejects is kept as it is.
 */
function savedApiUrl(url: string): string {
	try {
		return apiUrlFor(url);
	} catch {
		return url;
	}
}

/** Whether two URLs name one deployment; false when either is not a URL, as a hand-edited file may hold. */
function sameDeployment(a: string, b: string): boolean {
	try {
		return apiUrlFor(a) === apiUrlFor(b);
	} catch {
		return false;
	}
}

/**
 * Where the CLI and MCP server get their URL and token: the environment
 * first, then what `codepanel login` saved. A saved token is used only with
 * the deployment it was issued by, so setting CODEPANEL_URL to another
 * deployment never sends it a token it did not issue.
 */
/** The caller headers for a request, leaving out what is unknown. */
export function callerHeaders(caller: CallerInfo | undefined): Record<string, string> {
	const headers: Record<string, string> = {};
	if (caller?.client) headers[CLIENT_HEADER] = caller.client;
	if (caller?.pluginVersion) headers[PLUGIN_VERSION_HEADER] = caller.pluginVersion;
	if (caller?.surface) headers[SURFACE_HEADER] = caller.surface;
	return headers;
}

export function configFromEnv(
	env: Record<string, string | undefined> = process.env,
	stored: StoredCredentials | null = null,
	now: number = Date.now(),
): ClientConfig {
	const envUrl = env.CODEPANEL_URL?.trim();
	const url = envUrl ? apiUrlFor(envUrl) : stored && savedApiUrl(stored.url);
	const envToken = env.CODEPANEL_TOKEN?.trim();
	const usable = stored && url && sameDeployment(stored.url, url) ? stored : null;
	if (!envToken && usable?.expiresAt !== undefined && usable.expiresAt <= now) {
		throw new Error("Your saved login has expired. Run `codepanel login` again.");
	}
	const token = envToken || usable?.token;
	if (!url || !token) throw new Error(NOT_SIGNED_IN);
	if (!TOKEN_PATTERN.test(token)) {
		throw new Error(
			"CODEPANEL_TOKEN must be an API token from Settings → API tokens (it starts with cpk_). " +
				"Webhook secrets are no longer accepted.",
		);
	}
	return { url, token, traceparent: traceparentFromEnv(env) };
}
