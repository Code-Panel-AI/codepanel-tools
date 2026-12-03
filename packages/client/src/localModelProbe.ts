/**
 * Which local model servers answer on this machine, and what they serve:
 * Ollama (:11434/api/tags), LM Studio (:1234/v1/models), and llama.cpp or
 * MLX (:8080/v1/models). The three probes run at once, each cut off after
 * PROBE_TIMEOUT_MS, so a probe takes at most that long however many
 * servers are missing; nothing polls. The local runner probes when it
 * starts, and `codepanel local-models --probe` probes on demand. `fetch`
 * and the clock are injected, so tests run against fake servers on
 * loopback.
 */
import {
	LOCAL_SERVERS,
	type LocalModelReport,
	type LocalServer,
	MAX_LOCAL_MODELS,
	parseOllamaTags,
	parseOpenAIModels,
	serverOn8080,
} from "./localModels";

/** Each probe's limit; together they finish inside the 300 ms start budget. */
export const PROBE_TIMEOUT_MS = 250;

export interface ProbeResult {
	/** At most MAX_LOCAL_MODELS, the most one report keeps. */
	models: LocalModelReport[];
	/** The servers that answered, with models or without. */
	servers: LocalServer[];
	ms: number;
}

interface ProbeDeps {
	fetch: typeof fetch;
	now?: () => number;
	timeoutMs?: number;
	/** Replaces 127.0.0.1's default ports, for tests' fake servers. */
	origins?: Partial<Record<"ollama" | "lmstudio" | "port8080", string>>;
}

/** One server's answer; null when nothing answered. */
type Found = { server: LocalServer; models: string[] } | null;

async function getJson(deps: ProbeDeps, url: string): Promise<unknown> {
	const signal = AbortSignal.timeout(deps.timeoutMs ?? PROBE_TIMEOUT_MS);
	try {
		const response = await deps.fetch(url, { signal, redirect: "error" });
		return response.ok ? await response.json() : null;
	} catch {
		// Nothing listening, or too slow: that server is not there.
		return null;
	}
}

async function probeOllama(deps: ProbeDeps): Promise<Found> {
	const origin = deps.origins?.ollama ?? LOCAL_SERVERS.ollama.origin;
	const body = await getJson(deps, `${origin}/api/tags`);
	return body === null ? null : { server: "ollama", models: parseOllamaTags(body) };
}

async function probeLmStudio(deps: ProbeDeps): Promise<Found> {
	const origin = deps.origins?.lmstudio ?? LOCAL_SERVERS.lmstudio.origin;
	const body = await getJson(deps, `${origin}/v1/models`);
	return body === null ? null : { server: "lmstudio", models: parseOpenAIModels(body) };
}

async function probe8080(deps: ProbeDeps): Promise<Found> {
	const origin = deps.origins?.port8080 ?? LOCAL_SERVERS.llamacpp.origin;
	const body = await getJson(deps, `${origin}/v1/models`);
	return body === null ? null : { server: serverOn8080(body), models: parseOpenAIModels(body) };
}

export async function probeLocalModels(deps: ProbeDeps): Promise<ProbeResult> {
	const now = deps.now ?? (() => performance.now());
	const started = now();
	const found = await Promise.all([probeOllama(deps), probeLmStudio(deps), probe8080(deps)]);
	const answered = found.filter((f): f is NonNullable<Found> => f !== null);
	const models = answered
		.flatMap(({ server, models }) => models.map((model) => ({ server, model })))
		.slice(0, MAX_LOCAL_MODELS);
	const servers = answered.map((f) => f.server);
	return { models, servers, ms: Math.round((now() - started) * 10) / 10 };
}
