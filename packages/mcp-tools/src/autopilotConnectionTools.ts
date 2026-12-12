/**
 * The agent app's MCP connections: the servers a run may call, each tool
 * pinned by the hash of its definition (GET /autopilot/connections and the
 * agents:write POSTs next to it; autopilotConnectorTools.ts has the rest). Adding a name that exists replaces it,
 * and every write answers with what was there before, so one more call
 * undoes it.
 */
import { z } from "zod";
import type { ConnectionAdded, ConnectionList, ConnectionRemoved } from "../../client/src/apiTypes";
import { CONNECTION_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { CONNECTION_LIST_OUTPUT, compactConnection, connectionView } from "./autopilotViews";
import { tool } from "./define";
import { detailInput, pageInput, pageOf } from "./listPage";

const name = z
	.string()
	.describe(
		"Connection name, unique per account: 1-32 lower-case letters, digits and single dashes. A run sees its tools as mcp__<name>__<tool>.",
	);
const pin = z.object({
	name: z.string().describe("The tool's name as the server lists it"),
	hash: z
		.string()
		.describe(
			"SHA-256 hex pin of the tool's definition, as check_connection reports it or codepanel connections add prints it",
		),
	readOnly: z
		.boolean()
		.optional()
		.describe("Marks the tool read-only; on production only these are offered. Default false"),
	approval: z
		.enum(["allow", "ask", "off"])
		.optional()
		.describe("allow (default): runs call it; ask: a run asks first; off: never offered"),
});

export const AUTOPILOT_CONNECTION_TOOLS = [
	tool({
		name: "list_connections",
		title: "List MCP connections",
		description:
			"Use it to see which MCP servers and tools agent app runs may call, by name, and how each stands. Compact by default: id, name, transport (http|stdio), url or command, environment (dev|staging|production), agentIds (null: granted to every coding agent's runs), addedIn (dashboard|token: the runner starts a stdio connection only when dashboard), status (connected, changed: a tool's definition moved, needs_auth, failed, paused or unchecked), paused, auth.kind (none, bearer, headers, oauth or wag; never the value), nextAction (what fixes the status), and tools: the allow-list, each with name, readOnly and approval (allow, ask or off). detail: true adds each tool's hash (its pinned definition), description and schema, the stdio args, the last check and timestamps. A run reaches a remote server only through CodePanel's gateway, which holds the credential and offers only tools that are pinned, not off, whose definition still matches the hash, and on production only the read-only ones. Paged: limit (default 20, at most 50) and cursor (nextCursor from the page before); total counts every connection.",
		input: {
			detail: detailInput("each tool's pinned hash, stdio args and timestamps"),
			...pageInput,
		},
		output: CONNECTION_LIST_OUTPUT,
		writes: false,
		recover: READ_RECOVERY,
		run: async (c, { detail, ...page }) => {
			const { connections } = await c.request<ConnectionList>("GET", "/autopilot/connections");
			const { page: shown, total, nextCursor } = pageOf(connections, page);
			return { connections: detail ? shown : shown.map(compactConnection), total, nextCursor };
		},
	}),
	tool({
		name: "add_connection",
		title: "Add MCP connection",
		description:
			"Use it to let agent app runs call an MCP server's tools (any Model Context Protocol server). Pass name, transport (http with an https url, or stdio with command and args), environment (dev|staging|production; production offers runs only the read-only tools) and tools, the allow-list of { name, hash, readOnly, approval? }; hash pins the tool's definition as check_connection reports it (http) or `codepanel connections add` prints it (stdio). tools may be empty for an http server: call check_connection next, and its first successful check pins every listed tool, each asking first. catalogId names a directory entry (list_connector_catalog). agentIds limits it to those coding agents' runs (absent: every agent). A name that exists is replaced in place; the same call again changes nothing more; a changed url or command drops the stored credential. Needs agents:write. A credential (token, headers, OAuth sign-in) is never set here: the account owner enters it in the browser, so it never passes through an agent; a connection that needs one answers status needs_auth with a nextAction link to send them. Signing in as each run with a Workload Authorization Grant (auth.kind wag) is the owner's to choose in the browser too, since it decides where runs send their identity; revoke_workload_identity cuts a run off there. A stdio connection runs a local program, so only the account owner adds or widens one, in the dashboard: an agent's attempt is refused with 403 (forbidden, fields naming each change), nothing is saved, and nextAction names the dashboard page; a stdio command line that reaches the run's worktree, HOME or temp directory is refused as command_refused. Returns { connection, replaced }; undo with remove_connection, or add again with replaced. To change one tool, pause it or approve a changed tool, use update_connection.",
		input: {
			name,
			transport: z.enum(["http", "stdio"]),
			url: z.string().optional().describe("For http: https, or http on localhost"),
			command: z.string().optional().describe("For stdio: the program, run without a shell"),
			args: z.array(z.string()).optional().describe("For stdio: its arguments"),
			environment: z
				.enum(["dev", "staging", "production"])
				.describe("What the server touches; production only ever offers read-only tools"),
			tools: z
				.array(pin)
				.describe(
					"The tools to allow, each pinned; may be empty for http, which pins every tool on its first check",
				),
			agentIds: z
				.array(z.string())
				.optional()
				.describe("Coding agent ids (list_coding_agents) whose runs get it; absent: every agent"),
			catalogId: z
				.string()
				.optional()
				.describe("The directory entry it comes from (list_connector_catalog)"),
		},
		output: { connection: connectionView, replaced: connectionView.nullable() },
		writes: true,
		idempotent: true,
		recover: CONNECTION_RECOVERY,
		run: (c, a) => c.request<ConnectionAdded>("POST", "/autopilot/connections", a),
	}),
	tool({
		name: "remove_connection",
		title: "Remove MCP connection",
		description:
			"Use it to stop agent app runs calling a server: it removes an MCP connection by name, so runs that start after it are no longer offered its tools. Needs agents:write. Returns { removed }, the connection with every field: add_connection with those values restores an http connection; only the account owner can add back a stdio one, in the dashboard.",
		input: { name },
		output: { removed: connectionView },
		writes: true,
		recover: CONNECTION_RECOVERY,
		run: (c, a) => c.request<ConnectionRemoved>("POST", "/autopilot/connections/remove", a),
	}),
];
