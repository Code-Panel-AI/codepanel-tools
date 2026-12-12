/**
 * The connector tools beyond add and remove: the directory of known remote
 * MCP servers, a live check of a server's tools, and in-place changes (pause,
 * environment, agents, each tool's approval, approving a changed tool). An
 * agent does all of it except entering a credential, which stays in the
 * browser so it never passes through an agent's context.
 */
import { z } from "zod";
import type {
	ConnectionInspection,
	ConnectionUpdated,
	ConnectorCatalog,
} from "../../client/src/apiTypes";
import { CONNECTION_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { connectionView } from "./autopilotViews";
import { tool } from "./define";

const APPROVAL = z
	.enum(["allow", "ask", "off"])
	.describe(
		"allow: runs call it; ask: a run asks first (the inbox, or Autopilot's policy); off: never offered",
	);

const catalogEntry = z.looseObject({
	id: z.string(),
	name: z.string(),
	category: z.string(),
	url: z.string().describe("The server's remote MCP endpoint: add_connection's url"),
	auth: z
		.enum(["oauth", "bearer", "none"])
		.describe("How it signs in; oauth and bearer are finished in the browser"),
	connected: z.string().nullable().describe("The connection already made from it, by name"),
});

const inspectedTool = z.looseObject({
	name: z.string(),
	hash: z
		.string()
		.describe("The pin of its current definition: update_connection or add_connection takes it"),
	proposed: z.object({ approval: APPROVAL, readOnly: z.boolean() }),
	pinned: z
		.object({ approval: APPROVAL, readOnly: z.boolean(), changed: z.boolean() })
		.nullable()
		.describe(
			"The saved pin; changed: the server moved its definition, so runs skip it until approved",
		),
});

const inspectionView = z.looseObject({
	status: z.enum(["connected", "needs_auth", "failed"]),
	tools: z.array(inspectedTool).optional(),
	missing: z.array(z.string()).optional().describe("Pinned tools the server no longer lists"),
	oauth: z.boolean().optional().describe("needs_auth: the server offers OAuth sign-in"),
	message: z.string().optional(),
});

const toolChange = z.object({
	name: z.string().describe("The tool's name as the server lists it"),
	approval: APPROVAL.optional(),
	readOnly: z.boolean().optional().describe("On production only read-only tools are offered"),
	hash: z
		.string()
		.optional()
		.describe(
			"Pins a new tool or approves a changed one: the hash check_connection reports for it now",
		),
});

export const AUTOPILOT_CONNECTOR_TOOLS = [
	tool({
		name: "list_connector_catalog",
		title: "List the connector directory",
		description:
			"Use it to find a known remote MCP server to connect (GitHub, Linear, Sentry, Notion, Stripe and more): each entry's id, name, category, url and auth (oauth, bearer or none), and connected, the name of the connection already made from it. Add one with add_connection (transport http, its url, catalogId: the entry's id). An oauth or bearer server needs a sign-in the account owner finishes in the browser: the connection's nextAction links the page. category narrows the list.",
		input: {
			category: z
				.string()
				.optional()
				.describe("Only entries in this category, as the answer's categories name them"),
		},
		output: { categories: z.array(z.string()), entries: z.array(catalogEntry) },
		writes: false,
		recover: READ_RECOVERY,
		run: async (c, { category }) => {
			const catalog = await c.request<ConnectorCatalog>("GET", "/autopilot/connectors/catalog");
			const entries = category
				? catalog.entries.filter((e) => e.category === category)
				: catalog.entries;
			return {
				categories: catalog.categories,
				entries: entries.map(({ id, name, category: cat, url, auth, connected }) => ({
					id,
					name,
					category: cat,
					url,
					auth,
					connected,
				})),
			};
		},
	}),
	tool({
		name: "check_connection",
		title: "Check an MCP connection",
		description:
			"Use it to see what an MCP server offers now: it connects (through CodePanel's server, with the stored credential) and lists every tool with its current hash, proposed approval and readOnly, and the saved pin with changed: true where the definition moved since it was approved. Pass name for a saved connection: the result is recorded, so its status turns connected, changed, needs_auth or failed, and a connection with no tools pinned yet takes every listed tool at its proposed approval. Pass url for a remote server not yet added (no credential: a server that needs one answers needs_auth). Needs agents:write. Approve a changed tool with update_connection and the hash reported here.",
		input: {
			name: z.string().optional().describe("A saved connection's name"),
			url: z
				.string()
				.optional()
				.describe("Or a remote server's https url, to look before adding it"),
		},
		output: { inspection: inspectionView },
		writes: true,
		recover: CONNECTION_RECOVERY,
		run: (c, a) => c.request<ConnectionInspection>("POST", "/autopilot/connections/inspect", a),
	}),
	tool({
		name: "update_connection",
		title: "Change an MCP connection",
		description:
			"Use it to change a connection in place: paused (true stops offering its tools to runs; false resumes), environment (production offers only read-only tools), agentIds (null: every coding agent), and tools, each { name, approval?, readOnly?, hash? }: approval allow, ask or off; a hash pins a new tool or approves a changed one, from check_connection. Only what you pass changes. Needs agents:write; on a local program (stdio) only the account owner, in the dashboard, may widen it (more agents, a tool turned on or re-approved), and an agent's attempt answers 403 with a nextAction. Returns { before, after }: update_connection with before's values undoes it.",
		input: {
			name: z.string().describe("The connection's name, from list_connections"),
			paused: z.boolean().optional(),
			environment: z.enum(["dev", "staging", "production"]).optional(),
			agentIds: z
				.array(z.string())
				.nullable()
				.optional()
				.describe("Coding agent ids; null: every agent"),
			tools: z.array(toolChange).optional(),
		},
		output: { before: connectionView, after: connectionView },
		writes: true,
		idempotent: true,
		recover: CONNECTION_RECOVERY,
		run: (c, a) => c.request<ConnectionUpdated>("POST", "/autopilot/connections/update", a),
	}),
];
