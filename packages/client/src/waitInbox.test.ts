import { expect, test } from "bun:test";
import { CodePanelClient } from "./client";
import { readInbox } from "./waitInbox";

test("a server applying only the project filter cannot supply permission targets to a questions reader", async () => {
	const client = new CodePanelClient({
		url: "http://localhost",
		token: "test",
		fetch: Object.assign(
			async () =>
				Response.json({
					scoped: true,
					items: [{ kind: "permission", targets: [{ runId: "run", interruptId: "grant" }] }],
				}),
			{ preconnect: () => {} },
		),
	});
	await expect(readInbox(client, { repo: "alice/app", category: "questions" })).rejects.toThrow(
		"did not apply the Inbox filters",
	);
});
