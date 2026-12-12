/**
 * Outbound events (`/api/v1/event-endpoints`, `POST /api/v1/tasks/report`):
 * an account's signed-event endpoints, each event's deliveries, and an
 * external agent's report of how a task ended.
 */

export type EventTypeName =
	| "task.ended"
	| "run.ended"
	| "review.completed"
	| "gate.changed"
	| "inbox.item_created";
export type EventEndpointKindView = "https" | "slack";

export interface EventEndpointView {
	id: string;
	kind: EventEndpointKindView;
	urlHint: string;
	repo: string | null;
	events: EventTypeName[];
	description: string | null;
	state: "active" | "disabled";
	disabledReason: string | null;
	disabledAt: number | null;
	consecutiveFailures: number;
	lastSuccessAt: number | null;
	lastFailureAt: number | null;
	lastError: string | null;
	createdAt: number;
	nextAction: string | null;
}

export interface EventDeliveryView {
	id: string;
	eventId: string;
	type: EventTypeName;
	state: "pending" | "delivered" | "failed";
	attempts: number;
	nextAttemptAt: number | null;
	lastAttemptAt: number | null;
	lastStatus: number | null;
	lastError: string | null;
	deliveredAt: number | null;
	createdAt: number;
	payload: Record<string, unknown>;
}

export interface EventEndpointList {
	endpoints: EventEndpointView[];
}

export interface EventEndpointCreated {
	endpoint: EventEndpointView;
	/** The signing secret, shown only in this reply. */
	secret: string;
}

export interface EventTestReply {
	ok: boolean;
	status: number | null;
	error: string | null;
}

export interface TaskReported {
	taskId: string;
	runId: string;
	status: string;
	report: {
		state: string;
		summary: string | null;
		nextAction: string | null;
		left?: string | null;
		needsPerson?: string[];
	};
}
