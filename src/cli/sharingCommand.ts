import type { CodePanelClient } from "@codepanel/client/client";
import { type ShareInput, share, shareAction } from "@codepanel/client/sharing";
import { readSource } from "./input";
import { UsageError } from "./usageError";
export async function executeSharing(
	client: CodePanelClient,
	source?: string,
	signal?: AbortSignal,
) {
	if (!source) return share(client, { action: "list" });
	const raw = await readSource(source, signal);
	let input: ShareInput;
	try {
		input = shareAction.parse(JSON.parse(raw));
	} catch {
		throw new UsageError("Expected sharing JSON. See /docs/shared-results.");
	}
	return await share(client, input);
}
