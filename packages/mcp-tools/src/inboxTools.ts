/**
 * The owner's inbox (GET /inbox and the POSTs next to it: interrupts:answer
 * to answer, tasks:write to dismiss):
 * everything across the account's runs that waits on the owner, most
 * blocking first, with the stats strip; answering many interrupts in one
 * call; and taking an ended run's item out of the inbox or putting it back.
 * retry_task, which settles a stopped run's item by running its task
 * again, is with the task tools (autopilotTaskTools.ts).
 */
import { INBOX_CATEGORIES, TICKET_INBOX_REASONS } from "@codepanel/client/sessionLiterals";
import { z } from "zod";
import { RUN_ATTENTION } from "../../client/src/agentLiterals";
import type { InboxAnswered, InboxDismissed } from "../../client/src/apiTypes";
import {
	INBOX_KEY_LENGTH,
	MAX_KNOWN_KEYS,
	readInbox,
	waitForInbox,
} from "../../client/src/waitInbox";
import { INBOX_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { interruptView } from "./autopilotRunSchemas";
import { cappedWaitMs, MAX_WAIT_SECONDS } from "./autopilotRunTools";
import { tool } from "./define";

/** The inbox's item kinds. */
const INBOX_KINDS = [
	"permission",
	"question",
	"review_blocked",
	"review_paused",
	"review_escalated",
	"decision_escalated",
	"design_objection",
	"budget_stop",
	"plan_stop",
	"owner_end",
	"rule_off",
	"key_no_credits",
	"key_failed",
	"event_endpoint_disabled",
	"policy_baseline_alert",
	"main_red_timeout",
	"approval_dismiss_failed",
	"ticket",
] as const;

/** The most targets one answer_batch call takes. */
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
	deadlineAt: z
		.number()
		.optional()
		.describe("First interrupt deadline in epoch ms. Refresh the group at this time."),
	targets: z.array(target).describe("The runs (and interrupts) one answer settles"),
	subject: z
		.object({
			sessionId: z.string().nullable(),
			repo: z.string(),
			prNumber: z.number().nullable(),
			decision: z.string().nullable().describe("The decision's ref, e.g. D4"),
			artifactId: z
				.string()
				.nullable()
				.optional()
				.describe("The design artifact id, for design_objection"),
			proposalId: z
				.string()
				.nullable()
				.optional()
				.describe("The tightening proposal id, for policy_baseline_alert"),
			repoId: z
				.string()
				.nullable()
				.optional()
				.describe("The repository id, for policy_baseline_alert"),
		})
		.optional()
		.describe(
			"What a review_blocked (a blocked pull request), review_paused (blocked at the round limit), review_escalated, decision_escalated, or design_objection item is about; it has no targets",
		),
	ticket: z
		.object({
			id: z.string().describe("For answer_ticket"),
			details: z.string().nullable(),
			choices: z.array(z.string()).describe("Empty means a reply in words"),
			suggested: z.string().nullable(),
			suggestedChoice: z.string().nullable(),
			openedBy: z.string().nullable(),
			inboxReason: z
				.enum(TICKET_INBOX_REASONS)
				.optional()
				.describe(
					"Inbox status at read time. Assigned includes self-created tickets for a person. Escalated means an agent passed it to a person. Unclaimed and claim_lapsed keep agent assignment.",
				),
			escalation: z.string().nullable().optional(),
			escalatedBy: z.string().nullable().optional(),
			openedVia: z.string().nullable().describe("The verified token's or app's name"),
			repo: z.string().nullable(),
		})
		.optional()
		.describe("What an agent asked a person, for a ticket item"),
	nextAction: z.string().describe("The call that settles it"),
});

const activityRow = z.object({
	sessionId: z.string().nullable().optional(),
	reporter: z.string().nullable().optional(),
	agentId: z.string().nullable().optional(),
	agentName: z.string().nullable().optional(),
	ownerInterrupts: z.number().optional(),
	pull: z
		.object({
			state: z.enum(["open", "closed", "merged"]),
			updatedAt: z.number(),
			mergedAt: z.number().nullable(),
			mergeSha: z.string().nullable(),
			reviewId: z.string().nullable(),
			production: z
				.object({
					result: z.enum(["deployed", "verified", "failed", "unknown"]),
					reportedAt: z.number(),
					runId: z.number(),
					attempt: z.number(),
				})
				.nullable(),
		})
		.nullable()
		.optional()
		.describe(
			"Latest recorded PR state. Production is an explicit default-branch workflow report for the merge SHA. Null means no evidence.",
		),
	runId: z.string(),
	taskId: z.string(),
	title: z.string(),
	repo: z.string(),
	status: z.string(),
	model: z.string(),
	usd: z.number(),
	prNumber: z.number().nullable(),
	startedAt: z.number(),
	endedAt: z.number().nullable(),
	updatedAt: z.number(),
	fileCount: z.number(),
	filesTruncated: z.boolean().nullable(),
	checksPassed: z.boolean().nullable(),
	endReason: z.string().nullable(),
	nextAction: z.string(),
});
const activity = z
	.object({
		active: z.array(activityRow),
		recent: z.array(activityRow),
		moreActive: z.boolean(),
		moreRecent: z.boolean(),
	})
	.optional();

const stats = z.object({
	running: z.number(),
	queued: z.number(),
	waiting: z.number().describe("Tasks waiting on the owner"),
	succeededToday: z.number().describe("Tasks that succeeded today (UTC)"),
	counted: z
		.boolean()
		.describe("False until every existing task was counted once; partial till then"),
	mergeSkipped: z.literal(true).optional(),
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
			"Why the run is in the inbox (budget_cap, plan_required, needs_owner, stuck, network_needed, spend_limit, blocked, runner_lost, gateway_unreachable); null when it is not",
		),
});

export const INBOX_TOOLS = [
	tool({
		name: "get_inbox",
		title: "Get inbox",
		description:
			"Use it to see everything across the account's runs that waits on the owner, and settle it in as few calls as possible. On the first batch, totals counts matching items before batch limits by project. A null repo means account-wide. On an unfiltered read, recheck Inbox and open tickets at totals.nextTicketChangeAt if present (epoch ms). Refresh at the first deadlineAt on a group before answering it (compare to asOf, both epoch ms). Items are sorted by blocks (how many runs each holds up); each has an id, kind (permission|question|review_blocked|review_escalated|decision_escalated|design_objection|budget_stop|plan_stop|owner_end|rule_off|key_no_credits|key_failed|event_endpoint_disabled), summary, since (epoch ms), targets (each with runId, taskId, interruptId, title, repo, modelId, teamId) and nextAction, the call that settles it: answer_batch for a permission over every target, answer_interrupt for a question, retry_task or dismiss_inbox_item for an ended run (an owner_end with reason blocked is a run whose agent reported its task or environment broken: get_run reads its problem; an owner_end with reason runner_lost is a run whose runner stopped answering, which CodePanel ended; retry_task runs it again; a plan_stop needs the account's owner to subscribe first: agent runs need a plan), for a review_blocked item with a subject (a pull request whose CodePanel status fails: if you wrote it, get_review on subject.repo and subject.prNumber, then fix and push or rate each finding), a person's call for a review_escalated item (findings the review hands to a person, on subject.repo and subject.prNumber: get_review, then they fix, dismiss or rate each), a decision_escalated one (subject.decision: get_decision, then they answer with override_decision), or a design_objection one (open blocking objection on subject.artifactId: get_artifact, revise or reply, then resolve_artifact_comment), turning the rule back on (dashboard or CLI) for a rule_off item (an autopilot rule CodePanel turned off after 3 failed tasks; its id is rule:<ruleId> and it has no targets), and for a key_no_credits item (an own provider key whose account ran out of credits, id key:<provider>, no targets) adding credits with that provider or moving the seats on it to CodePanel credits or another provider (update_reviewer); it leaves once a call on the key succeeds, or after a day. A ticket item (id ticket:<id>, no targets) is a question an agent asked a person with open_ticket: the person answers it with answer_ticket (ticket.id, one of ticket.choices or a reply) or dismisses it. A key_failed item (an own provider key the provider rejected or said expired, id key_failed:<provider>, no targets) needs the owner to replace the key in the browser at Settings; its summary says whether they were already emailed, so tell them once and carry on; it leaves when the key is saved. An event_endpoint_disabled item (an event endpoint CodePanel turned off after its deliveries kept failing, id event_endpoint:<endpointId>, no targets): fix the receiver, then enable_event_endpoint; list_event_deliveries shows what it missed. When cut is true, pass nextCursor as cursor with unchanged filters to continue. Only act on returned targets. stats: running, queued and waiting tasks, succeededToday, mergeRate of the latest agent pull requests (null with none closed), and spentTodayUsd against dayCapUsd.",
		input: {
			category: z
				.enum(INBOX_CATEGORIES)
				.optional()
				.describe(
					"Filter before grouping and limits. Questions include tickets awaiting you. Reviews include escalated decisions and blocked subtasks. Stops include plan and budget stops. Blocking selects positive blocks, alerts selects zero blocks, and design selects open design objections.",
				),
			activityCursor: z
				.string()
				.optional()
				.describe(
					"Continue with briefing.nextCursor and unchanged activitySince and repo. Combine attempts by run ID before summing costs.",
				),
			activitySince: z
				.number()
				.int()
				.min(0)
				.optional()
				.describe(
					"Ended runs after epoch milliseconds, grouped by task. Only repo filters the briefing. Costs cover this batch only. Pass briefing.nextCursor as activityCursor for older attempts.",
				),
			activity: z
				.literal("recent")
				.optional()
				.describe("Include five active and five recently ended runs. Only repo filters activity."),
			stats: z
				.literal("live")
				.optional()
				.describe(
					"Skip merge history for live refreshes. Returns mergeSkipped with a null rate and zero sample.",
				),
			cursor: z
				.string()
				.min(1)
				.max(2048)
				.optional()
				.describe("Pass nextCursor with unchanged filters."),
			repo: z
				.string()
				.optional()
				.describe(
					"Use owner/name for a project or none for requests without a project, including account alerts. Stats remain account-wide.",
				),
			search: z
				.string()
				.max(120)
				.optional()
				.describe(
					"Use [ticket:UUID] or [inbox:encodedID] alone for an exact request. Literal search includes runId, interruptId and runId:interruptId before limits and grouping. Check each matching pair before answering.",
				),
			item: z
				.string()
				.min(1)
				.max(512)
				.optional()
				.describe("Exact open item ID. A permission ID selects just the named request."),
		},
		output: {
			briefing: z
				.object({
					since: z.number(),
					through: z.number(),
					more: z.boolean(),
					cursor: z.string().optional(),
					nextCursor: z.string().nullable().optional(),
					tasks: z.array(z.object({ usd: z.number(), attempts: z.array(activityRow) })),
				})
				.optional(),
			activity,
			nextCursor: z.string().nullable().optional(),
			totals: z
				.object({
					nextTicketChangeAt: z
						.number()
						.optional()
						.describe(
							"Unfiltered first batch only. Recheck Inbox and tickets at this server epoch ms for claim expiry or an unclaimed ticket reminder.",
						),
					nextDeadlineAt: z.number().optional(),
					waiting: z.number(),
					byProject: z.array(
						z.object({
							repo: z.string().nullable(),
							displayRepo: z
								.string()
								.optional()
								.describe(
									"Original owner/name spelling when different from the lowercase repo key",
								),
							waiting: z.number(),
						}),
					),
				})
				.optional(),
			asOf: z.number().optional(),
			items: z.array(item),
			cut: z.boolean(),
			stats,
			category: z.enum(INBOX_CATEGORIES).optional(),
			scoped: z.boolean().optional(),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, args) => readInbox(c, args),
	}),
	tool({
		name: "wait_for_inbox",
		title: "Wait for inbox",
		description: `Use it in a main session over many runs instead of polling get_inbox: blocks until an item the autopilot could not settle is new. Pass known from the previous call (none at first: returns at once if anything waits). status needs_you: fresh holds the new items (get_inbox's shape plus key); timeout: call again with known. An item left for the owner does not wake you twice. cut: true means more wait than one read holds and a new item past the cut cannot wake you: settle some first. One call blocks as long as your client allows, or timeoutSeconds when shorter.`,
		input: {
			known: z
				.array(z.string().max(INBOX_KEY_LENGTH))
				.max(MAX_KNOWN_KEYS)
				.optional()
				.describe("known from the previous call"),
			timeoutSeconds: z
				.number()
				.int()
				.positive()
				.max(MAX_WAIT_SECONDS)
				.optional()
				.describe("Seconds to wait, default your client's limit; that limit wins when shorter"),
		},
		output: {
			status: z.enum(["needs_you", "timeout"]),
			fresh: z
				.array(item.extend({ key: z.string() }))
				.describe("Items not in known, most blocking first"),
			known: z.array(z.string()).describe("Every waiting item's key: pass it back as known"),
			waiting: z.number().describe("How many items wait in all, fresh or not"),
			cut: z.boolean(),
			stats,
			waitedMs: z.number(),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a, context) =>
			waitForInbox(c, {
				known: a.known ?? [],
				timeoutMs: cappedWaitMs(context, a.timeoutSeconds),
				signal: context?.signal,
				progress: context?.progress,
				sleep: context?.sleep,
				now: context?.now,
			}),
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
