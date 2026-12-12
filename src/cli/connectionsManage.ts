/**
 * The `codepanel connections` verbs that read or change a saved connection
 * through CodePanel's server, where its credential is:
 *
 *   codepanel connections check <name> | --url <https url>
 *   codepanel connections catalog [--category <c>]
 *   codepanel connections pause|resume <name>
 *   codepanel connections tool <name> <tool> [--approval allow|ask|off] [--read-only yes|no]
 *   codepanel connections approve <name> [tool...]
 *
 * `approve` checks the server, then pins each named tool (or, with none
 * named, every changed one) at the hash it lists now: what is approved is
 * what the server offered a moment ago.
 */
import type {
	ConnectionInspection,
	ConnectionList,
	ConnectionUpdated,
	ConnectorCatalog,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

const APPROVALS = ["allow", "ask", "off"] as const;
type Approval = (typeof APPROVALS)[number];
const YES_NO: Record<string, boolean> = { yes: true, true: true, no: false, false: false };

export type ManageCommand =
	| { kind: "connections.check"; name: string | null; url: string | null }
	| { kind: "connections.catalog"; category: string | null }
	| { kind: "connections.pause"; name: string; paused: boolean }
	| {
			kind: "connections.tool";
			name: string;
			tool: string;
			approval?: Approval;
			readOnly?: boolean;
	  }
	| { kind: "connections.approve"; name: string; tools: string[] };

export const MANAGE_VERBS = new Set(["check", "catalog", "pause", "resume", "tool", "approve"]);

interface FlagReader {
	flag(name: string): string | undefined;
}

function need(name: string | undefined, usage: string): string {
	if (!name) throw new UsageError(`expected connections ${usage}`);
	return name;
}

function parseTool(name: string | undefined, rest: string[], r: FlagReader): ManageCommand {
	const [tool, ...extra] = rest;
	noExtra(extra);
	const usage = "tool <name> <tool> [--approval allow|ask|off] [--read-only yes|no]";
	const approvalFlag = r.flag("approval");
	const approval = APPROVALS.find((a) => a === approvalFlag);
	if (approvalFlag !== undefined && approval === undefined)
		throw new UsageError(`--approval is one of ${APPROVALS.join(", ")}`);
	const readOnlyFlag = r.flag("read-only");
	const readOnly = readOnlyFlag === undefined ? undefined : YES_NO[readOnlyFlag];
	if (readOnlyFlag !== undefined && readOnly === undefined)
		throw new UsageError("--read-only is yes or no");
	if (approval === undefined && readOnly === undefined)
		throw new UsageError("give --approval, --read-only or both");
	return {
		kind: "connections.tool",
		name: need(name, usage),
		tool: need(tool, usage),
		...(approval ? { approval } : {}),
		...(readOnly !== undefined ? { readOnly } : {}),
	};
}

/** `verb` is one of MANAGE_VERBS; `name` and `rest` follow it. */
export function parseManage(
	verb: string,
	name: string | undefined,
	rest: string[],
	r: FlagReader,
): ManageCommand {
	if (verb === "check") {
		noExtra(rest);
		const url = r.flag("url") ?? null;
		if ((name === undefined) === (url === null))
			throw new UsageError("expected connections check <name> or --url <url>");
		return { kind: "connections.check", name: name ?? null, url };
	}
	if (verb === "catalog") {
		noExtra([name, ...rest].filter((x) => x !== undefined));
		return { kind: "connections.catalog", category: r.flag("category") ?? null };
	}
	if (verb === "pause" || verb === "resume") {
		noExtra(rest);
		return {
			kind: "connections.pause",
			name: need(name, `${verb} <name>`),
			paused: verb === "pause",
		};
	}
	if (verb === "tool") return parseTool(name, rest, r);
	return { kind: "connections.approve", name: need(name, "approve <name> [tool...]"), tools: rest };
}

type Inspection = ConnectionInspection["inspection"];
type Listed = Extract<Inspection, { status: "connected" }>["tools"][number];

function check(client: CodePanelClient, body: { name?: string; url?: string }) {
	return client.request<ConnectionInspection>("POST", "/autopilot/connections/inspect", body);
}

/** The tools `approve` pins: those named, else every one whose definition moved. */
function toApprove(
	command: ManageCommand & { kind: "connections.approve" },
	inspection: Inspection,
): Listed[] {
	if (inspection.status !== "connected")
		throw new UsageError(`${command.name}: ${inspection.message}`);
	if (command.tools.length === 0) return inspection.tools.filter((t) => t.pinned?.changed === true);
	const missing = command.tools.filter((n) => !inspection.tools.some((t) => t.name === n));
	if (missing.length > 0) throw new UsageError(`the server lists no tool ${missing.join(", ")}`);
	return inspection.tools.filter((t) => command.tools.includes(t.name));
}

async function approve(
	command: ManageCommand & { kind: "connections.approve" },
	client: CodePanelClient,
) {
	const { inspection } = await check(client, { name: command.name });
	const tools = toApprove(command, inspection);
	if (tools.length === 0) return { approved: [], inspection };
	const changes = tools.map((t) => ({
		name: t.name,
		hash: t.hash,
		description: t.description,
		inputSchema: t.inputSchema,
		annotations: t.annotations,
		...(t.pinned === null ? { approval: t.proposed.approval } : {}),
	}));
	const updated = await client.request<ConnectionUpdated>("POST", "/autopilot/connections/update", {
		name: command.name,
		tools: changes,
	});
	return { approved: tools.map((t) => t.name), ...updated };
}

export async function executeManage(
	command: ManageCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (command.kind) {
		case "connections.check":
			return check(
				client,
				command.name !== null ? { name: command.name } : { url: command.url ?? "" },
			);
		case "connections.catalog":
			return client.request<ConnectorCatalog>("GET", "/autopilot/connectors/catalog");
		case "connections.pause":
			return client.request<ConnectionUpdated>("POST", "/autopilot/connections/update", {
				name: command.name,
				paused: command.paused,
			});
		case "connections.tool": {
			const { tool, approval, readOnly } = command;
			return client.request<ConnectionUpdated>("POST", "/autopilot/connections/update", {
				name: command.name,
				tools: [
					{
						name: tool,
						...(approval ? { approval } : {}),
						...(readOnly !== undefined ? { readOnly } : {}),
					},
				],
			});
		}
		case "connections.approve":
			return approve(command, client);
	}
}

function toolLine(t: Listed): string {
	const state =
		t.pinned === null
			? `not pinned (would be ${t.proposed.approval})`
			: t.pinned.changed
				? "CHANGED: approve to use it"
				: t.pinned.approval;
	const ro = (t.pinned?.readOnly ?? t.proposed.readOnly) ? ", read-only" : "";
	return `  ${t.name}  ${state}${ro}`;
}

function formatInspection(inspection: Inspection): string {
	if (inspection.status === "failed") return `Failed: ${inspection.message}`;
	if (inspection.status === "needs_auth") {
		return `Needs sign-in${inspection.oauth ? " (OAuth)" : ""}: ${inspection.message}\nThe account owner signs in from Settings → Connectors; the credential never passes through an agent.`;
	}
	const missing =
		inspection.missing.length > 0 ? `\nNo longer listed: ${inspection.missing.join(", ")}` : "";
	const changed = inspection.tools.some((t) => t.pinned?.changed)
		? "\nApprove changed tools with codepanel connections approve <name>."
		: "";
	return `Connected to ${inspection.server.title ?? inspection.server.name} ${inspection.server.version}: ${inspection.tools.length} tools\n${inspection.tools.map(toolLine).join("\n")}${missing}${changed}`;
}

function formatCatalog(catalog: ConnectorCatalog, category: string | null): string {
	const entries =
		category === null ? catalog.entries : catalog.entries.filter((e) => e.category === category);
	if (entries.length === 0)
		return `No entries${category ? ` in ${category}; categories: ${catalog.categories.join(", ")}` : ""}.`;
	const line = (e: ConnectorCatalog["entries"][number]) =>
		`  ${e.id.padEnd(14)} ${e.name} [${e.category}, ${e.auth}] ${e.url}${e.connected ? `  (connected as ${e.connected})` : ""}`;
	return `${entries.map(line).join("\n")}\nAdd one: codepanel connections add <name> --environment dev --url <url> (OAuth and token sign-ins are finished in the browser).`;
}

type View = ConnectionList["connections"][number];

function changeLine(before: View, after: View): string {
	const status = after.nextAction ? `${after.status}: ${after.nextAction}` : after.status;
	const undo =
		before.paused !== after.paused
			? `\nUndo: codepanel connections ${before.paused ? "pause" : "resume"} ${after.name}`
			: "";
	return `${after.name} is ${status}${undo}`;
}

export function formatManage(command: ManageCommand, result: unknown): string {
	switch (command.kind) {
		case "connections.check":
			return formatInspection((result as ConnectionInspection).inspection);
		case "connections.catalog":
			return formatCatalog(result as ConnectorCatalog, command.category);
		case "connections.pause":
		case "connections.tool": {
			const { before, after } = result as ConnectionUpdated;
			const tool =
				command.kind === "connections.tool"
					? after.tools.find((t) => t.name === command.tool)
					: undefined;
			const toolText = tool
				? `\n${tool.name}: ${tool.approval}${tool.readOnly ? ", read-only" : ""}`
				: "";
			return `${changeLine(before, after)}${toolText}`;
		}
		case "connections.approve": {
			const r = result as { approved: string[]; after?: View };
			if (r.approved.length === 0) return `Nothing to approve on ${command.name}: no tool changed.`;
			return `Approved ${r.approved.join(", ")} at their current definitions.${r.after ? `\n${r.after.name} is ${r.after.status}` : ""}`;
		}
	}
}
