/**
 * Asking the admin console a question (`codepanel admin ask`): one question,
 * answered from the same admin reads the dashboard shows. Needs an admin
 * token, as AdminClient does; types come from the API's contract.
 */

import type { ApiAnswer } from "./api/client";
import type { CodePanelClient } from "./client";

export type AdminAskAnswer = ApiAnswer<"/api/v1/admin/ask", "post">;

export function askConsole(client: CodePanelClient, question: string): Promise<AdminAskAnswer> {
	return client.request<AdminAskAnswer>("POST", "/admin/ask", {
		messages: [{ role: "user", content: question }],
	});
}
