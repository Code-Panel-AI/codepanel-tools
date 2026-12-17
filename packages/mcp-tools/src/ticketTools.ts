/**
 * Tickets (POST /api/v1/tickets and the routes next to it): an agent asks a
 * person something through their Inbox and waits for the answer, instead of
 * stopping to ask in its own chat where nobody may be looking. The person
 * answers in the Inbox (a choice or a reply) or dismisses it; the agent reads
 * the answer with wait(kind: "ticket") or get_ticket, or withdraws a ticket it
 * no longer needs. A ticket opened `to: "agents"` waits on the account's
 * agents instead: one claims it with claim_ticket, then answers it or passes
 * it to a person with escalate_ticket; list_tickets finds them. Every other
 * ask (a run's permission or question, a stopped run, an escalated decision,
 * a review that needs a person) reads as a ticket of its own kind and is
 * answered with answer_ticket too.
 */
import { z } from "zod";
import type { Ticket, TicketChange, TicketList } from "../../client/src/apiTypes";
import {
	ASK_KINDS,
	TICKET_DETAILS_MAX,
	TICKET_INBOX_REASONS,
	TICKET_QUESTION_MAX,
	TICKET_REPLY_MAX,
} from "../../client/src/sessionLiterals";
import { waitForTicket } from "../../client/src/waitTicket";
import { READ_RECOVERY, recovery } from "./agentAppRecovery";
import { cappedWaitMs, MAX_WAIT_SECONDS } from "./autopilotRunTools";
import { tool } from "./define";

export const WAIT_FOR_TICKET_TOOL = "wait_for_ticket";

const ticket = z.object({
	id: z.string(),
	kind: z
		.enum(ASK_KINDS)
		.describe(
			"ticket: a question an agent asked; permission or question: a run waits on it; run_stop: a run stopped needing the owner; decision: an escalated decision; review_escalation, review_blocked, review_paused: a pull request's review",
		),
	state: z.enum(["open", "closed"]),
	resolution: z
		.enum(["answered", "dismissed", "withdrawn"])
		.nullable()
		.describe("How it closed; null while open"),
	question: z.string(),
	details: z.string().nullable(),
	choices: z.array(z.string()),
	suggested: z.string().nullable(),
	suggestedChoice: z.string().nullable().describe("Which of choices the agent suggests"),
	repo: z.string().nullable(),
	openedBy: z.string().nullable().describe("The name the agent gave itself"),
	openedVia: z.string().nullable().describe("The verified token's or app's name it asked through"),
	answer: z
		.string()
		.nullable()
		.describe("The choice the person picked or their reply; null unless answered"),
	answeredBy: z.string().nullable(),
	assignee: z
		.enum(["person", "agents"])
		.describe("Who it waits on: a person in the Inbox, or the account's agents"),
	claimedBy: z
		.string()
		.nullable()
		.describe("The agent holding an agents' ticket; null when none holds it or the claim lapsed"),
	inboxReason: z
		.enum(TICKET_INBOX_REASONS)
		.optional()
		.describe(
			"Inbox status at read time. Assigned includes self-created tickets for a person. Escalated means an agent passed it to a person. Unclaimed and claim_lapsed keep agent assignment.",
		),
	claimedUntil: z
		.number()
		.nullable()
		.describe("Epoch ms when that claim lapses unless claimed again"),
	escalation: z.string().nullable().describe("Why an agent passed it to a person"),
	escalatedBy: z.string().nullable(),
	links: z
		.object({
			sessionId: z.string().nullable(),
			runId: z.string().nullable(),
			taskId: z.string().nullable().describe("The run's task, for retry_task"),
			interruptId: z.string().nullable(),
			prNumber: z.number().nullable().describe("With repo, for get_review"),
			decision: z
				.string()
				.nullable()
				.describe("The decision's ref (D4), with repo, for get_decision"),
		})
		.describe("What it is about"),
	createdAt: z.number().describe("Epoch ms"),
	closedAt: z.number().nullable(),
	nextAction: z.string(),
});

const TICKET_RECOVERY = recovery({
	not_found:
		"Use an id from open_ticket or list_tickets, or a get_inbox item's ticket.id, targets[].ticketId or subject.ticketId.",
	precondition:
		"Read it with get_ticket: it has closed, another agent holds it (reason ticket_claimed: leave it, or claim it once claimedUntil passes), you have not claimed the agents' ticket you are answering (reason not_claimed: claim_ticket first), it waits on a person (reason assigned_to_person), it is not a question an agent opened so it cannot be claimed, escalated or withdrawn (reason not_agent_ticket: answer_ticket settles it), it is a review's ticket that closes on its pull request (reason settled_on_pull_request: follow its nextAction), or the account holds 50 open tickets for that assignee (close_ticket withdraws ones you no longer need).",
});

const id = z
	.string()
	.describe(
		"The ticket's id, from open_ticket, list_tickets, or a get_inbox item (ticket.id, targets[].ticketId, subject.ticketId)",
	);
const agent = z.string().optional().describe("Your name, shown on the ticket");

export const TICKET_TOOLS = [
	tool({
		name: "open_ticket",
		title: "Open ticket",
		description:
			'Use it when you need a person to decide or tell you something you cannot find out yourself (which of two approaches, whether to delete data, a missing secret\'s owner): it puts one question in their CodePanel Inbox, where they answer with one press or a short reply, and push notifications reach them. Write question as one line they can answer without context (at most 300 characters); put what they need to know in details. Give at most 2 choices when the answer is one of them, suggested: the answer you would pick and why, and suggestedChoice: that choice exactly as listed, so the Inbox marks it. Name repo (owner/name) when it is about one. Pass to: "agents" when another agent (the Orchestrator, a lead) could settle it from the code, rules or budget, so a person sees it only if they escalate it, or if no agent takes it within 2 hours. Then call wait(kind: "ticket", id) and carry on with work that does not depend on it; do not open a second ticket for the same question. Needs tasks:write. Returns the ticket.',
		input: {
			question: z.string().trim().min(1).max(TICKET_QUESTION_MAX),
			details: z.string().trim().max(TICKET_DETAILS_MAX).optional(),
			choices: z.array(z.string().min(1).max(80)).max(2).optional(),
			suggested: z.string().max(300).optional(),
			suggestedChoice: z
				.string()
				.optional()
				.describe("The choice you suggest, exactly as in choices; the Inbox marks it"),
			repo: z.string().optional().describe("owner/name, when the question is about one repository"),
			to: z
				.enum(["person", "agents"])
				.optional()
				.describe(
					"person (default): the owner's Inbox; agents: the account's agents settle it and escalate it to a person only when they cannot",
				),
			agent: z.string().optional().describe("Your name, shown as who asked"),
		},
		output: { ticket },
		writes: true,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<{ ticket: Ticket }>("POST", "/tickets", a),
	}),
	tool({
		name: "get_ticket",
		title: "Get ticket",
		description:
			'Use it to read one ticket: still open, or how it closed (resolution answered, dismissed or withdrawn) and the person\'s answer. To block until it is answered, use wait(kind: "ticket", id) instead.',
		input: { id },
		output: { ticket },
		writes: false,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<{ ticket: Ticket }>("GET", "/tickets/get", a),
	}),
	tool({
		name: "answer_ticket",
		title: "Answer ticket",
		description:
			"Use it to answer a ticket: one waiting on agents that you claimed, or one waiting on a person in their name when they told you the answer. Send choice (one of its choices), reply (words), or dismiss: true. Never answer a ticket you opened yourself unless the person told you what to say. An agents' ticket needs your own claim first (claim_ticket), else it is refused with not_claimed. Other kinds settle through their own call: a permission takes choice Allow or Deny; a run's question takes reply, or Allow or Deny; a decision takes a choice or a reply, kept as the owner's decision (also needs reviews:write); a stopped run takes dismiss: true (also needs tasks:write); a review's ticket is refused with its nextAction. Needs interrupts:answer: a token an agent asked for has it only when the owner ticked it. Returns { before, after }.",
		input: {
			id,
			choice: z.string().optional(),
			reply: z.string().trim().max(TICKET_REPLY_MAX).optional(),
			dismiss: z.boolean().optional(),
			agent: z.string().optional().describe("Your name, recorded as who answered"),
		},
		output: { before: ticket, after: ticket },
		writes: true,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<TicketChange>("POST", "/tickets/answer", a),
	}),
	tool({
		name: "close_ticket",
		title: "Close ticket",
		description:
			"Use it to withdraw a ticket you opened that no longer needs an answer (you found it out, or the work moved on), so it leaves the person's Inbox. Only the token or app that opened a ticket can withdraw it (else forbidden, reason not_opener). Needs tasks:write. Returns { before, after }.",
		input: { id },
		output: { before: ticket, after: ticket },
		writes: true,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<TicketChange>("POST", "/tickets/close", a),
	}),
	tool({
		name: "list_tickets",
		title: "List tickets",
		description:
			'Use it to find tickets to work: assignee: "agents" lists the questions waiting on the account\'s agents (claim one with claim_ticket, then answer_ticket or escalate_ticket); "person" lists what waits on the owner, as the Inbox shows it: every kind of ask (permissions, questions, stopped runs, decisions, reviews) and agents\' tickets no agent took within 2 hours. kind narrows it to one kind. state open (default, oldest first), closed (latest resolution first) or all (newest creation first). Read-only. Returns { tickets, cut, nextCursor }. Pass nextCursor as cursor for more matches.',
		input: {
			assignee: z.enum(["person", "agents"]).optional().describe("Leave out for both"),
			repo: z
				.string()
				.optional()
				.describe("Use owner/name for a project or none for tickets without a project."),
			search: z
				.string()
				.optional()
				.describe(
					"Up to 16 words and 120 characters. Use [ticket:UUID] alone for an exact ticket. Otherwise matches ticket ID, repository, question, details, answer or author.",
				),
			cursor: z.string().optional().describe("Pass nextCursor with unchanged filters"),
			kind: z.enum(ASK_KINDS).optional().describe("Leave out for every kind"),
			state: z.enum(["open", "closed", "all"]).optional(),
			limit: z.number().int().min(1).max(100).optional().describe("Default 50"),
		},
		output: { tickets: z.array(ticket), cut: z.boolean(), nextCursor: z.string().nullable() },
		writes: false,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<TicketList>("GET", "/tickets/list", a),
	}),
	tool({
		name: "claim_ticket",
		title: "Claim ticket",
		description:
			"Use it before working an agents' ticket from list_tickets, so no other agent works it too: it holds the ticket for 30 minutes (claim again to renew). Then answer it with answer_ticket, or pass it to a person with escalate_ticket when it needs one. Refused while another agent holds it (reason ticket_claimed) or when it already waits on a person. Needs tasks:write. Returns { before, after }.",
		input: { id, agent },
		output: { before: ticket, after: ticket },
		writes: true,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<TicketChange>("POST", "/tickets/claim", a),
	}),
	tool({
		name: "escalate_ticket",
		title: "Escalate ticket",
		description:
			"Use it when an agents' ticket needs a person: a judgment your rules leave to them, money over budget, access you lack. It moves to the owner's Inbox and notifies them, showing reason (one or two sentences: what they decide and why an agent cannot). The agent that opened it keeps waiting on the same ticket. Needs your own claim first (claim_ticket), else refused with not_claimed. Needs tasks:write. Returns { before, after }.",
		input: { id, reason: z.string().min(1).max(500), agent },
		output: { before: ticket, after: ticket },
		writes: true,
		recover: TICKET_RECOVERY,
		run: (c, a) => c.request<TicketChange>("POST", "/tickets/escalate", a),
	}),
	tool({
		name: WAIT_FOR_TICKET_TOOL,
		title: "Wait for ticket",
		description:
			"Use it after open_ticket instead of polling get_ticket: blocks until a person answers, dismisses or withdraws the ticket. status closed: ticket.resolution says how, and ticket.answer holds the answer; timeout: still open, call again.",
		input: {
			ticketId: id,
			timeoutSeconds: z
				.number()
				.int()
				.positive()
				.max(MAX_WAIT_SECONDS)
				.optional()
				.describe("Seconds to wait, default your client's limit; that limit wins when shorter"),
		},
		output: { status: z.enum(["closed", "timeout"]), ticket, waitedMs: z.number() },
		writes: false,
		recover: READ_RECOVERY,
		run: (c, a, context) =>
			waitForTicket(c, {
				id: a.ticketId,
				timeoutMs: cappedWaitMs(context, a.timeoutSeconds),
				signal: context?.signal,
				progress: context?.progress,
				sleep: context?.sleep,
				now: context?.now,
			}),
	}),
];
