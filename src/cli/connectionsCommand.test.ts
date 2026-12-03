import { expect, test } from "bun:test";
import { CodePanelClient } from "@codepanel/client/client";
import { parseArgs, UsageError } from "./args";
import { executeConnections, formatConnections } from "./connectionsCommand";
import { errorText } from "./errorOutput";

const HASH = "c".repeat(64);

test("connections add takes a name, an environment, the tools and the server", () => {
	const { command } = parseArgs([
		"connections",
		"add",
		"issues",
		"--environment",
		"production",
		"--tools",
		"lookup, comment",
		"--read-only",
		"lookup",
		"--",
		"npx",
		"issues-mcp",
		"--stdio",
	]);
	expect(command).toEqual({
		kind: "connections.add",
		name: "issues",
		environment: "production",
		target: { command: "npx", args: ["issues-mcp", "--stdio"] },
		tools: ["lookup", "comment"],
		readOnly: ["lookup"],
		agentIds: undefined,
	});
	const remote = parseArgs([
		"connections",
		"add",
		"docs",
		"--environment",
		"dev",
		"--tools",
		"search",
		"--url",
		"https://mcp.example",
	]);
	expect(remote.command).toMatchObject({ target: { url: "https://mcp.example" } });
});

test("connections list and remove, and the mistakes add refuses", () => {
	expect(parseArgs(["connections"]).command).toEqual({ kind: "connections" });
	expect(parseArgs(["connections", "remove", "issues"]).command).toEqual({
		kind: "connections.remove",
		name: "issues",
	});
	const add = ["connections", "add", "x", "--environment", "dev"];
	expect(() => parseArgs([...add, "--", "npx"])).toThrow("--tools is required");
	expect(() => parseArgs([...add, "--tools", "a"])).toThrow("expected --url");
	expect(() => parseArgs([...add, "--tools", "a", "--read-only", "b", "--", "npx"])).toThrow(
		UsageError,
	);
	expect(() => parseArgs(["connections", "add", "x", "--tools", "a", "--", "npx"])).toThrow(
		"--environment",
	);
});

test("add pins each named tool by what the server lists now, then saves it", async () => {
	const bodies: unknown[] = [];
	const fetchImpl = (async (_url: string, init?: RequestInit) => {
		const body = JSON.parse(String(init?.body ?? "{}"));
		bodies.push(body);
		const connection = { ...body, id: "c1", url: null, agentIds: null, createdAt: 1, updatedAt: 1 };
		return new Response(JSON.stringify({ connection, replaced: null }), {
			headers: { "Content-Type": "application/json" },
		});
	}) as unknown as typeof fetch;
	const client = new CodePanelClient({
		url: "https://x.convex.site",
		token: `cpk_${"a".repeat(40)}`,
		fetch: fetchImpl,
	});
	const command = {
		kind: "connections.add",
		name: "issues",
		environment: "dev",
		target: { command: "npx", args: ["issues-mcp"] },
		tools: ["lookup"],
		readOnly: ["lookup"],
	} as const;
	const seen = [
		{ name: "lookup", description: "Look up.", hash: HASH },
		{ name: "comment", description: "Comment.", hash: "d".repeat(64) },
	];
	const result = await executeConnections(
		{ ...command, tools: [...command.tools], readOnly: [...command.readOnly] },
		client,
		async () => seen,
	);
	expect(bodies[0]).toEqual({
		name: "issues",
		environment: "dev",
		transport: "stdio",
		command: "npx",
		args: ["issues-mcp"],
		tools: [{ name: "lookup", hash: HASH, readOnly: true }],
	});
	expect(
		formatConnections({ ...command, tools: ["lookup"], readOnly: ["lookup"] }, result),
	).toContain("Undo: codepanel connections remove issues");
	const missing = { ...command, tools: ["nope"], readOnly: [] };
	await expect(executeConnections(missing, client, async () => seen)).rejects.toThrow(
		"lists no tool nope",
	);
});

test("a token's stdio add is refused; the error carries the owner's paste and the next: line", async () => {
	const nextAction =
		"ask the account owner to add it in the dashboard at https://cp.test/app/settings?section=mcp";
	const fetchImpl = (async () =>
		new Response(
			JSON.stringify({
				error: "A token cannot add or widen a connection that runs a local program (stdio).",
				code: "forbidden",
				fields: ["transport"],
				nextAction,
			}),
			{ status: 403, headers: { "Content-Type": "application/json" } },
		)) as unknown as typeof fetch;
	const client = new CodePanelClient({
		url: "https://x.convex.site",
		token: `cpk_${"a".repeat(40)}`,
		fetch: fetchImpl,
	});
	const command = {
		kind: "connections.add" as const,
		name: "issues",
		environment: "dev" as const,
		target: { command: "npx", args: ["issues-mcp"] },
		tools: ["lookup"],
		readOnly: [],
	};
	const seen = [{ name: "lookup", description: "Look up.", hash: HASH }];
	const error = await executeConnections(command, client, async () => seen).catch((e) => e);
	const text = errorText(error, false);
	expect(text).toContain("Add a local program:\n{");
	expect(text).toContain('"command":"npx"');
	expect(text).toContain(`"hash":"${HASH}"`);
	expect(text).toEndWith(`next: ${nextAction}`);
});

test("list marks a local program a token added as not started", () => {
	const connection = {
		id: "c1",
		name: "issues",
		transport: "stdio" as const,
		url: null,
		command: "npx",
		args: ["issues-mcp"],
		environment: "dev" as const,
		agentIds: null,
		tools: [],
		createdAt: 1,
		updatedAt: 1,
	};
	const list = (addedIn: "token" | "dashboard") =>
		formatConnections({ kind: "connections" }, { connections: [{ ...connection, addedIn }] });
	expect(list("token")).toContain("not started");
	expect(list("dashboard")).not.toContain("not started");
});
