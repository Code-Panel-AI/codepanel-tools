/**
 * Waiting out a 429 from /api/v1. The server counts a call against the
 * token's limit (RATE_LIMITS in convex/lib/rateLimit.ts) before the route
 * runs, so a refused call did nothing and the same call can be made again
 * once the window has room. The client retries only calls that are safe to
 * repeat (CodePanelClient.request), and never for longer than `maxWaitMs`,
 * so an interactive caller still hears about a limit it keeps hitting.
 */

export interface RateLimitRetry {
	/** Tries in all, the first included. */
	attempts?: number;
	/** The longest one call waits across its retries, from its first try. */
	maxWaitMs?: number;
	/** Injected in tests; the default ends early, quietly, when the signal aborts. */
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
	/** In [0, 1); spreads callers that were refused together. Injected in tests. */
	random?: () => number;
}

export const RATE_LIMIT_ATTEMPTS = 4;
/** Two of the server's one-minute windows: enough for a burst to drain, short enough to report. */
export const RATE_LIMIT_MAX_WAIT_MS = 120_000;
/** The wait when a 429 names no retryAfter. */
const FALLBACK_WAIT_MS = 1_000;
const MS_PER_SECOND = 1_000;
/** Jitter only adds to the server's wait, up to this share of it, never retrying early. */
const JITTER_SHARE = 0.25;

/**
 * Sleep that ends early, quietly, when the signal aborts: wait.ts's
 * abortableSleep, which this file cannot import since wait.ts imports client.ts.
 */
export function quietSleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted) return resolve();
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		signal?.addEventListener("abort", done, { once: true });
	});
}

const TOO_MANY_REQUESTS = 429;

/** Retry-After in seconds, for a 429 whose body does not say; the server never sends the date form. */
export function retryAfterHeader(response: Response): number | undefined {
	const seconds = Number(response.headers.get("retry-after") ?? Number.NaN);
	return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

/**
 * undefined unless `error` is a 429 (a CodePanelError, read by shape since
 * client.ts imports this file); then the retryAfter seconds it names, or null.
 */
export function rateLimitedAfter(error: unknown): number | null | undefined {
	const { status, details } = (error ?? {}) as {
		status?: unknown;
		details?: { retryAfter?: number };
	};
	if (status !== TOO_MANY_REQUESTS) return undefined;
	return details?.retryAfter ?? null;
}

/** How long to wait before the next try: the server's retryAfter, plus jitter. */
export function retryDelayMs(retryAfterSeconds: number | undefined, random: () => number): number {
	const base =
		retryAfterSeconds !== undefined && retryAfterSeconds > 0
			? retryAfterSeconds * MS_PER_SECOND
			: FALLBACK_WAIT_MS;
	return Math.ceil(base * (1 + JITTER_SHARE * random()));
}

/**
 * Makes `call`, and again after each 429 while tries and time remain.
 * `rateLimited` reads an error: undefined when it is not a 429, else the
 * retryAfter seconds it carries (null when it names none). The last error
 * is thrown as it came.
 */
export async function retryRateLimited<T>(
	call: () => Promise<T>,
	rateLimited: (error: unknown) => number | null | undefined,
	policy: RateLimitRetry = {},
	signal?: AbortSignal,
): Promise<T> {
	const attempts = policy.attempts ?? RATE_LIMIT_ATTEMPTS;
	const maxWaitMs = policy.maxWaitMs ?? RATE_LIMIT_MAX_WAIT_MS;
	const sleep = policy.sleep ?? quietSleep;
	const now = policy.now ?? Date.now;
	const random = policy.random ?? Math.random;
	const deadline = now() + maxWaitMs;
	for (let attempt = 1; ; attempt++) {
		try {
			return await call();
		} catch (error) {
			const retryAfter = rateLimited(error);
			if (retryAfter === undefined || attempt >= attempts || signal?.aborted) throw error;
			const delay = retryDelayMs(retryAfter ?? undefined, random);
			if (now() + delay > deadline) throw error;
			await sleep(delay, signal);
			if (signal?.aborted) throw error;
		}
	}
}
