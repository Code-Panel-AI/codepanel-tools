/**
 * Sessions (/api/v1/sessions): one piece of work on one repository, with
 * the one status every surface shows. start_session is the plain way to
 * hand work to a CodePanel agent; start_task and the run tools stay for
 * the finer controls (teams, handoffs, budgets).
 */

import { z } from "zod";
import { REVIEW_VIEWS, type ReviewFeed, reviewList } from "../../client/src/reviewList";
import { SESSION_PLACES } from "../../client/src/sessionLiterals";
import { SESSION_GROUPS } from "../../client/src/sessionStatus";
import { READ_RECOVERY } from "./agentAppRecovery";
import { repo, tool } from "./define";
import { pageInput } from "./listPage";

const sessionId = z.string().describe("Id of a session, from list_sessions or start_session");

const NOT_FOUND = "Get a session id from list_sessions.";
const SESSION_RECOVERY = {
	...READ_RECOVERY,
	not_found: NOT_FOUND,
	precondition:
		"Follow the error's nextAction: a session that started on GitHub has no agent, and a stopped one is not continued.",
};

const STATUS_WORDS =
	"status (working|needs_you|in_review|ready|merged|closed|finished|failed|stopped), group (needs_you|open_pr|no_pr|done), reason and nextAction";

export const SESSION_TOOLS = [
	tool({
		name: "list_reviews",
		title: "Search reviews",
		description:
			"Use up to 16 words to find the latest review per pull request and individual manual rounds by title, #number, author or repository. Use view open for open PRs or blocked for open PRs whose current head fails the CodePanel gate. Includes gate, open finding counts and escalation. Pass nextCursor as cursor with the same filters for older results.",
		input: {
			view: z.enum(REVIEW_VIEWS).optional(),
			repo: repo.optional(),
			search: z.string().max(120).optional(),
			cursor: pageInput.cursor,
		},
		writes: false,
		recover: READ_RECOVERY,
		run: async (c, args) =>
			reviewList(
				await c.request<ReviewFeed>("GET", "/reviews/feed", {
					...args,
					view: args.view ?? "latest",
				}),
			),
	}),
	tool({
		name: "list_sessions",
		title: "List sessions",
		description: `Use it to see the account's work at a glance: every session (agent work and pull requests opened on GitHub), newest first, each with ${STATUS_WORDS}, its repo, place (this_mac|cloud), taskId and pullRequest ({ number, url }). Filter with repo (owner/name) and group. Paged: limit (default 50, at most 200) and cursor; the list ends only when nextCursor is null, since a group-filtered page can come back short or empty before then.`,
		input: {
			repo: repo.optional().describe("Only this repository's sessions (owner/name)"),
			search: z
				.string()
				.max(120)
				.optional()
				.describe(
					"Up to 16 words across session and task titles or IDs, repository, author and #PR",
				),
			place: z.enum(SESSION_PLACES).optional(),
			view: z
				.enum(["chats"])
				.optional()
				.describe("Only sessions with an agent task, including those with pull requests"),
			group: z.enum(SESSION_GROUPS).optional().describe("Only sessions in this status group"),
			limit: z.number().int().min(1).max(200).optional().describe("Sessions per page, default 50"),
			cursor: pageInput.cursor,
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, args) => c.request<unknown>("GET", "/sessions", args),
	}),
	tool({
		name: "get_session",
		title: "Get session",
		description: `Use it to check one session: ${STATUS_WORDS}. Read the agent's attempts with get_task (taskId) and the pull request's review with get_review (repo, pullRequest.number).`,
		input: { sessionId },
		writes: false,
		recover: SESSION_RECOVERY,
		run: (c, args) => c.request<unknown>("GET", "/sessions/get", args),
	}),
	tool({
		name: "start_session",
		title: "Start session",
		description:
			"Use it to hand a piece of work to a CodePanel agent: it writes the code, opens a pull request and the panel reviews it. Give repo (owner/name) and prompt; place is this_mac (the desktop app's runner) or cloud, the repository's default when left out; title defaults to the prompt's first line; codingAgentId picks an agent (list_coding_agents), else routing picks a model. Cloud runs require a paid plan. Local runs can use your own keys on Free. Returns the session; follow it with get_session.",
		input: {
			repo,
			idempotencyKey: z
				.string()
				.max(128)
				.optional()
				.describe("Use a fresh UUID per launch and reuse it unchanged on transport retries."),
			prompt: z.string().describe("What to do, as you would tell a colleague"),
			title: z.string().optional(),
			place: z.enum(SESSION_PLACES).optional(),
			codingAgentId: z.string().optional(),
			prNumber: z
				.number()
				.int()
				.positive()
				.optional()
				.describe("Work on this existing pull request instead of opening one"),
		},
		writes: true,
		recover: {
			...SESSION_RECOVERY,
			not_found: "Check repo with list_repos, and codingAgentId with list_coding_agents.",
		},
		run: (c, args) => c.request<unknown>("POST", "/sessions", args),
	}),
	tool({
		name: "message_session",
		title: "Message session",
		description:
			"Use it to tell a session's agent something: a live run on this Mac reads it at its next step, a queued one gets it in its prompt, and an ended one starts again with it (delivered: steered|in_prompt|requeued). A cloud or external-CLI run cannot take it until it ends.",
		input: { sessionId, text: z.string().describe("The message") },
		writes: true,
		recover: SESSION_RECOVERY,
		idempotent: false,
		run: (c, args) => c.request<unknown>("POST", "/sessions/message", args),
	}),
	tool({
		name: "stop_session",
		title: "Stop session",
		description:
			"Use it to stop a session's agent and its live run. A pull request it opened stays open.",
		input: { sessionId },
		writes: true,
		idempotent: false,
		recover: SESSION_RECOVERY,
		run: (c, args) => c.request<unknown>("POST", "/sessions/stop", args),
	}),
];
