/** Shared by the worker and dashboard without pulling browser HTTP types into the worker. */
export const PEOPLE_STEP_LABELS = {
	signed_up: "Signed up",
	github_connected: "Connected GitHub",
	repo_connected: "Connected a repository",
	key_or_credits: "Added a key or credits",
	first_review: "Started first review",
	first_agent_run: "Started first agent run",
	token_created: "Created an API token",
	tool_connected: "Created a token or connected an MCP client",
	review_completed: "Completed a pull request review",
	run_succeeded: "Finished an agent run successfully",
	mcp_seen: "First MCP client request",
} as const;
