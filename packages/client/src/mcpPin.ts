/**
 * An MCP tool's pin: SHA-256 over its name, description and schemas as
 * canonical JSON (object keys sorted at every depth), so the same
 * definition always hashes the same whatever order a server emits its keys
 * in, and any change to what the model is told or may send changes it.
 * Runtime-neutral (Web Crypto) and free of SDK imports, so the CLI that
 * pins a tool and the runner that checks it (packages/agent/src/mcp/) agree.
 */

/** A tool definition as a server lists it; only these fields are hashed. */
export interface PinnableTool {
	name: string;
	description?: string;
	inputSchema?: unknown;
	outputSchema?: unknown;
}

/** JSON with every object's keys sorted; `undefined` members are dropped, as JSON.stringify does. */
export function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v ?? null)).join(",")}]`;
	if (value !== null && typeof value === "object") {
		const entries = Object.entries(value as Record<string, unknown>)
			.filter(([, v]) => v !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
		return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
	}
	return JSON.stringify(value) ?? "null";
}

export async function toolHash(tool: PinnableTool): Promise<string> {
	const hashed = {
		name: tool.name,
		description: tool.description ?? "",
		inputSchema: tool.inputSchema ?? null,
		outputSchema: tool.outputSchema ?? null,
	};
	const bytes = new TextEncoder().encode(canonicalJson(hashed));
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
