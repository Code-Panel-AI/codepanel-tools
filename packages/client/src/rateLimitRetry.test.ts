import { expect, test } from "bun:test";
import { CodePanelClient, CodePanelError } from "./client";
import { RATE_LIMIT_MAX_WAIT_MS, type RateLimitRetry, retryDelayMs } from "./rateLimitRetry";

/** A clock that sleeping moves forward, so a test waits no real time. */
function fakeClock(random = 0) {
	let at = 0;
	const slept: number[] = [];
	const policy: RateLimitRetry = {
		now: () => at,
		random: () => random,
		sleep: async (ms) => {
			slept.push(ms);
			at += ms;
		},
	};
	return { policy, slept };
}

const limited = (retryAfter?: number) =>
	new Response(JSON.stringify({ error: "rate limit exceeded", code: "rate_limited", retryAfter }), {
		status: 429,
	});

/** A deployment that refuses the first `refusals` calls with a 429, then answers ok. */
function server(refusals: number, retryAfter?: number) {
	const calls: string[] = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		calls.push(`${init?.method} ${new URL(url).pathname}`);
		if (calls.length <= refusals) return limited(retryAfter);
		return Response.json({ ok: true });
	}) as unknown as typeof fetch;
	return { calls, fetchImpl };
}

function client(fetchImpl: typeof fetch, rateLimitRetry: RateLimitRetry | false) {
	return new CodePanelClient({
		url: "https://deployment.test",
		token: "t",
		fetch: fetchImpl,
		rateLimitRetry,
	});
}

test("the wait is the server's retryAfter plus up to a quarter more, never less", () => {
	expect(retryDelayMs(30, () => 0)).toBe(30_000);
	expect(retryDelayMs(30, () => 0.999)).toBeLessThanOrEqual(37_500);
	expect(retryDelayMs(undefined, () => 0)).toBe(1_000);
});

test("a GET refused with a 429 waits retryAfter and is made again", async () => {
	const { calls, fetchImpl } = server(2, 5);
	const { policy, slept } = fakeClock();
	expect(await client(fetchImpl, policy).request("GET", "/me")).toEqual({ ok: true });
	expect(calls).toHaveLength(3);
	expect(slept).toEqual([5_000, 5_000]);
});

test("a POST is made once unless the caller marks it idempotent", async () => {
	const plain = server(1, 1);
	const { policy } = fakeClock();
	const error = await client(plain.fetchImpl, policy)
		.request("POST", "/reviews/trigger", { repo: "a/b", pr: 1 })
		.catch((e: unknown) => e);
	expect(error).toBeInstanceOf(CodePanelError);
	expect((error as CodePanelError).details).toMatchObject({ code: "rate_limited", retryAfter: 1 });
	expect(plain.calls).toHaveLength(1);

	const marked = server(1, 1);
	const done = await client(marked.fetchImpl, policy).request(
		"POST",
		"/tasks/runs/update",
		{ runId: "r" },
		{ idempotent: true },
	);
	expect(done).toEqual({ ok: true });
	expect(marked.calls).toHaveLength(2);
});

test("retries stop at the attempt limit and at the time limit, and report the 429", async () => {
	const many = server(10, 1);
	const { policy } = fakeClock();
	const error = await client(many.fetchImpl, { ...policy, attempts: 3 })
		.request("GET", "/me")
		.catch((e: unknown) => e);
	expect((error as CodePanelError).status).toBe(429);
	expect(many.calls).toHaveLength(3);

	const slow = server(10, RATE_LIMIT_MAX_WAIT_MS / 1_000);
	const timed = fakeClock();
	await client(slow.fetchImpl, timed.policy)
		.request("GET", "/me")
		.catch(() => undefined);
	// One wait of the whole budget fits; a second would pass it.
	expect(timed.slept).toEqual([RATE_LIMIT_MAX_WAIT_MS]);
});

test("the Retry-After header names the wait when the body does not, and false turns retries off", async () => {
	const calls: number[] = [];
	const fetchImpl = (async () => {
		calls.push(1);
		return calls.length === 1
			? new Response("", { status: 429, headers: { "retry-after": "7" } })
			: Response.json({ ok: true });
	}) as unknown as typeof fetch;
	const { policy, slept } = fakeClock();
	await client(fetchImpl, policy).request("GET", "/me");
	expect(slept).toEqual([7_000]);

	const off = server(1, 1);
	await client(off.fetchImpl, false)
		.request("GET", "/me")
		.catch(() => undefined);
	expect(off.calls).toHaveLength(1);
});

test("an aborted client stops waiting and reports the 429", async () => {
	const { calls, fetchImpl } = server(5, 1);
	const abort = new AbortController();
	const policy: RateLimitRetry = {
		sleep: async () => abort.abort(),
	};
	const c = new CodePanelClient(
		{ url: "https://deployment.test", token: "t", fetch: fetchImpl, rateLimitRetry: policy },
		abort.signal,
	);
	const error = await c.request("GET", "/me").catch((e: unknown) => e);
	expect((error as CodePanelError).status).toBe(429);
	expect(calls).toHaveLength(1);
});
