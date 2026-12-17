import type { paths } from "./api/openapi.gen";
import type { CodePanelClient } from "./client";

type Route = paths["/api/v1/conversations"]["post"];
export type ConversationInput = Route["requestBody"]["content"]["application/json"];
export type Conversation = Route["responses"][200]["content"]["application/json"];
export const MIN_CHAT_SEARCH = 3;
export const MAX_CHAT_SEARCH = 120;

export const conversation = async (client: CodePanelClient, input: ConversationInput) => {
	if (input.action === "list" && input.search !== undefined) {
		const length = typeof input.search === "string" ? input.search.trim().length : 0;
		if (length < MIN_CHAT_SEARCH || length > MAX_CHAT_SEARCH)
			throw new Error(`Search chats with ${MIN_CHAT_SEARCH}–${MAX_CHAT_SEARCH} characters.`);
	}
	const quote = input.action === "list" && input.search === undefined && input.cursor === undefined;
	return client.request<Conversation>(
		"POST",
		quote ? "/conversations?budget=preview" : "/conversations",
		{ ...input },
	);
};
