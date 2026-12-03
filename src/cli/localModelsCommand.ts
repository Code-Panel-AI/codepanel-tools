/**
 * `codepanel local-models [--probe]`: the models on this machine a coding
 * agent can run on for $0 (GET /api/v1/autopilot/models/local, as the MCP
 * list_local_models tool). `--probe` looks at 127.0.0.1 first (Ollama, LM
 * Studio, llama.cpp, MLX; packages/client/src/localModelProbe.ts) and reports what it
 * finds (POST /tasks/runner/models, tasks:write), as the local runner does
 * when it starts.
 */
import type { LocalModelList } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { probeLocalModels } from "@codepanel/client/localModelProbe";
import { noExtra } from "./tokens";

export type LocalModelsCommand = { kind: "local-models"; probe: boolean };

interface FlagReader {
	bool(name: string): boolean;
}

export function parseLocalModels(positionals: string[], r: FlagReader): LocalModelsCommand {
	noExtra(positionals);
	return { kind: "local-models", probe: r.bool("probe") };
}

export async function executeLocalModels(
	command: LocalModelsCommand,
	client: CodePanelClient,
	probeFetch: typeof fetch = fetch,
): Promise<unknown> {
	if (!command.probe) return client.request<LocalModelList>("GET", "/autopilot/models/local");
	const found = await probeLocalModels({ fetch: probeFetch });
	return client.request<LocalModelList>("POST", "/tasks/runner/models", { models: found.models });
}

export function formatLocalModels(result: unknown): string {
	const { models } = result as LocalModelList;
	if (models.length === 0) {
		return "No local models reported. Start Ollama, LM Studio, llama.cpp or MLX, then run codepanel local-models --probe.";
	}
	return models.map((m) => `${m.modelId} (${m.serverName}, $0, on this machine)`).join("\n");
}
