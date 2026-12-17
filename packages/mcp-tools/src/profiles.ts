/**
 * Role-scoped MCP tool profiles (docs/jit-steering.md).
 *
 * A coding agent landing a pull request only needs ~14 PR-loop tools; exposing
 * all 100+ autopilot, team, billing, swarm and plan tools fills its context
 * with unused schemas. `toolsForProfile` filters `ALL_TOOLS` at server registration
 * time without changing the full `ALL_TOOLS` catalog.
 */
import type { ToolDef } from "./define";
import { HOSTED_TOOL_NAMES } from "./hosted";
import { toolHelp } from "./toolHelp";
import { ALL_TOOLS } from "./tools";

export const MCP_PROFILES = ["review", "setup", "hosted", "all"] as const;
export type McpProfile = (typeof MCP_PROFILES)[number];

/** Claude Code's per-tool mark to load a tool up front rather than defer it. */
export const ALWAYS_LOAD = { "anthropic/alwaysLoad": true } as const;

export const MCP_PROFILE_ENV = "CODEPANEL_MCP_PROFILE";

/** Clients that support deferred discovery need only the core loop on every turn. */
export const CORE_REVIEW_TOOLS = new Set(["get_review", "wait", "rate_finding", "tool_help"]);

export const REVIEW_PROFILE_TOOLS: ReadonlySet<string> = new Set([
	"get_review",
	"list_reviews",
	"wait",
	"rate_finding",
	"reopen_finding",
	"ask_reviewer",
	"trigger_review",
	"set_review_rounds",
	"get_review_request",
	"submit_handoff",
	"get_review_brief",
	"submit_local_review",
	"list_projects",
	"list_peers",
	"send_feedback_to_codepanel",
]);

/** Repository, panel, rules and quality setup on top of the PR review loop. */
export const SETUP_PROFILE_TOOLS: ReadonlySet<string> = new Set([
	...REVIEW_PROFILE_TOOLS,
	"whoami",
	"list_repos",
	"list_connectable_repos",
	"connect_repo",
	"get_review_readiness",
	"set_up_reviews",
	"disconnect_repo",
	"update_repo_settings",
	"resume_default_branch",
	"get_review_switches",
	"get_panel",
	"list_models",
	"list_roles",
	"add_reviewer",
	"remove_reviewer",
	"update_panel_member",
	"set_orchestrator",
	"update_panel",
	"get_panel_recommendation",
	"apply_panel",
	"restore_panel",
	"get_key_status",
	"get_notifications",
	"get_knowledge",
	"replace_knowledge",
	"list_learnings",
	"add_learning",
	"rate_learning",
	"get_security_report",
	"get_policy",
	"backtest_policy",
	"declare_break_glass",
	"list_policy_proposals",
	"check_policy_baselines",
	"resolve_policy_proposal",
	"get_quality",
	"settings",
	"update_settings",
]);

export function parseMcpProfile(raw: string | undefined): McpProfile | undefined {
	if (!raw) return undefined;
	const value = raw.trim().toLowerCase();
	return (MCP_PROFILES as readonly string[]).includes(value) ? (value as McpProfile) : undefined;
}

/** Resolves `--profile <name>` from argv, then `CODEPANEL_MCP_PROFILE`, defaulting to `all`. */
export function resolveMcpProfile(
	argv: readonly string[],
	env: Record<string, string | undefined> = {},
): McpProfile {
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--profile") {
			const parsed = parseMcpProfile(argv[i + 1]);
			if (!parsed) {
				throw new Error(
					`Invalid --profile "${argv[i + 1] ?? ""}". Expected one of: ${MCP_PROFILES.join(", ")}.`,
				);
			}
			return parsed;
		}
		if (arg?.startsWith("--profile=")) {
			const val = arg.slice("--profile=".length);
			const parsed = parseMcpProfile(val);
			if (!parsed) {
				throw new Error(`Invalid --profile "${val}". Expected one of: ${MCP_PROFILES.join(", ")}.`);
			}
			return parsed;
		}
	}
	const fromEnv = env[MCP_PROFILE_ENV];
	if (fromEnv !== undefined && fromEnv.trim() !== "") {
		const parsed = parseMcpProfile(fromEnv);
		if (!parsed) {
			throw new Error(
				`Invalid ${MCP_PROFILE_ENV} "${fromEnv}". Expected one of: ${MCP_PROFILES.join(", ")}.`,
			);
		}
		return parsed;
	}
	return "all";
}

/**
 * Each narrowed profile's tools: review is the pull request loop alone; setup adds
 * repository and panel setup; hosted is what the hosted connector lists (hosted.ts).
 */
const PROFILE_TOOLS: Record<Exclude<McpProfile, "all">, ReadonlySet<string>> = {
	review: REVIEW_PROFILE_TOOLS,
	setup: SETUP_PROFILE_TOOLS,
	hosted: HOSTED_TOOL_NAMES,
};

/** Returns the subset of tools registered for `profile`. */
export function toolsForProfile(
	profile: McpProfile,
	all: readonly ToolDef[] = ALL_TOOLS,
): ToolDef[] {
	if (profile === "all") return [...all];
	const allow = PROFILE_TOOLS[profile];
	const selected = all.filter((def) => allow.has(def.name) && def.name !== "tool_help");
	return all.some((def) => def.name === "tool_help") ? [...selected, toolHelp(selected)] : selected;
}
