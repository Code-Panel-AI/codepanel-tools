/**
 * Lists an MCP server's tools with their pins, for `codepanel connections
 * add`: the owner sees what each tool says before approving it, and the
 * hash pinned is the one the runner checks (mcpPin.ts). A stdio server is
 * started in a throwaway directory, its cwd and HOME, with PATH; the SDK adds LOGNAME, SHELL, TERM
 * and USER from this process, none of them a secret, and nothing else, so
 * no token in this environment reaches it. It is stopped as soon as it has
 * listed its tools.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { type PinnableTool, toolHash } from "./mcpPin";

export type InspectTarget = { url: string } | { command: string; args: readonly string[] };

export interface InspectedTool {
	name: string;
	description: string;
	hash: string;
}

/** Pages read before a server's list is taken as endless. */
const MAX_PAGES = 20;
const CLIENT_INFO = { name: "codepanel-cli", version: "1.0.0" };
/** How long a server has to answer the handshake and list its tools. */
export const INSPECT_TIMEOUT_MS = 30_000;

/** The work, or a rejection once the time is up, so the caller's cleanup always runs. */
function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`the MCP server did not answer within ${ms / 1000} s`)),
			ms,
		);
	});
	return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

async function listAll(client: Client): Promise<PinnableTool[]> {
	const tools: PinnableTool[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const result = await client.listTools(cursor === undefined ? undefined : { cursor });
		tools.push(...result.tools);
		cursor = result.nextCursor;
		if (cursor === undefined) return tools;
	}
	throw new Error("the server's tool list did not end");
}

function transportFor(target: InspectTarget, home: string): Transport {
	if ("url" in target) return new StreamableHTTPClientTransport(new URL(target.url));
	return new StdioClientTransport({
		command: target.command,
		args: [...target.args],
		env: { PATH: process.env.PATH ?? "", HOME: home },
		// As the runner does: an empty directory of its own, so the listing matches a run's.
		cwd: home,
		stderr: "ignore",
	});
}

export async function inspectServer(
	target: InspectTarget,
	timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<InspectedTool[]> {
	const home = mkdtempSync(join(tmpdir(), "codepanel-mcp-"));
	const client = new Client(CLIENT_INFO);
	try {
		await inTime(client.connect(transportFor(target, home)), timeoutMs);
		const tools = await inTime(listAll(client), timeoutMs);
		return await Promise.all(
			tools.map(async (t) => ({
				name: t.name,
				description: t.description ?? "",
				hash: await toolHash(t),
			})),
		);
	} finally {
		await client.close();
		rmSync(home, { recursive: true, force: true });
	}
}
