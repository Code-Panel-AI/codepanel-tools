/**
 * `codepanel events` lists the account's event endpoints;
 * `events add <url> [--kind slack] [--events a,b] [--repo owner/name] [--description text]`
 * adds one and prints its signing secret, once; `events delete|enable|test <id>`,
 * `events deliveries <id> [--state s] [--limit n]` and `events redeliver <deliveryId>`.
 * `codepanel task report <taskId> --agent name --status succeeded|failed|stopped --summary text
 * [--left text] [--needs-person "a; b"] [--pr n] [--model id]` is how an agent outside
 * CodePanel's runners ends a task it worked (POST /tasks/report).
 */
import type { CodePanelClient } from "@codepanel/client/client";
import type {
	EventDeliveryView,
	EventEndpointCreated,
	EventEndpointList,
	EventEndpointView,
	EventTestReply,
	TaskReported,
} from "@codepanel/client/eventTypes";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

const EVENT_TYPES = [
	"task.ended",
	"run.ended",
	"review.completed",
	"gate.changed",
	"inbox.item_created",
] as const;
const DELIVERY_STATES = ["pending", "delivered", "failed"] as const;
const REPORT_STATUSES = ["succeeded", "failed", "stopped"] as const;
type EventType = (typeof EVENT_TYPES)[number];

export type EventsCommand =
	| { kind: "events" }
	| {
			kind: "events.add";
			url: string;
			endpointKind?: "https" | "slack";
			events?: EventType[];
			repo?: string;
			description?: string;
	  }
	| { kind: "events.delete" | "events.enable" | "events.test"; endpointId: string }
	| {
			kind: "events.deliveries";
			endpointId: string;
			state?: (typeof DELIVERY_STATES)[number];
			limit?: number;
	  }
	| { kind: "events.redeliver"; deliveryId: string }
	| {
			kind: "task.report";
			taskId: string;
			agent: string;
			status: (typeof REPORT_STATUSES)[number];
			summary: string;
			left?: string;
			needsPerson?: string[];
			prNumber?: number;
			model?: string;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
	required(name: string): string;
}

function oneOf<T extends string>(
	value: string | undefined,
	allowed: readonly T[],
	name: string,
): T | undefined {
	if (value === undefined) return undefined;
	if (!(allowed as readonly string[]).includes(value))
		throw new UsageError(`--${name} must be one of ${allowed.join(", ")}`);
	return value as T;
}

function positiveInt(value: string | undefined, name: string): number | undefined {
	if (value === undefined) return undefined;
	if (!/^[1-9]\d*$/.test(value)) throw new UsageError(`--${name} must be a positive whole number`);
	return Number(value);
}

function idArg(value: string | undefined, what: string): string {
	if (!value) throw new UsageError(`expected ${what}`);
	return value;
}

function parseAdd(rest: string[], r: FlagReader): EventsCommand {
	const [url, ...extra] = rest;
	noExtra(extra);
	const events = r
		.flag("events")
		?.split(",")
		.map((e) => e.trim())
		.filter((e) => e !== "");
	for (const e of events ?? []) oneOf(e, EVENT_TYPES, "events");
	return {
		kind: "events.add",
		url: idArg(url, "the receiver's URL"),
		endpointKind: oneOf(r.flag("kind"), ["https", "slack"] as const, "kind"),
		events: events as EventType[] | undefined,
		repo: r.flag("repo"),
		description: r.flag("description"),
	};
}

/** `positionals` are what follows `events`. */
export function parseEvents(positionals: string[], r: FlagReader): EventsCommand {
	const [verb, ...rest] = positionals;
	if (verb === undefined) return { kind: "events" };
	if (verb === "add") return parseAdd(rest, r);
	const [id, ...extra] = rest;
	noExtra(extra);
	if (verb === "delete" || verb === "enable" || verb === "test")
		return { kind: `events.${verb}`, endpointId: idArg(id, "an endpoint id") };
	if (verb === "deliveries") {
		return {
			kind: "events.deliveries",
			endpointId: idArg(id, "an endpoint id"),
			state: oneOf(r.flag("state"), DELIVERY_STATES, "state"),
			limit: positiveInt(r.flag("limit"), "limit"),
		};
	}
	if (verb === "redeliver")
		return { kind: "events.redeliver", deliveryId: idArg(id, "a delivery id") };
	throw new UsageError(
		"expected events, events add, delete, enable, test, deliveries or redeliver",
	);
}

/** `positionals` are what follows `task report`. */
export function parseTaskReport(positionals: string[], r: FlagReader): EventsCommand {
	const [taskId, ...extra] = positionals;
	noExtra(extra);
	const needs = r
		.flag("needs-person")
		?.split(";")
		.map((n) => n.trim())
		.filter((n) => n !== "");
	return {
		kind: "task.report",
		taskId: idArg(taskId, "a task id"),
		agent: r.flag("agent") ?? process.env.CODEPANEL_AGENT ?? r.required("agent"),
		status: oneOf(
			r.required("status"),
			REPORT_STATUSES,
			"status",
		) as (typeof REPORT_STATUSES)[number],
		summary: r.required("summary"),
		left: r.flag("left"),
		needsPerson: needs && needs.length > 0 ? needs : undefined,
		prNumber: positiveInt(r.flag("pr"), "pr"),
		model: r.flag("model"),
	};
}

export function executeEvents(command: EventsCommand, client: CodePanelClient): Promise<unknown> {
	switch (command.kind) {
		case "events":
			return client.request<EventEndpointList>("GET", "/event-endpoints");
		case "events.add": {
			const { kind: _, endpointKind, ...rest } = command;
			return client.request<EventEndpointCreated>("POST", "/event-endpoints", {
				...rest,
				...(endpointKind ? { kind: endpointKind } : {}),
			});
		}
		case "events.delete":
			return client.request("POST", "/event-endpoints/delete", { endpointId: command.endpointId });
		case "events.enable":
			return client.request("POST", "/event-endpoints/enable", { endpointId: command.endpointId });
		case "events.test":
			return client.request<EventTestReply>("POST", "/event-endpoints/test", {
				endpointId: command.endpointId,
			});
		case "events.deliveries": {
			const query = new URLSearchParams({
				endpointId: command.endpointId,
				...(command.state ? { state: command.state } : {}),
				...(command.limit ? { limit: String(command.limit) } : {}),
			});
			return client.request<{ deliveries: EventDeliveryView[] }>(
				"GET",
				`/event-endpoints/deliveries?${query}`,
			);
		}
		case "events.redeliver":
			return client.request("POST", "/event-endpoints/redeliver", {
				deliveryId: command.deliveryId,
			});
		case "task.report": {
			const { kind: _, ...body } = command;
			return client.request<TaskReported>("POST", "/tasks/report", body);
		}
	}
}

const when = (ms: number | null) => (ms === null ? "never" : new Date(ms).toISOString());

function endpointLine(e: EventEndpointView): string {
	const scope = e.repo ?? "all repositories";
	const types = e.events.length === 0 ? "every event" : e.events.join(", ");
	const health =
		e.state === "disabled"
			? `OFF: ${e.disabledReason ?? "turned off"}`
			: e.consecutiveFailures > 0
				? `${e.consecutiveFailures} failing: ${e.lastError ?? ""}`
				: `ok, last delivered ${when(e.lastSuccessAt)}`;
	const next = e.nextAction ? `\n    next: ${e.nextAction}` : "";
	return `  ${e.id} ${e.kind} ${e.urlHint}\n    ${scope} · ${types} · ${health}${next}`;
}

function deliveryLine(d: EventDeliveryView): string {
	const answer = d.lastStatus !== null ? `HTTP ${d.lastStatus}` : (d.lastError ?? "not tried yet");
	const next =
		d.state === "pending" && d.nextAttemptAt !== null ? `, next ${when(d.nextAttemptAt)}` : "";
	return `  ${d.id} ${d.type} ${d.state}, ${d.attempts} attempt(s), ${answer}${next}`;
}

export function formatEvents(command: EventsCommand, result: unknown): string {
	switch (command.kind) {
		case "events": {
			const { endpoints } = result as EventEndpointList;
			return endpoints.length === 0
				? "No event endpoints. Add one with codepanel events add <url>."
				: endpoints.map(endpointLine).join("\n");
		}
		case "events.add": {
			const { endpoint, secret } = result as EventEndpointCreated;
			return `Added ${endpoint.id} (${endpoint.urlHint}).\nSigning secret, shown only now: ${secret}\nVerify X-CodePanel-Signature with it; see /docs/events-and-webhooks.`;
		}
		case "events.test": {
			const r = result as EventTestReply;
			return r.ok
				? `The receiver answered ${r.status}: the endpoint works.`
				: `The test failed: ${r.error ?? `HTTP ${r.status}`}.`;
		}
		case "events.deliveries": {
			const { deliveries } = result as { deliveries: EventDeliveryView[] };
			return deliveries.length === 0
				? "No deliveries yet."
				: deliveries.map(deliveryLine).join("\n");
		}
		case "events.redeliver":
			return `Queued ${(result as { delivery: EventDeliveryView }).delivery.id} to send again now.`;
		case "events.delete":
			return `Deleted ${command.endpointId}.`;
		case "events.enable":
			return `Enabled ${command.endpointId}; its pending deliveries go out now.`;
		case "task.report": {
			const r = result as TaskReported;
			return `Reported task ${r.taskId} ${r.status} (run ${r.runId}). ${r.report.nextAction ?? ""}`.trim();
		}
	}
}
