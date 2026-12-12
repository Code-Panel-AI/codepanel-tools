/**
 * Connecting a repository: finding it (GET /github/repos), connecting it
 * (POST /repos/connect), and set_up_reviews (POST /repos/setup), "connect
 * this repository and set up code reviews" in one call an agent can repeat.
 */
import { z } from "zod";
import { repo, tool } from "./define";

const level = z.enum(["low", "medium", "high"]);

export const SET_UP_REVIEWS_TOOL = "set_up_reviews";

/** What list_connectable_repos returns when no limit is given: enough to choose from, never the whole account. */
const CONNECTABLE_MCP_LIMIT = 30;

export const REPO_SETUP_TOOLS = [
	tool({
		name: "list_connectable_repos",
		title: "List connectable repositories",
		description:
			"GitHub repositories the user can push to, most recently pushed first, each with canInstallWebhook (admin, which connecting needs) and connected (already connected to this account). Not needed before connect_repo or set_up_reviews: they take owner/name directly. Narrow it with query and owner; limit defaults to 30 here.",
		input: {
			query: z
				.string()
				.optional()
				.describe("Keep repositories whose owner/name contains this, case ignored"),
			owner: z.string().optional().describe("Keep this user's or organization's repositories"),
			limit: z.number().int().min(1).max(100).optional().describe("At most this many (default 30)"),
		},
		writes: false,
		run: (c, a) => c.listConnectableRepos({ ...a, limit: a.limit ?? CONNECTABLE_MCP_LIMIT }),
	}),
	tool({
		name: "connect_repo",
		title: "Connect repository",
		description:
			"Connect a GitHub repository by owner/name and install CodePanel's webhook so new pull requests are reviewed; set_up_reviews does this and the panel and settings in one call. Returns webhookInstalled, appInstalled, ready and blockers (what stops reviews, each with nextAction and fixIn: api for you, browser or github for a person), panelId, and nextSteps: when the repository has no .codepanel/rules.md or no CodePanel section in AGENTS.md or CLAUDE.md, how to add them in one pull request. A repository the CodePanel GitHub App does not cover is refused with reason app_not_installed and a nextAction naming the install page.",
		input: { repo },
		writes: true,
		run: (c, a) => c.connectRepo(a.repo),
	}),
	tool({
		name: "get_review_readiness",
		title: "Check repository review readiness",
		description:
			"Check an already connected repository before opening a pull request or resuming setup. Returns ready, webhookInstalled, appInstalled, panelId, blockers and nextAction. Reads settings, plan, model availability and GitHub App coverage without creating a panel, changing settings or running a model. Needs read.",
		input: { repo },
		writes: false,
		run: (c, a) => c.getReviewReadiness(a.repo),
	}),
	tool({
		name: SET_UP_REVIEWS_TOOL,
		title: "Set up code reviews on a repository",
		description:
			'Connect a repository and set up its code reviews in one call; calling it again is safe. It connects the repository (skipped when already connected), makes sure a panel exists, applies the panel for cost and quality to this repository alone (apply_panel; undo puts it back with restore_panel) and turns automatic review on with maxAutoRounds, through the same settings update a token uses, so it never loosens a merge protection. Returns connected, ready and blockers (each with code, nextAction and fixIn: api for you, browser or github for a person: the GitHub App install, a plan, provider keys or credits), panel, undo and nextSteps (the pull request that adds .codepanel/rules.md and the agent section). Needs repos:write and panel:write. When the App does not cover the repository, connected is "not_connected" and the app_not_installed blocker names the install page.',
		input: {
			repo,
			cost: level.optional().describe("How much to spend: picks the model tiers. Default medium"),
			quality: level
				.optional()
				.describe("How thorough: picks the roles and effort. Default medium"),
			maxAutoRounds: z
				.number()
				.int()
				.min(1)
				.max(50)
				.optional()
				.describe("Automatic review rounds per pull request (1-50)"),
		},
		writes: true,
		idempotent: true,
		run: (c, a) => c.setUpReviews(a),
	}),
];
