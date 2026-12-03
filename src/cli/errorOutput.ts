/**
 * How a failed command is printed. With --json an agent parses stderr, so the
 * error keeps everything the server said (code, retryAfter, scope, reason,
 * nextAction) instead of only its message. Without it, a refusal that names
 * its next step (plan_required, agents_paused) prints that step under the
 * message, so whoever reads the text sees what to do.
 */
import { CodePanelError } from "@codepanel/client/client";

/** A failure as the text for stderr: the message, or with `json` one JSON line. */
export function errorText(error: unknown, json: boolean): string {
	const message = error instanceof Error ? error.message : String(error);
	const details = error instanceof CodePanelError ? { status: error.status, ...error.details } : {};
	if (json) return JSON.stringify({ error: { message, ...details } });
	const next: unknown = "nextAction" in details ? details.nextAction : undefined;
	return typeof next === "string" && next ? `${message}\nnext: ${next}` : message;
}
