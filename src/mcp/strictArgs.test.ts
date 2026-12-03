/**
 * Strict arguments through the SDK's own client and server, settings first: an
 * argument the tool does not declare is refused by name before any request
 * is made, instead of being dropped and answered ok with nothing changed.
 */

import { expect, test } from "bun:test";
import { CodePanelClient } from "@codepanel/client/client";
import { SERVER_INFO } from "@codepanel/mcp-tools/shared";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./register";

async function linked() {
	const requests: Array<{ url: string; body: unknown }> = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		requests.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
		return new Response(JSON.stringify({ ok: true, reviewSwitches: {} }), {
			headers: { "content-type": "application/json" },
		});
	}) as unknown as typeof fetch;
	const server = new McpServer(SERVER_INFO);
	registerTools(
		server,
		new CodePanelClient({ url: "http://localhost", token: "cpk_test", fetch: fetchImpl }),
	);
	const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "strict", version: "1" });
	await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
	return { client, requests };
}

const text = (result: Awaited<ReturnType<Client["callTool"]>>) =>
	(result.content as Array<{ type: string; text?: string }>).map((c) => c.text ?? "").join("\n");

test("an undeclared key is refused by name and nothing is sent", async () => {
	const { client, requests } = await linked();
	const result = await client.callTool({
		name: "update_repo_settings",
		arguments: { repo: "acme/app", convergance: { settleAfterGreen: true } },
	});
	expect(result.isError).toBe(true);
	expect(text(result)).toContain("convergance");
	expect(requests).toEqual([]);
});

test("declared keys still go through", async () => {
	const { client, requests } = await linked();
	const result = await client.callTool({
		name: "update_repo_settings",
		arguments: { repo: "acme/app", convergence: { settleAfterGreen: true } },
	});
	expect(result.isError).not.toBe(true);
	expect(requests.map((r) => r.body)).toEqual([
		{ repo: "acme/app", convergence: { settleAfterGreen: true } },
	]);
});

test("an undeclared key inside a settings object is refused by name too", async () => {
	const { client, requests } = await linked();
	for (const args of [
		{ convergence: { settleAfterGren: true } },
		{ autoFix: { mode: "blocking", maxAtempts: 2 } },
		{ crossFamilyReview: { enabled: true, enabeld: true } },
	]) {
		const result = await client.callTool({
			name: "update_repo_settings",
			arguments: { repo: "acme/app", ...args },
		});
		expect(result.isError).toBe(true);
		const misspelled = Object.keys(Object.values(args)[0] as object).at(-1) ?? "";
		expect(text(result)).toContain(`Unrecognized key: "${misspelled}"`);
	}
	expect(requests).toEqual([]);
});

test("a non-settings tool is strict too: a misspelled filter names the key it meant", async () => {
	const { client, requests } = await linked();
	const result = await client.callTool({
		name: "list_findings",
		arguments: { repo: "acme/app", pr: 7, includeResolve: true },
	});
	expect(result.isError).toBe(true);
	expect(text(result)).toContain('"includeResolve" (did you mean "includeResolved"?)');
	expect(requests).toEqual([]);
});
