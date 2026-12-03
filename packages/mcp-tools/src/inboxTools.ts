/**
 * The owner's inbox (GET /inbox and the POSTs next to it: interrupts:answer
 * to answer, tasks:write to dismiss):
 * everything across the account's runs that waits on the owner, most
 * blocking first, with the stats strip; answering many interrupts in one
 * call; and taking an ended run's item out of the inbox or putting it back.
 * retry_task, which settles a stopped run's item by running its task
 * again, is with the task tools (autopilotTaskTools.ts).
 */
import { z } from "zod";
import { RUN_ATTENTION } from "../../client/src/agentLiterals";
import type { Inbox, InboxAnswered, InboxDismissed } from "../../client/src/apiTypes";
import { INBOX_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { interruptView } from "./autopilotRunSchemas";
import { tool } from "./define";

/** The inbox's item kinds, as convex/autopilot/inboxView.ts lists them. */
const INBOX_KINDS = [
	"permission",
	"question",
	"review_blocked",
	"budget_stop",
	"plan_stop",
	"owner_end",
	"rule_off",
] as const;

/** The most targets one answer_batch call takes (convex/autopilot/inboxActions.ts). */
const MAX_BATCH_ANSWERS = 100;

const target = z.object({
	runId: z.string(),
	taskId: z.string(),
	interruptId: z.string().nullable().describe("The interrupt to answer; null on an ended run"),
	title: z.string().describe("The task's title"),
	repo: z.string().nullable(),
	modelId: z.string(),
	teamId: z.string().nullable(),
});

const item = z.object({
	id: z.string(),
	kind: z.enum(INBOX_KINDS),
	reason: z.string(),
	summary: z.string().describe("What it waits on, e.g. May the agent run: bun test?"),
	blocks: z.number().describe("How many runs it holds up; the inbox is sorted by it"),
	since: z.number().describe("Epoch ms it started waiting"),
	targets: z.array(target).describe("The runs (and interrupts) one answer settles"),
	nextAction: z.string().describe("The call that settles it"),
});

const stats = z.object({
	running: z.number(),
	queued: z.number(),
	waiting: z.number().describe("Tasks waiting on the owner"),
	succeededToday: z.number().describe("Tasks that succeeded today (UTC)"),
	counted: z
		.boolean()
		.describe("False until every existing task was counted once; partial till then"),
	mergeRate: z
		.number()
		.nullable()
		.describe("Of the latest agent pull requests closed, the share merged; null with none"),
	mergeSample: z.number().describe("How many closed pull requests mergeRate is over"),
	spentTodayUsd: z.number().describe("The model proxy's spend today"),
	dayCapUsd: z.number().describe("The day's cap on that spend"),
});

const dismissView = z.object({
	runId: z.string(),
	attention: z
		.enum(RUN_ATTENTION)
		.nullable()
		.describe(
			"Why the run is in the inbox (budget_cap, plan_required, needs_owner, stuck, network_needed, spend_limit, runner_lost, gateway_unreachable); null when it is not",
		),
});

export const INBOX_TOOLS = [
	tool({
		name: "get_inbox",
		title: "Get inbox",
		description:
			"Use it to see everything across the account's runs that waits on the owner, and settle it in as few calls as possible. Items are sorted by blocks (how many runs each holds up); each has an id, kind (permission|question|review_blocked|budget_stop|plan_stop|owner_end|rule_off), summary, since (epoch ms), targets (each with runId, taskId, interruptId, title, repo, modelId, teamId) and nextAction, the call that settles it: answer_batch for a permission over every target, answer_interrupt for a question, retry_task or dismiss_inbox_item for an ended run (an owner_end with reason runner_lost is a run whose runner stopped answering, which CodePanel ended; retry_task runs it again; a plan_stop needs the account's owner to subscribe first: agent runs need a plan), turning the rule back on (dashboard or CLI) for a rule_off item (an autopilot rule CodePanel turned off after 3 failed tasks; its id is rule:<ruleId> and it has no targets). cut: true means more interrupts wait than one read holds; settle these and read again. stats: running, queued and waiting tasks, succeededToday, mergeRate of the latest agent pull requests (null with none closed), and spentTodayUsd against dayCapUsd.",
		input: {},
		output: { items: z.array(item), cut: z.boolean(), stats },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<Inbox>("GET", "/inbox"),
	}),
	tool({
		name: "answer_batch",
		title: "Answer batch",
		description: `Use it to answer a get_inbox permission item across every run it blocks in one call: targets is the item's targets as { runId, interruptId } (1 to ${MAX_BATCH_ANSWERS}), answer allow or deny. Each target is answered on its own, as answer_interrupt would: one refused (run ended, interrupt settled or expired, not found) leaves the others answered and says why in its result's reason and error. A runner on this machine picks the answers up at once. The same answer again changes nothing. Needs interrupts:answer: a token an agent asked for has it only when the owner ticked it, and without it the call is refused (missing_scope) with a nextAction to leave the answer to the owner. Returns { answered, failed, results }, each result with runId, interruptId, ok and the interrupt after (after).`,
		input: {
			targets: z
				.array(z.object({ runId: z.string(), interruptId: z.string() }))
				.min(1)
				.max(MAX_BATCH_ANSWERS)
				.describe("From a get_inbox item's targets"),
			answer: z.enum(["allow", "deny"]),
			agent: z.string().optional().describe("Your name, recorded as who answered"),
		},
		output: {
			answered: z.number(),
			failed: z.number(),
			results: z.array(
				z.object({
					runId: z.string(),
					interruptId: z.string(),
					ok: z.boolean(),
					after: interruptView.nullable().describe("The interrupt after the answer, when it took"),
					reason: z
						.string()
						.nullable()
						.describe("Why not: run_ended, interrupt_settled, not_found, ..."),
					error: z.string().nullable(),
				}),
			),
		},
		writes: true,
		idempotent: true,
		recover: INBOX_RECOVERY,
		run: async (c, a, context) => {
			const answered = await c.request<InboxAnswered>("POST", "/inbox/answer", a);
			// The answers are recorded; a wake that fails only leaves the runner to its next check.
			await context?.localRunner?.wake().catch(() => false);
			return answered;
		},
	}),
	tool({
		name: "dismiss_inbox_item",
		title: "Dismiss inbox item",
		description:
			"Use it to take an ended run's get_inbox item (budget_stop, plan_stop or owner_end) out of the inbox once you have dealt with it another way; undo: true puts it back as the run's end left it. The run and its task are untouched; to run the task again, use retry_task instead. Dismissing an item already gone changes nothing; undo on a run that never needed the owner is refused. Needs tasks:write. Returns { before, after }, each { runId, attention }.",
		input: {
			runId: z.string().describe("From a get_inbox item's targets"),
			undo: z.boolean().optional().describe("Put the item back instead"),
		},
		output: { before: dismissView, after: dismissView },
		writes: true,
		idempotent: true,
		recover: INBOX_RECOVERY,
		run: (c, a) => c.request<InboxDismissed>("POST", "/inbox/dismiss", a),
	}),
];
