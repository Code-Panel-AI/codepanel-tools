/**
 * How every tool reads its arguments, on the hosted /mcp and the stdio server
 * alike. A key the tool does not declare is refused by name, never dropped:
 * a dropped key answers ok while doing less than the caller asked (a
 * misspelled filter returns everything; a misspelled setting changes nothing).
 * The refusal names the closest declared key, so the retry is one call.
 */
import { z } from "zod";

/** Where the hosted docs say which tools each server lists. */
export const HOSTED_TOOLS_DOC =
	"https://codepanel.ai/docs/mcp-server#which-tools-the-hosted-server-lists";

/** Edits allowed for a suggestion: a third of the name, so a short name needs a near match. */
function maxEdits(name: string): number {
	return Math.max(1, Math.floor(name.length / 3));
}

/** Longer than any declared key or tool name (64 at most), so not worth comparing. */
const MAX_SUGGEST_LENGTH = 64;

/** Undeclared keys a refusal names; any more are counted, not listed. */
const MAX_NAMED_KEYS = 5;

function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			const swap = a[i - 1] === b[j - 1] ? 0 : 1;
			current[j] = Math.min(
				(previous[j] ?? 0) + 1,
				(current[j - 1] ?? 0) + 1,
				(previous[j - 1] ?? 0) + swap,
			);
		}
		previous = current;
	}
	return previous[b.length] ?? 0;
}

/** The candidate closest to `name`, ignoring case, or undefined when none is close. */
export function closestName(name: string, candidates: Iterable<string>): string | undefined {
	if (name.length > MAX_SUGGEST_LENGTH) return undefined;
	const wanted = name.toLowerCase();
	let best: { name: string; distance: number } | undefined;
	for (const candidate of candidates) {
		const distance = editDistance(wanted, candidate.toLowerCase());
		if (distance <= maxEdits(name) && (!best || distance < best.distance)) {
			best = { name: candidate, distance };
		}
	}
	return best?.name;
}

/** The message for keys an object does not declare, with the closest declared key for each. */
function unrecognizedKeys(keys: readonly string[], declared: readonly string[]): string {
	const named = keys.slice(0, MAX_NAMED_KEYS).map((key) => {
		const near = closestName(key, declared);
		return near ? `"${key}" (did you mean "${near}"?)` : `"${key}"`;
	});
	const more = keys.length - named.length;
	const label = keys.length === 1 ? "Unrecognized key" : "Unrecognized keys";
	const listed = `${label}: ${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
	const accepted =
		declared.length > 0 ? `Accepted: ${declared.join(", ")}` : "This tool takes no arguments.";
	return `${listed} ${accepted}`;
}

/** A tool's arguments as a strict object whose unknown-key error suggests the closest key. */
export function toolArgs<S extends z.ZodRawShape>(def: { input: S }) {
	const declared = Object.keys(def.input);
	return z.strictObject(def.input, {
		error: (issue) =>
			issue.code === "unrecognized_keys" ? unrecognizedKeys(issue.keys, declared) : undefined,
	});
}

/**
 * `agent` names the caller, which the server already knows (withAgentName in
 * tools.ts fills it in for the tools that declare it). A connector that sends
 * it to every tool got it dropped before arguments were strict, so on a tool
 * that does not declare it, it is still dropped rather than refused.
 */
const CALLER_KEY = "agent";

/** `args` without the caller's name when the tool does not declare one. */
export function withoutCallerKey(
	def: { input: z.ZodRawShape },
	args: Record<string, unknown>,
): Record<string, unknown> {
	if (CALLER_KEY in def.input || !(CALLER_KEY in args)) return args;
	const { [CALLER_KEY]: _caller, ...rest } = args;
	return rest;
}

/** The protocol error for a tool name this server does not list. */
export function unknownToolMessage(
	name: string,
	listed: readonly string[],
	everywhere: readonly string[],
): string {
	// A real tool this server leaves out says where it is, even when a listed name is close.
	if (everywhere.includes(name)) {
		return `${name} is not on this server. The local server (codepanel-mcp), the codepanel CLI and /api/v1 have it: ${HOSTED_TOOLS_DOC}`;
	}
	const near = closestName(name, listed);
	if (near) return `Unknown tool: ${name}. Did you mean ${near}?`;
	return `Unknown tool: ${name}. tools/list names the tools this server has.`;
}
