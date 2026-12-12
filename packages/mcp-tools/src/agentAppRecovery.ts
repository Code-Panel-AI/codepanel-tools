/**
 * What an agent app tool's error says to do next, by error code, for the
 * errors whose server message names none (run.ts adds it as nextAction).
 * A run refusal (convex/lib/runRefusal.ts) and a bad page cursor bring
 * their own, which win.
 */
import type { Recovery } from "./define";

/** Every agent app tool's answers to the codes that mean the same thing everywhere. */
const COMMON: Recovery = {
	missing_scope:
		"Use a token with the scope this error names: create one in Settings → API tokens, run codepanel login again, or reconnect the hosted /mcp and approve the scope.",
	unauthorized: "Sign in again: run codepanel login, or reconnect the hosted /mcp.",
	rate_limited: "Wait retryAfter seconds, then make the same call again.",
	invalid_input: "Fix the argument the message names and make the call again.",
	internal:
		"Make the same call once more; if it fails again, report it with send_feedback_to_codepanel.",
};

export function recovery(own: Recovery): Recovery {
	return { ...COMMON, ...own };
}

export const READ_RECOVERY = recovery({});

export const TASK_RECOVERY = recovery({
	not_found: "Get a task id from list_tasks.",
	precondition: "The task has ended, so it cannot be stopped; read it with get_task.",
});

export const TASK_LIST_RECOVERY = recovery({
	not_found: "Check repo with list_repos; a task list filters only connected repositories.",
});

export const START_TASK_RECOVERY = recovery({
	not_found:
		"Check repo with list_repos (connect it with connect_repo) and codingAgentId with list_coding_agents.",
	precondition:
		"Fix what the message names (a one-line title, a prompt within 20,000 characters, a coding agent whose model a key or credits reach: see list_coding_agents' source), then call again.",
});

export const RUN_RECOVERY = recovery({
	not_found: "Get a run id from get_task's runs; list_tasks lists the tasks.",
	precondition: "Read the run with get_run and act on its status.",
});

export const RETRY_RECOVERY = recovery({
	not_found: "Get a task id from list_tasks or a target of get_inbox.",
	precondition:
		"Read the task with get_task: a cancelled or succeeded task, one still running (stop_run it first) or one at its run limit cannot run again; start_task queues a new one.",
});

export const BULK_RECOVERY = recovery({
	not_found: "Get task ids from list_tasks.",
	precondition: "Read the tasks with list_tasks and send only the ones the action fits.",
});

export const INBOX_RECOVERY = recovery({
	not_found: "Get a run id from a target of get_inbox.",
	precondition: "Read the inbox again with get_inbox and act on what waits there now.",
});

export const AGENT_RECOVERY = recovery({
	not_found: "Get an agent id from list_coding_agents.",
	precondition:
		"Fix what the message names: a name no other agent has (ignoring case), a provider and modelId list_models reports, or remove an agent first (an account keeps at most 50).",
});

export const CONNECTION_RECOVERY = recovery({
	not_found: "Get a connection name from list_connections.",
	forbidden:
		"Send the account owner the nextAction link: a credential, an OAuth sign-in and widening a local program are done signed in, in the browser.",
	precondition:
		"Fix what the message names: a name of lower-case letters, digits and single dashes; an https url, or a command that does not reach the run's worktree, HOME or temp directory; each tool's 64-hex pin from codepanel connections add; agentIds from list_coding_agents; at most 50 connections.",
});

export const GATEWAY_RECOVERY = recovery({
	precondition:
		"Fix what the message names: accountId is the 32-character Cloudflare account id, gatewayName the gateway's id as Cloudflare shows it; give both the first time.",
});

export const SETUP_ATTEST_RECOVERY = recovery({
	precondition:
		"Only openai.zero_data_retention is confirmed by hand, and only the owner confirms it, in Settings → Setup check; an agent may withdraw it with confirmed: false. Read every other line with get_setup_status.",
});

export const PAUSE_RECOVERY = recovery({
	precondition: "Read the pause with get_agents_pause and act on what the message names.",
});

export const DAY_CAP_RECOVERY = recovery({
	precondition:
		"Pass usd above 0 and at most maxUsd from settings (name day_cap), or null for the default.",
});

export const RULE_RECOVERY = recovery({
	not_found:
		"Get a rule id from list_rules, a repo from list_repos, an agent id from list_coding_agents and a team id from list_teams.",
	precondition:
		"Fix what the message names: a trigger's setting (a label, idleMinutes from 15 to 10080, a five-field cron at most 4 times an hour), a prompt using only the placeholders the trigger fills, caps within their bounds with dayUsd at least taskUsd, at most 25 repositories, or delete a rule first (an account keeps at most 50).",
});

export const DEFAULTS_RECOVERY = recovery({
	not_found: "Get an agent id from list_coding_agents and a team id from list_teams.",
	precondition:
		"Give each role auto, agent:<id> or team:<id> (a team for newThread only), and name at least one role.",
});

export const TEAM_RECOVERY = recovery({
	not_found:
		"Get a team id from list_teams, agent ids from list_coding_agents, and a repo from list_repos.",
	precondition:
		"Fix what the message names: an orchestrator with role orchestrator, members listed once and not the orchestrator, rules that name members, caps within the bounds the tool lists, a repository no other team serves, a name no other team has, or remove a team first (an account keeps at most 20).",
});

export const KEY_ORDER_RECOVERY = recovery({
	not_found: "Check provider with get_key_status.",
	precondition:
		"Save the provider's key in CodePanel Settings first; keys are entered in the browser only.",
});

export const CLOUD_SWARM_RECOVERY = recovery({
	not_found: "Get a swarm id from list_cloud_swarms.",
	precondition:
		"Fix what the message names: provide 1 to 50 items with unique ids, a valid workerProvider and workerModel (or create a coding agent first), and ensure an active plan.",
});
