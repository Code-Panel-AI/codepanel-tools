/**
 * The tools the hosted connector (`https://codepanel.ai/mcp`) lists.
 *
 * Every tool's definition goes into the client's context on connect, and a
 * listing of all of `ALL_TOOLS` is about 89k tokens: most of it schemas for
 * tools a chat or a coding agent landing a pull request never calls. The
 * hosted set is what those callers use: the review loop, repository and panel
 * setup, and handing work to a CodePanel coding agent. Everything else (editing
 * teams, billing, swarms, rules, plans, decisions, environments) stays in the CLI,
 * `/api/v1` and the stdio server (`codepanel-mcp --profile all`), and is
 * documented there.
 */
export const HOSTED_TOOL_NAMES: ReadonlySet<string> = new Set([
	// The review loop.
	"get_review",
	"wait_for_review",
	"list_findings",
	"list_sessions",
	"get_session",
	"rate_finding",
	"dismiss_finding",
	"reopen_finding",
	"ask_reviewer",
	"trigger_review",
	"set_review_rounds",
	"submit_handoff",
	"get_review_brief",
	"submit_local_review",
	"list_peers",
	"report_activity",
	"send_feedback_to_codepanel",
	// Account, repository and panel setup.
	"whoami",
	"list_repos",
	"list_connectable_repos",
	"connect_repo",
	"disconnect_repo",
	"update_repo_settings",
	"get_review_switches",
	"get_panel",
	"list_models",
	"list_roles",
	"add_reviewer",
	"remove_reviewer",
	"update_panel_member",
	"get_key_status",
	"set_budget",
	"list_learnings",
	"add_learning",
	"rate_learning",
	"get_quality",
	// Handing a task to a CodePanel coding agent.
	"start_task",
	"delegate_task",
	"list_handoffs",
	"list_tasks",
	"get_task",
	"cancel_task",
	"retry_task",
	"get_run",
	"wait_for_task",
	"wait_for_run",
	"answer_interrupt",
	"get_run_diff",
	"stop_run",
	"get_inbox",
	"wait_for_inbox",
	"answer_batch",
	"dismiss_inbox_item",
	"list_coding_agents",
	"create_coding_agent",
	"remove_coding_agent",
	"list_teams",
	"get_agent_records",
	"list_connections",
	"add_connection",
	"remove_connection",
]);
