import type { CodePanelClient } from "@codepanel/client/client";
import { type ConversationInput, conversation } from "@codepanel/client/conversations";
import { readSource } from "./input";
import { UsageError } from "./usageError";

export async function executeConversation(
	client: CodePanelClient,
	source?: string,
	signal?: AbortSignal,
) {
	if (!source) return conversation(client, { action: "list" });
	const raw = await readSource(source, signal);
	let input: ConversationInput;
	try {
		input = JSON.parse(raw) as ConversationInput;
	} catch {
		throw new UsageError("Expected conversation JSON from a file or stdin.");
	}
	return conversation(client, input);
}
