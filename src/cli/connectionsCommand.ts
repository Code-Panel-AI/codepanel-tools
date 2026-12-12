/**
 * `codepanel connections`: the agent app's MCP connections
 * (GET/POST /api/v1/autopilot/connections).
 *
 *   codepanel connections
 *   codepanel connections add <name> --environment dev|staging|production --tools a,b
 *       [--read-only a] [--agents id,id] (--url <https url> | -- <command> [args...])
 *   codepanel connections remove <name>
 *   (check, catalog, pause, resume, tool and approve: connectionsManage.ts)
 *
 * `add` starts or calls the server here first and pins each named tool by
 * the hash of what it lists now, so what is approved is what was seen.
 * `add --url` without --tools saves the server unpinned and has
 * CodePanel's server check it with any credential the owner entered in the
 * browser; that check pins every listed tool, each asking first. A
 * production connection
 * offers a run only the tools marked read-only (--read-only names them).
 * Adding a name that exists replaces it. A token adds http connections; a local program
 * (`-- <command>`) is refused unless it only narrows one the owner added,
 * and the refusal prints what the owner pastes in the dashboard.
 */
import type {
	ConnectionAdded,
	ConnectionList,
	ConnectionRemoved,
} from "@codepanel/client/apiTypes";
import { type CodePanelClient, CodePanelError } from "@codepanel/client/client";
import {
	type InspectedTool,
	type InspectTarget,
	inspectServer,
} from "@codepanel/client/mcpInspect";
import {
	executeManage,
	formatManage,
	MANAGE_VERBS,
	type ManageCommand,
	parseManage,
} from "./connectionsManage";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

const ENVIRONMENTS = ["dev", "staging", "production"] as const;
type Environment = (typeof ENVIRONMENTS)[number];
const HASH_SHOWN = 12;
const FORBIDDEN = 403;

export type ConnectionsCommand =
	| { kind: "connections" }
	| {
			kind: "connections.add";
			name: string;
			environment: Environment;
			target: InspectTarget;
			tools: string[];
			readOnly: string[];
			agentIds?: string[];
	  }
	| { kind: "connections.remove"; name: string }
	| ManageCommand;

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

function list(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s !== "");
}

function environmentOf(value: string | undefined): Environment {
	const found = ENVIRONMENTS.find((e) => e === value);
	if (!found) throw new UsageError(`--environment is required: ${ENVIRONMENTS.join(", ")}`);
	return found;
}

function parseAdd(name: string | undefined, rest: string[], r: FlagReader): ConnectionsCommand {
	if (!name) throw new UsageError("expected connections add <name>");
	const url = r.flag("url");
	const [command, ...args] = rest;
	if (url !== undefined && command !== undefined) {
		throw new UsageError("give either --url or a command after --, not both");
	}
	if (url === undefined && command === undefined) {
		throw new UsageError("expected --url <url> or -- <command> [args...]");
	}
	const tools = list(r.flag("tools"));
	if (tools.length === 0 && url === undefined)
		throw new UsageError("--tools is required for a local program: the tools to approve");
	const readOnly = list(r.flag("read-only"));
	const stray = readOnly.filter((t) => !tools.includes(t));
	if (stray.length > 0)
		throw new UsageError(`--read-only names tools not in --tools: ${stray.join(", ")}`);
	const agents = r.flag("agents");
	if (agents !== undefined && list(agents).length === 0) {
		throw new UsageError(
			"--agents needs at least one coding agent id; leave it out to grant every agent",
		);
	}
	return {
		kind: "connections.add",
		name,
		environment: environmentOf(r.flag("environment")),
		target: url !== undefined ? { url } : { command: command ?? "", args },
		tools,
		readOnly,
		agentIds: agents === undefined ? undefined : list(agents),
	};
}

/** `positionals` are what follows `connections`. */
export function parseConnections(positionals: string[], r: FlagReader): ConnectionsCommand {
	const [verb, name, ...rest] = positionals;
	if (verb === undefined || verb === "list") {
		noExtra(verb === undefined ? [] : [name, ...rest].filter((x) => x !== undefined));
		return { kind: "connections" };
	}
	if (verb === "remove") {
		noExtra(rest);
		if (!name) throw new UsageError("expected connections remove <name>");
		return { kind: "connections.remove", name };
	}
	if (verb === "add") return parseAdd(name, rest, r);
	if (MANAGE_VERBS.has(verb)) return parseManage(verb, name, rest, r);
	throw new UsageError(
		`expected connections, or connections add, remove or one of ${[...MANAGE_VERBS].join(", ")}`,
	);
}

function pins(command: ConnectionsCommand & { kind: "connections.add" }, seen: InspectedTool[]) {
	const missing = command.tools.filter((t) => !seen.some((s) => s.name === t));
	if (missing.length > 0) {
		const offered = seen.map((s) => s.name).join(", ") || "none";
		throw new UsageError(`the server lists no tool ${missing.join(", ")}; it lists: ${offered}`);
	}
	return command.tools.map((name) => ({
		name,
		hash: seen.find((s) => s.name === name)?.hash ?? "",
		readOnly: command.readOnly.includes(name),
	}));
}

export async function executeConnections(
	command: ConnectionsCommand,
	client: CodePanelClient,
	inspect: (target: InspectTarget) => Promise<InspectedTool[]> = inspectServer,
): Promise<unknown> {
	if (command.kind === "connections") {
		return client.request<ConnectionList>("GET", "/autopilot/connections");
	}
	if (command.kind === "connections.remove") {
		return client.request<ConnectionRemoved>("POST", "/autopilot/connections/remove", {
			name: command.name,
		});
	}
	if (command.kind !== "connections.add") return executeManage(command, client);
	if (command.tools.length === 0) return addUnpinned(command, client);
	const tools = pins(command, await inspect(command.target));
	const where =
		"url" in command.target
			? { transport: "http", url: command.target.url }
			: { transport: "stdio", command: command.target.command, args: command.target.args };
	const body = {
		name: command.name,
		environment: command.environment,
		...where,
		tools,
		agentIds: command.agentIds,
	};
	return client.request<ConnectionAdded>("POST", "/autopilot/connections", body).catch((error) => {
		throw ownerHandoff(error, body) ?? error;
	});
}

/**
 * An http server added without --tools: saved unpinned, then checked from
 * CodePanel's server, whose first successful check pins what it lists. A
 * server that needs a sign-in answers needs_auth with the page to send the
 * owner to.
 */
async function addUnpinned(
	command: ConnectionsCommand & { kind: "connections.add" },
	client: CodePanelClient,
) {
	const url = "url" in command.target ? command.target.url : "";
	const added = await client.request<ConnectionAdded>("POST", "/autopilot/connections", {
		name: command.name,
		environment: command.environment,
		transport: "http",
		url,
		tools: [],
		agentIds: command.agentIds,
	});
	await client.request("POST", "/autopilot/connections/inspect", { name: command.name });
	const { connections } = await client.request<ConnectionList>("GET", "/autopilot/connections");
	return {
		...added,
		connection: connections.find((c) => c.name === command.name) ?? added.connection,
	};
}

/**
 * A token cannot add a local program (stdio), so the server refuses it with
 * the dashboard as nextAction. The pins were just taken here, where the
 * program runs, so the refusal carries them for the owner to paste in the
 * dashboard instead of inspecting the program again.
 */
function ownerHandoff(error: unknown, body: { transport: string }): CodePanelError | null {
	if (!(error instanceof CodePanelError) || error.status !== FORBIDDEN) return null;
	if (body.transport !== "stdio" || error.code !== "forbidden") return null;
	const paste = `The account owner pastes this in Settings → Connectors → Local program:\n${JSON.stringify(body)}`;
	return new CodePanelError(error.status, `${error.message}\n${paste}`, error.details);
}

type View = ConnectionList["connections"][number];

function describe(c: View): string {
	const where = c.transport === "http" ? c.url : [c.command, ...c.args].join(" ");
	const agents = c.agentIds === null ? "every agent" : `agents ${c.agentIds.join(", ")}`;
	const tools = c.tools
		.map(
			(t) =>
				`${t.name}${t.readOnly ? " (read-only)" : ""}${t.approval === "allow" ? "" : ` [${t.approval}]`}`,
		)
		.join(", ");
	const held =
		c.transport === "stdio" && c.addedIn !== "dashboard"
			? "\n  not started: a token added this local program; the owner adds it again in the dashboard"
			: "";
	const next = c.nextAction ? `\n  next: ${c.nextAction}` : "";
	const auth = c.auth.wag ? "signs in as each run (WAG)" : `auth ${c.auth.kind}`;
	return `${c.name} [${c.status}, ${c.environment}, ${c.transport}, ${auth}] ${where}\n  granted to ${agents}; tools: ${tools || "none"}${held}${next}`;
}

/** The add command that brings a removed connection back, from its endpoint and tool names. */
function restoreCommand(c: View): string {
	const tools = c.tools.map((t) => t.name).join(",");
	const readOnly = c.tools
		.filter((t) => t.readOnly)
		.map((t) => t.name)
		.join(",");
	const agents = c.agentIds === null ? "" : ` --agents ${c.agentIds.join(",")}`;
	if (c.auth.wag) {
		// Signing in as each run is the owner's to set again, in the browser, as a credential is.
		return `codepanel connections add ${c.name} --environment ${c.environment}${agents} --url ${c.url}  (then the owner sets Authenticate with WAG in Settings → Connectors)`;
	}
	const flags = `--environment ${c.environment} --tools ${tools}${readOnly ? ` --read-only ${readOnly}` : ""}${agents}`;
	const where =
		c.transport === "http" ? `--url ${c.url}` : `-- ${[c.command, ...c.args].join(" ")}`;
	return `codepanel connections add ${c.name} ${flags} ${where}`;
}

function pinned(c: View): string {
	return c.tools.map((t) => `  ${t.name}  ${t.hash.slice(0, HASH_SHOWN)}`).join("\n");
}

export function formatConnections(command: ConnectionsCommand, result: unknown): string {
	if (command.kind === "connections") {
		const { connections } = result as ConnectionList;
		if (connections.length === 0)
			return "No MCP connections. Add one with codepanel connections add.";
		return connections.map(describe).join("\n");
	}
	if (command.kind === "connections.remove") {
		const { removed } = result as ConnectionRemoved;
		const restore =
			removed.transport === "stdio"
				? `${restoreCommand(removed)}\n(a local program: the token's add prints what the account owner pastes in the dashboard.)`
				: `${restoreCommand(removed)}\n(add inspects the server again and pins what it lists now.)`;
		return `Removed ${describe(removed)}\nTo restore it: ${restore}`;
	}
	if (command.kind !== "connections.add") return formatManage(command, result);
	const { connection, replaced } = result as ConnectionAdded;
	const verb = replaced === null ? "Added" : "Replaced";
	const status = connection.nextAction
		? `\nStatus: ${connection.status}. ${connection.nextAction}`
		: "";
	const undo =
		replaced === null
			? `Undo: codepanel connections remove ${connection.name}`
			: "The previous pins are in the --json output's replaced field.";
	return `${verb} ${describe(connection)}\nPinned:\n${pinned(connection) || "  nothing yet"}${status}\n${undo}`;
}
