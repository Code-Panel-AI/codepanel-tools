/**
 * Every agent app tool (addendum 2 on #516): tasks, runs, coding agents,
 * teams and key order, records, MCP connections, the pause, the defaults, the owner's
 * inbox and the fleet. Each one lists an outputSchema and returns
 * structuredContent, carries the read-only, destructive and idempotent
 * hints, answers each error code with a nextAction (agentAppRecovery.ts),
 * says in its description when to use it, and, when it reads a list or a
 * large record, is compact unless `detail` is set and paged with a cursor.
 * agentAppTools.test.ts fails a tool added here without them.
 */
import { AUTOPILOT_AGENT_TOOLS } from "./autopilotAgentTools";
import { AUTOPILOT_CONNECTION_TOOLS } from "./autopilotConnectionTools";
import { AUTOPILOT_CONNECTOR_TOOLS } from "./autopilotConnectorTools";
import { AUTOPILOT_DEFAULTS_TOOLS } from "./autopilotDefaultsTools";
import { AUTOPILOT_PAUSE_TOOLS } from "./autopilotPauseTools";
import { AUTOPILOT_RECORD_TOOLS } from "./autopilotRecordTools";
import { AUTOPILOT_RULE_TOOLS } from "./autopilotRuleTools";
import { AUTOPILOT_RUN_TOOLS } from "./autopilotRunTools";
import { AUTOPILOT_TASK_TOOLS } from "./autopilotTaskTools";
import { AUTOPILOT_TEAM_TOOLS } from "./autopilotTeamTools";
import { CLOUD_SWARM_TOOLS } from "./cloudSwarmTools";
import type { ToolDef } from "./define";
import { DELEGATE_TOOLS } from "./delegateTool";
import { DEVICE_TOOLS } from "./deviceTools";
import { ENVIRONMENT_TOOLS } from "./environmentTools";
import { FLEET_TOOLS } from "./fleetTools";
import { INBOX_TOOLS } from "./inboxTools";
import { LOCAL_MODEL_TOOLS } from "./localModelTools";
import { MACHINE_TOOLS } from "./machineTools";
import { MODEL_GATEWAY_TOOLS } from "./modelGatewayTools";
import { PERMISSION_RULE_TOOLS } from "./permissionRuleTools";
import { ROUTE_PREVIEW_TOOLS } from "./routePreviewTool";
import { RUNNER_TOOLS } from "./runnerTools";
import { SESSION_TOOLS } from "./sessionTools";
import { SETUP_TOOLS } from "./setupTools";
import { TICKET_TOOLS } from "./ticketTools";
import { WAIT_TASK_TOOLS } from "./waitTaskTool";
import { WORKLOAD_IDENTITY_TOOLS } from "./workloadIdentityTools";

export const AGENT_APP_TOOLS: ToolDef[] = [
	...AUTOPILOT_AGENT_TOOLS,
	...AUTOPILOT_TEAM_TOOLS,
	...AUTOPILOT_CONNECTION_TOOLS,
	...AUTOPILOT_CONNECTOR_TOOLS,
	...AUTOPILOT_RECORD_TOOLS,
	...SESSION_TOOLS,
	...AUTOPILOT_TASK_TOOLS,
	...CLOUD_SWARM_TOOLS,
	...AUTOPILOT_RUN_TOOLS,
	...WAIT_TASK_TOOLS,
	...DELEGATE_TOOLS,
	...INBOX_TOOLS,
	...TICKET_TOOLS,
	...FLEET_TOOLS,
	...AUTOPILOT_PAUSE_TOOLS,
	...PERMISSION_RULE_TOOLS,
	...AUTOPILOT_DEFAULTS_TOOLS,
	...AUTOPILOT_RULE_TOOLS,
	...ENVIRONMENT_TOOLS,
	...MACHINE_TOOLS,
	...MODEL_GATEWAY_TOOLS,
	...SETUP_TOOLS,
	...LOCAL_MODEL_TOOLS,
	...RUNNER_TOOLS,
	...DEVICE_TOOLS,
	...WORKLOAD_IDENTITY_TOOLS,
	...ROUTE_PREVIEW_TOOLS,
];

/** The lists, each paged with limit and cursor and answering nextCursor. */
export const AGENT_APP_LISTS = [
	"list_tasks",
	"list_coding_agents",
	"list_teams",
	"list_connections",
	"get_agent_records",
];

/** Reads that are compact by default and take `detail` for the rest. */
export const AGENT_APP_DETAIL_READS = [
	...AGENT_APP_LISTS,
	"get_task",
	"get_run",
	"get_run_diff",
	"get_run_evidence",
];

/**
 * The most bytes each read's default answer may take on the conformance
 * account (test/mcpFixture.ts: two agents, two connections of five tools,
 * five tasks, one run with two interrupts and a 400-line diff). A field
 * added to a compact view has to fit or move behind `detail`.
 */
export const DEFAULT_RESPONSE_BYTES: Record<string, number> = {
	list_tasks: 1_100,
	// The report's summary is the run's last message, the answer a returning session reads.
	get_task: 1_500,
	get_run: 1_000,
	wait_for_run: 1_100,
	get_run_diff: 300,
	get_run_evidence: 500,
	list_coding_agents: 550,
	list_teams: 600,
	list_connections: 1_200,
	get_agent_records: 1_050,
	get_inbox: 700,
	list_swarms: 1500,
};
