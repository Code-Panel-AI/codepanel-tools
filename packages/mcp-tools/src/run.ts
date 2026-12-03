import { type CodePanelClient, CodePanelError } from "../../client/src/client";
import { AGENT_FEEDBACK_TOOL } from "./agentFeedbackTool";
import type { ToolContext, ToolDef } from "./define";

export interface ToolResult {
	[key: string]: unknown;
	content: Array<{ type: "text"; text: string }>;
	isError?: boolean;
}

/**
 * Errors a report would not help with: ones that already say what to do next
 * (a scope to add, a wait, a refusal with its reason such as credits, a plan
 * or the round limit), a bad token, and server failures, which CodePanel's own
 * error tracking already sees. Asking for feedback on those would be noise.
 */
const NO_NUDGE_CODES = new Set([
	"missing_scope",
	"rate_limited",
	"precondition",
	"unauthorized",
	"internal",
]);

/** Said once, at the moment an agent is stuck, since not every client shows server instructions. */
export const FEEDBACK_NUDGE = `If this message doesn't tell you how to fix the call, tell the CodePanel team with ${AGENT_FEEDBACK_TOOL} once you're done.`;

function nudges(details: Record<string, unknown>): boolean {
	if (typeof details.nextAction === "string") return false;
	return typeof details.code !== "string" || !NO_NUDGE_CODES.has(details.code);
}

/** The server's details, with the tool's next action for the code when the server named none. */
function recovered(def: ToolDef, details: Record<string, unknown>): Record<string, unknown> {
	if (details.nextAction !== undefined || typeof details.code !== "string") return details;
	const next = def.recover?.[details.code as keyof NonNullable<ToolDef["recover"]>];
	return next === undefined ? details : { ...details, nextAction: next };
}

/**
 * A tool error: the message for a reader, then the same as JSON with its code
 * for a parser. Unless the error explains itself, the reader's text ends with
 * FEEDBACK_NUDGE; the JSON stays exactly the server's.
 */
export function errorResult(
	message: string,
	details: Record<string, unknown> = {},
	options: { nudge?: boolean } = {},
): ToolResult {
	const nudge = options.nudge ?? nudges(details);
	const text = `CodePanel: ${message}${nudge ? `\n\n${FEEDBACK_NUDGE}` : ""}`;
	const content: ToolResult["content"] = [{ type: "text", text }];
	if (details.code !== undefined) {
		content.push({ type: "text", text: JSON.stringify({ error: message, ...details }) });
	}
	return { content, isError: true };
}

/**
 * Run a tool and shape the answer for the assistant. Failures come back as
 * tool errors carrying the server's message ("No working API key for openai")
 * and, when the server gave one, its stable code (missing_scope, not_found,
 * ...), so the assistant can act on them instead of seeing a protocol fault.
 */
export async function runTool(
	def: ToolDef,
	client: CodePanelClient,
	args: Record<string, unknown>,
	context?: ToolContext,
): Promise<ToolResult> {
	try {
		// The client's own requests end with the call too, not only its sleeps.
		const bound = context?.signal ? client.withSignal(context.signal) : client;
		const raw = await def.run(bound, args, context);
		const result = context?.decorate ? context.decorate(raw) : raw;
		// Compact: the reader is a model, and indentation costs it tokens.
		const content: ToolResult["content"] = [{ type: "text", text: JSON.stringify(result) }];
		// A tool with an outputSchema owes its declared result as structuredContent; peers stay in the text.
		return def.output ? { content, structuredContent: raw } : { content };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const details = recovered(def, error instanceof CodePanelError ? { ...error.details } : {});
		// The feedback tool's own failure never asks for feedback about itself.
		return errorResult(message, details, def.name === AGENT_FEEDBACK_TOOL ? { nudge: false } : {});
	}
}
