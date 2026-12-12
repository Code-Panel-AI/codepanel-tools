/**
 * Outbound events: the endpoints an account sends signed events to
 * (`/event-endpoints`), their deliveries, and `report_task`, how an agent
 * working outside CodePanel's hosts says a task ended so `task.ended`
 * reaches the ticket or Slack thread that started it.
 */
import { z } from "zod";
import type {
	EventDeliveryView,
	EventEndpointCreated,
	EventEndpointList,
	EventEndpointView,
	EventTestReply,
	TaskReported,
} from "../../client/src/eventTypes";
import { READ_RECOVERY, TASK_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const EVENT_TYPES = [
	"task.ended",
	"run.ended",
	"review.completed",
	"gate.changed",
	"inbox.item_created",
] as const;

const RECOVERY = {
	...READ_RECOVERY,
	not_found:
		"Get an endpoint id from list_event_endpoints, or a delivery id from list_event_deliveries.",
	precondition:
		"Fix what the message names: an https URL on a public host (or a Slack incoming-webhook URL with kind slack), at most 20 endpoints, or enable_event_endpoint first.",
};

const endpointId = z.string().describe("The endpoint's id, from list_event_endpoints");

const endpointSchema = z.object({
	id: z.string(),
	kind: z.enum(["https", "slack"]),
	urlHint: z.string(),
	repo: z.string().nullable(),
	events: z.array(z.string()),
	description: z.string().nullable(),
	state: z.enum(["active", "disabled"]),
	disabledReason: z.string().nullable(),
	consecutiveFailures: z.number(),
	lastSuccessAt: z.number().nullable(),
	lastError: z.string().nullable(),
	nextAction: z.string().nullable(),
});

export const EVENT_TOOLS = [
	tool({
		name: "list_event_endpoints",
		title: "List event endpoints",
		description:
			"Use it to see where the account sends signed events (task.ended, run.ended, review.completed, gate.changed, inbox.item_created): each endpoint's id, kind (https: a signed JSON POST; slack: a Slack incoming webhook), urlHint (the URL is never returned), repo (null: every repository), events (empty: every type), state (active or disabled, with disabledReason), consecutiveFailures, lastSuccessAt, lastError and nextAction.",
		input: {},
		output: { endpoints: z.array(endpointSchema) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<EventEndpointList>("GET", "/event-endpoints"),
	}),
	tool({
		name: "create_event_endpoint",
		title: "Create event endpoint",
		description:
			"Use it to have CodePanel tell a receiver when something happens, most often task.ended so a ticket or Slack thread hears how its task ended wherever it ran (cloud, local runner or an external agent's report_task). Pass url (https on a public host; or a Slack incoming-webhook URL with kind slack), events (omit for every type), repo (owner/name, omit for the whole account) and description. Returns { endpoint, secret }: secret (whsec_…) signs every event in the X-CodePanel-Signature header (t=<unix>,v1=<hex HMAC-SHA256 of t.body>) and is shown only this once, so store it with the receiver now. Needs repos:write. Undo with delete_event_endpoint.",
		input: {
			url: z.string().describe("The receiver's https URL, or a Slack incoming-webhook URL"),
			kind: z.enum(["https", "slack"]).optional().describe("https (default) or slack"),
			events: z
				.array(z.enum(EVENT_TYPES))
				.optional()
				.describe("Types to send; omit for every type"),
			repo: z.string().optional().describe("owner/name: only this repository's events"),
			description: z.string().max(200).optional(),
		},
		writes: true,
		recover: RECOVERY,
		run: (c, a) => c.request<EventEndpointCreated>("POST", "/event-endpoints", a),
	}),
	tool({
		name: "delete_event_endpoint",
		title: "Delete event endpoint",
		description:
			"Removes an event endpoint and its delivery history; nothing more is sent to it. Needs repos:write. Returns { deleted }.",
		input: { endpointId },
		writes: true,
		recover: RECOVERY,
		run: (c, a) => c.request<{ deleted: EventEndpointView }>("POST", "/event-endpoints/delete", a),
	}),
	tool({
		name: "enable_event_endpoint",
		title: "Enable event endpoint",
		description:
			"Turns an endpoint back on after CodePanel turned it off for failing (20 failed attempts in a row, or an event undelivered for a day). Its pending deliveries go out at once; ones given up stay failed (redeliver_event sends one again). Needs repos:write.",
		input: { endpointId },
		writes: true,
		recover: RECOVERY,
		run: (c, a) => c.request<{ endpoint: EventEndpointView }>("POST", "/event-endpoints/enable", a),
	}),
	tool({
		name: "test_event_endpoint",
		title: "Test event endpoint",
		description:
			"Sends a signed event.test event to the endpoint now and returns how the receiver answered: { ok, status, error }. Records nothing and does not count toward turning the endpoint off. Needs repos:write.",
		input: { endpointId },
		writes: true,
		recover: RECOVERY,
		run: (c, a) => c.request<EventTestReply>("POST", "/event-endpoints/test", a),
	}),
	tool({
		name: "list_event_deliveries",
		title: "List event deliveries",
		description:
			"An endpoint's deliveries, newest first: id (the X-CodePanel-Delivery header), eventId (the payload's id; dedupe on it), type, state (pending, delivered, or failed once given up a day after the event), attempts, nextAttemptAt, lastStatus, lastError and the payload. state filters; limit is at most 100 (default 50).",
		input: {
			endpointId,
			state: z.enum(["pending", "delivered", "failed"]).optional(),
			limit: z.number().int().min(1).max(100).optional(),
		},
		writes: false,
		recover: RECOVERY,
		run: (c, { endpointId: id, state, limit }) => {
			const query = new URLSearchParams({
				endpointId: id,
				...(state ? { state } : {}),
				...(limit ? { limit: String(limit) } : {}),
			});
			return c.request<{ deliveries: EventDeliveryView[] }>(
				"GET",
				`/event-endpoints/deliveries?${query}`,
			);
		},
	}),
	tool({
		name: "redeliver_event",
		title: "Redeliver event",
		description:
			"Sends one delivery again now, whatever its state, with the same event id, so a receiver that dedupes on it handles it once. Needs repos:write.",
		input: { deliveryId: z.string().describe("The delivery's id, from list_event_deliveries") },
		writes: true,
		recover: RECOVERY,
		run: (c, a) =>
			c.request<{ delivery: EventDeliveryView }>("POST", "/event-endpoints/redeliver", a),
	}),
	tool({
		name: "report_task",
		title: "Report a task's end",
		description:
			"Use it when you (Claude Code, Codex, ChatGPT or another agent outside CodePanel's runners) worked a CodePanel task and are done with it: it records your run and ends the task, so task.ended goes to the account's event endpoints and the ticket or Slack thread that started the task hears how it went. Pass taskId, agent (your name), status (succeeded, failed or stopped), summary (what you did), left (what is left, if anything), needsPerson (each thing only a person can do), prNumber and model if you know them. Refused while a CodePanel runner or cloud run is working the task (that run reports itself) and on a cancelled task. A second report after the first adds another run. Needs tasks:write.",
		input: {
			taskId: z
				.string()
				.describe("The task's id, from start_task, list_tasks or the ticket that started it"),
			agent: z.string().describe("Who did the work: claude-code, codex, chatgpt, …"),
			status: z.enum(["succeeded", "failed", "stopped"]),
			summary: z.string().describe("What was done, in a few sentences"),
			left: z.string().optional().describe("What is left, if anything"),
			needsPerson: z
				.array(z.string())
				.optional()
				.describe("Each thing only a person can do, one per item"),
			prNumber: z.number().int().positive().optional(),
			model: z.string().optional().describe("The model that did the work, if known"),
		},
		writes: true,
		recover: TASK_RECOVERY,
		run: (c, a) => c.request<TaskReported>("POST", "/tasks/report", a),
	}),
];
