// Kept apart from client.ts because it reads the disk: the remote MCP endpoint
// bundles client.ts into the API Worker, which has no access to the local config file.
import { type ClientConfig, configFromEnv } from "./client";
import { loadCredentials } from "./credentials";

/** `configFromEnv` with the saved login read from disk. */
export async function loadConfig(
	env: Record<string, string | undefined> = process.env,
): Promise<ClientConfig> {
	return configFromEnv(env, await loadCredentials(env));
}
