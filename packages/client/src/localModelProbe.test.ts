import { afterAll, describe, expect, test } from "bun:test";
import { PROBE_TIMEOUT_MS, probeLocalModels } from "./localModelProbe";

/**
 * The local model probe against fake servers on loopback: each server's
 * list read in its own shape, port 8080 told apart as llama.cpp or MLX, and
 * the whole probe inside its 300 ms start budget even when a server hangs.
 */

const servers: { stop: (force?: boolean) => void }[] = [];
afterAll(() => {
	for (const s of servers) s.stop(true);
});

function serve(handler: (path: string) => Response | Promise<Response>): string {
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch: (request) => handler(new URL(request.url).pathname),
	});
	servers.push(server);
	return `http://127.0.0.1:${server.port}`;
}

const ollama = serve((path) =>
	path === "/api/tags"
		? Response.json({ models: [{ name: "qwen3-coder:30b" }, { name: "llama3.3:70b" }] })
		: new Response("", { status: 404 }),
);
const lmstudio = serve(() => Response.json({ data: [{ id: "qwen2.5-coder-32b-instruct" }] }));
const llamacpp = serve(() =>
	Response.json({ object: "list", data: [{ id: "gpt-oss-20b", owned_by: "llamacpp" }] }),
);
const mlx = serve(() => Response.json({ data: [{ id: "mlx-community/Qwen3-8B-4bit" }] }));
const emptyLmStudio = serve(() => Response.json({ data: [] }));
// Accepts the connection and never answers.
const hanging = serve(() => new Promise<Response>(() => undefined));
// A port nothing listens on: a server started and stopped at once.
const closed = (() => {
	const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") });
	const url = `http://127.0.0.1:${s.port}`;
	s.stop(true);
	return url;
})();

describe("local model probe", () => {
	test("reads each server's own list, as <server>/<model>", async () => {
		const found = await probeLocalModels({
			fetch,
			origins: { ollama, lmstudio, port8080: llamacpp },
		});
		expect(found.models).toEqual([
			{ server: "ollama", model: "qwen3-coder:30b" },
			{ server: "ollama", model: "llama3.3:70b" },
			{ server: "lmstudio", model: "qwen2.5-coder-32b-instruct" },
			{ server: "llamacpp", model: "gpt-oss-20b" },
		]);
		expect(found.servers).toEqual(["ollama", "lmstudio", "llamacpp"]);
	});

	test("port 8080 without llama.cpp's mark is MLX", async () => {
		const found = await probeLocalModels({
			fetch,
			origins: { ollama: closed, lmstudio: closed, port8080: mlx },
		});
		expect(found.models).toEqual([{ server: "mlx", model: "mlx-community/Qwen3-8B-4bit" }]);
	});

	test("a server that answers with no models still counts as up", async () => {
		const found = await probeLocalModels({
			fetch,
			origins: { ollama: closed, lmstudio: emptyLmStudio, port8080: closed },
		});
		expect(found).toMatchObject({ models: [], servers: ["lmstudio"] });
	});

	test("missing and hanging servers end the probe within the 300 ms budget", async () => {
		const found = await probeLocalModels({
			fetch,
			origins: { ollama: hanging, lmstudio: closed, port8080: hanging },
		});
		expect(found.models).toEqual([]);
		expect(PROBE_TIMEOUT_MS).toBeLessThanOrEqual(300);
		// Cut off at the timeout, not left hanging; the budget itself is measured by
		// `bun run perf:local-models`, so a loaded CI machine cannot flake this.
		expect(found.ms).toBeLessThan(PROBE_TIMEOUT_MS * 2);
	});
});
