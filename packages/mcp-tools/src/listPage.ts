/**
 * Pages and compact views for the agent app's MCP lists. Coding agents and
 * connections are capped at 50 an account, so the route returns them whole
 * and the tool pages them here; the cursor names the last item a page
 * showed, so another item added or removed before it never shifts the next
 * page. If that last item itself is removed, the cursor is refused with the
 * next action to list again from the start, rather than skipping or
 * repeating items. Tasks page on the server (GET /tasks's cursor).
 */
import { z } from "zod";
import { CodePanelError } from "../../client/src/client";

export const PAGE_DEFAULT = 20;
export const PAGE_MAX = 50;

const LIST_AGAIN = "Call again without cursor to start from the first page.";

/** The inputs every paged list takes. */
export const pageInput = {
	limit: z
		.number()
		.int()
		.min(1)
		.max(PAGE_MAX)
		.optional()
		.describe(`Items per page, default ${PAGE_DEFAULT}`),
	cursor: z.string().optional().describe("nextCursor from the previous page"),
};

export const nextCursor = z
	.string()
	.nullable()
	.describe("Pass as cursor for the next page; null on the last");

/** Adds `detail` to a read: compact by default. */
export function detailInput(adds: string) {
	return z.boolean().optional().describe(`Add ${adds}; compact without it`);
}

// btoa and atob, not Buffer: the hosted /mcp runs these tools in Convex's runtime, which has no Buffer. Ids are ASCII.
function encode(after: string): string {
	return btoa(JSON.stringify({ after })).replaceAll("+", "-").replaceAll("/", "_");
}

function decode(cursor: string): string | null {
	try {
		const parsed: unknown = JSON.parse(atob(cursor.replaceAll("-", "+").replaceAll("_", "/")));
		const after = (parsed as { after?: unknown } | null)?.after;
		return typeof after === "string" ? after : null;
	} catch {
		return null;
	}
}

/** One page of `items`, after the item the cursor names. */
export function pageOf<T extends { id: string }>(
	items: readonly T[],
	args: { limit?: number; cursor?: string },
): { page: T[]; total: number; nextCursor: string | null } {
	let start = 0;
	if (args.cursor !== undefined) {
		const after = decode(args.cursor);
		const index = after === null ? -1 : items.findIndex((item) => item.id === after);
		if (index < 0) {
			throw new CodePanelError(
				400,
				"cursor does not match this list: the item it follows is gone",
				{
					code: "invalid_input",
					nextAction: LIST_AGAIN,
				},
			);
		}
		start = index + 1;
	}
	const page = items.slice(start, start + (args.limit ?? PAGE_DEFAULT));
	const last = page[page.length - 1];
	const more = start + page.length < items.length;
	return { page, total: items.length, nextCursor: more && last ? encode(last.id) : null };
}

/** Just the named keys of `value`, in a compact view. */
export function pick<T extends object, K extends keyof T>(
	value: T,
	keys: readonly K[],
): Pick<T, K> {
	const out = {} as Pick<T, K>;
	for (const key of keys) out[key] = value[key];
	return out;
}
