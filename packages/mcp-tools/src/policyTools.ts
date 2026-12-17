/**
 * MCP tools for HX-10 default-branch merge policies, historical backtesting,
 * and audited incident break-glass declarations (deferred under setup profile).
 */
import { z } from "zod";
import { pr, repo, tool } from "./define";

export const POLICY_TOOLS = [
	tool({
		name: "get_security_report",
		title: "Review security policy and fix evidence",
		description:
			"Summarize stored repository policies, required checks, review findings and confirmed fixes. Read nextAction and truncation flags. Use get_review for live review details.",
		input: { repo: repo.optional() },
		writes: false,
		run: async (c, a) => c.getSecurityReport(a.repo),
	}),
	tool({
		name: "get_policy",
		title: "Read repository or pull request merge policy",
		description:
			"Reads `.codepanel/policy.yml`, `.codepanel/system.md`, federated nested policies, `.claude/approvals.yml` wiring, and `invalid_policy` errors from the default branch. Pass `pr` to evaluate what rule, gate, human tier, signals, carryover, or break-glass state applies to that PR head.",
		input: {
			repo,
			pr: pr.optional().describe("Pull request number to evaluate against the policy"),
			refresh: z
				.boolean()
				.optional()
				.describe(
					"Re-fetch policy files from the default branch instead of using the cached snapshot",
				),
		},
		writes: false,
		run: async (c, a) =>
			a.pr !== undefined
				? c.getPullPolicy(a.repo, a.pr, a.refresh)
				: c.getPolicy(a.repo, a.refresh),
	}),
	tool({
		name: "backtest_policy",
		title: "Backtest merge policy against PR history",
		description:
			"Scores the default-branch policy (or optional candidate `policyYaml` / `systemMd`) against historical merged PRs joined with `review_escapes` and HX-11 `review_outcomes` using a chronological 70/30 held-out split. Returns `insufficient_data` when fewer than 20 merged PRs or 0 outcomes exist.",
		input: {
			repo,
			policyYaml: z
				.string()
				.optional()
				.describe(
					"Candidate `.codepanel/policy.yml` YAML text to test instead of the default branch's",
				),
			systemMd: z.string().optional().describe("Optional candidate `.codepanel/system.md` text"),
			days: z
				.number()
				.int()
				.min(1)
				.max(365)
				.optional()
				.describe("Lookback window in days (default 365)"),
		},
		writes: false,
		run: (c, a) => c.backtestPolicy(a),
	}),
	tool({
		name: "declare_break_glass",
		title: "Declare audited incident break-glass on a pull request",
		description:
			"Declares an incident break-glass waiver on a pull request when the default-branch `.codepanel/policy.yml` explicitly defines a `break_glass` rule. Blocked for PR authors, bots, and commit pushers; queues a mandatory post-merge follow-up review.",
		input: {
			repo,
			pr,
			incidentId: z.string().min(1).max(120).describe("Active incident id (e.g. INC-421)"),
			reason: z
				.string()
				.max(500)
				.optional()
				.describe("Short explanation tying this PR to the active incident"),
		},
		writes: true,
		idempotent: false,
		run: (c, a) => c.declareBreakGlass(a),
	}),
	tool({
		name: "list_policy_proposals",
		title: "List outer-loop policy tightening proposals",
		description:
			"Lists HX-11 outer-loop `mode: observe` `.codepanel/policy.yml` tightening proposals triggered by `tier0_escape` (`humans: 0` escapes) or `baseline_regression`, including culprit PRs, evidence metrics, and chronological 70/30 backtest reports.",
		input: {
			repo,
			status: z
				.enum(["open", "all"])
				.optional()
				.describe("Filter proposals (`open` by default, or `all` including accepted/dismissed)"),
		},
		writes: false,
		run: (c, a) => c.listPolicyProposals(a.repo, a.status),
	}),
	tool({
		name: "check_policy_baselines",
		title: "Check tier-segmented escape baselines for a repository",
		description:
			"Evaluates recent 14-day vs prior 30-day escape/outcome baselines segmented by HX-10 human tier (`0 | 1 | 2`), creating or updating deduplicated `mode: observe` tightening proposals while respecting 14-day dismissed cooldowns.",
		input: {
			repo,
		},
		writes: true,
		idempotent: true,
		run: (c, a) => c.checkPolicyBaselines(a.repo),
	}),
	tool({
		name: "resolve_policy_proposal",
		title: "Accept, dismiss, or reopen a policy tightening proposal",
		description:
			"Updates an HX-11 outer-loop tightening proposal to `accepted`, `dismissed` (clears its Inbox alert and applies a 14-day cooldown), or `open`.",
		input: {
			repo,
			proposalId: z.string().min(1).describe("Proposal UUID returned by `list_policy_proposals`"),
			status: z.enum(["open", "accepted", "dismissed"]),
			note: z.string().max(500).optional().describe("Optional rationale or PR reference"),
			agent: z.string().max(120).optional().describe("Agent name resolving this proposal"),
		},
		writes: true,
		idempotent: true,
		run: (c, a) => c.resolvePolicyProposal(a),
	}),
];
