/**
 * Models served on the owner's own machine (step 13b on #516): Ollama, LM Studio,
 * llama.cpp's server and MLX's, each found by a probe of its default port on
 * 127.0.0.1 (packages/client/src/localModelProbe.ts). They cost $0 and never go
 * through the cloud proxy: the local runner calls them on loopback
 * (packages/agent/src/loop/localModel.ts). A coding agent names one as provider
 * `local` and model `<server>/<model>`, for example `ollama/qwen3-coder:30b`. Pure,
 * so the runner, the CLI and the API share it.
 */

export const LOCAL_PROVIDER = "local";

/** Most models one report keeps; a probe keeps the first this many it finds. */
export const MAX_LOCAL_MODELS = 200;

export const LOCAL_SERVER_NAMES = ["ollama", "lmstudio", "llamacpp", "mlx"] as const;
export type LocalServer = (typeof LOCAL_SERVER_NAMES)[number];

/** Each server: what people call it, and its default address (each server's own docs). */
export const LOCAL_SERVERS: Readonly<Record<LocalServer, { name: string; origin: string }>> = {
	ollama: { name: "Ollama", origin: "http://127.0.0.1:11434" },
	lmstudio: { name: "LM Studio", origin: "http://127.0.0.1:1234" },
	// llama.cpp's llama-server and mlx_lm.server both default to 8080; one probe tells them apart.
	llamacpp: { name: "llama.cpp", origin: "http://127.0.0.1:8080" },
	mlx: { name: "MLX", origin: "http://127.0.0.1:8080" },
};

/** Every server speaks OpenAI Chat Completions under /v1, Ollama included. */
export function localChatUrl(server: LocalServer): string {
	return `${LOCAL_SERVERS[server].origin}/v1/chat/completions`;
}

export function isLocalServer(value: string): value is LocalServer {
	return (LOCAL_SERVER_NAMES as readonly string[]).includes(value);
}

/** Longest model name kept from a server's list. */
const MAX_MODEL_CHARS = 200;

/** A coding agent's local model id, `<server>/<model>`, split; null when it is not one. */
export function parseLocalModelId(modelId: string): { server: LocalServer; model: string } | null {
	const slash = modelId.indexOf("/");
	if (slash <= 0) return null;
	const server = modelId.slice(0, slash);
	const model = modelId.slice(slash + 1);
	if (!isLocalServer(server) || !model || model.length > MAX_MODEL_CHARS) return null;
	return { server, model };
}

export function localModelId(server: LocalServer, model: string): string {
	return `${server}/${model}`;
}

export interface LocalModelReport {
	server: LocalServer;
	model: string;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
	value !== null && typeof value === "object" && !Array.isArray(value);

function names(list: unknown, key: "name" | "id"): string[] {
	if (!Array.isArray(list)) return [];
	return list
		.map((item) => (isObject(item) ? item[key] : undefined))
		.filter((name): name is string => typeof name === "string" && name.length > 0)
		.filter((name) => name.length <= MAX_MODEL_CHARS);
}

/** Ollama's GET /api/tags: `{ models: [{ name }] }`. */
export function parseOllamaTags(body: unknown): string[] {
	return isObject(body) ? names(body.models, "name") : [];
}

/** An OpenAI-style GET /v1/models: `{ data: [{ id, owned_by? }] }`. */
export function parseOpenAIModels(body: unknown): string[] {
	return isObject(body) ? names(body.data, "id") : [];
}

/** Port 8080's server: llama.cpp marks its models `owned_by: "llamacpp"`; MLX does not. */
export function serverOn8080(body: unknown): "llamacpp" | "mlx" {
	const data = isObject(body) && Array.isArray(body.data) ? body.data : [];
	const owned = data.some((m) => isObject(m) && m.owned_by === "llamacpp");
	return owned ? "llamacpp" : "mlx";
}
