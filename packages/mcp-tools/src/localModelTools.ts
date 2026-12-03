/**
 * Models on the owner's machine (GET /api/v1/autopilot/models/local), as
 * the local runner last reported them. A coding agent picks one with
 * provider "local" and the modelId listed here.
 */
import { z } from "zod";
import type { LocalModelList } from "../../client/src/apiTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const localModel = z.object({
	modelId: z.string().describe("Pass as modelId, with provider local, to create_coding_agent"),
	server: z.enum(["ollama", "lmstudio", "llamacpp", "mlx"]),
	serverName: z.string(),
	reportedAt: z.number(),
});

export const LOCAL_MODEL_TOOLS = [
	tool({
		name: "list_local_models",
		title: "List local models",
		description:
			"Use it to find a free model on the owner's machine for a coding agent. Lists what the local runner found on 127.0.0.1 when it last probed (Ollama, LM Studio, llama.cpp or MLX): each modelId (<server>/<model>), its server and when it was reported. A modelId goes into create_coding_agent or update_coding_agent with provider local. Local models cost $0, never go through the cloud proxy, and run only on CodePanel's own loop on that machine. Empty until the runner (or codepanel local-models --probe) reports.",
		input: {},
		output: {
			provider: z.literal("local"),
			models: z.array(localModel),
			reportedAt: z.number().nullable(),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<LocalModelList>("GET", "/autopilot/models/local"),
	}),
];
