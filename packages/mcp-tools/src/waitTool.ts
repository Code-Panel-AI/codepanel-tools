/**
 * One `wait` for everything an agent blocks on (docs/harness-plan.md, HX-6):
 * a pull request's review, a coding agent's run or task, the inbox, and a
 * ticket a person owes an answer on. Each
 * kind keeps its own schema, handler and recovery, so a bad call is refused
 * as before and each result keeps its shape, with `kind` and one `cursor`.
 * The four old names stay callable for one release and are listed nowhere on
 * the hosted server.
 */
import { z } from "zod";
import { pr, repo, type ToolContext, type ToolDef, tool } from "./define";
import { invalid, replaced, runAs, toolNamed } from "./fold";
import { WAIT_FOR_TASK_TOOL } from "./followTask";
import { DETAIL_DESCRIPTION } from "./reviewView";
import { WAIT_FOR_TICKET_TOOL } from "./ticketTools";
import { CALL_LIMIT } from "./waitTools";

export const WAIT_TOOL = "wait";

const KINDS = ["review", "run", "task", "inbox", "ticket"] as const;
type WaitKind = (typeof KINDS)[number];

/** The tool each kind runs, which is also the old name that kind replaces. */
const KIND_TOOLS: Record<WaitKind, string> = {
	review: "wait_for_review",
	run: "wait_for_run",
	task: WAIT_FOR_TASK_TOOL,
	inbox: "wait_for_inbox",
	ticket: WAIT_FOR_TICKET_TOOL,
};

/** Said in the server instructions, so a skill or note that names an old tool still works. */
export const REPLACED_WAITS = Object.entries(KIND_TOOLS)
	.map(([kind, name]) => `${name} is wait(kind: "${kind}")`)
	.join(", ");

const MAX_CURSOR_CHARS = 100_000;

interface WaitArgs {
	kind?: WaitKind;
	id?: string;
	cursor?: string;
	[field: string]: unknown;
}

const BAD_CURSOR = "cursor is not one this tool returned: pass the last result's cursor, or none";

/** A run's cursor is the last event it has read. */
function seqOf(cursor: string): number {
	if (!/^\d+$/.test(cursor)) throw invalid(BAD_CURSOR);
	return Number(cursor);
}

/** The inbox's cursor is the keys already seen, as the last call returned them. */
function knownOf(cursor: string): unknown {
	try {
		return JSON.parse(cursor);
	} catch {
		throw invalid(BAD_CURSOR);
	}
}

/** What the kind's own tool takes, from the shared fields. */
function argsFor(
	kind: WaitKind,
	{ kind: _kind, id, cursor, ...rest }: WaitArgs,
): Record<string, unknown> {
	if (kind === "review") {
		if (id !== undefined || cursor !== undefined) {
			throw invalid("kind review takes repo and pr (and headSha or requestId), not id or cursor");
		}
		return rest;
	}
	if (kind === "inbox") {
		if (id !== undefined) throw invalid("kind inbox takes no id");
		return cursor === undefined ? rest : { ...rest, known: knownOf(cursor) };
	}
	if (id === undefined) throw invalid(`kind ${kind} needs id: the ${kind}'s id`);
	if (kind === "task" || kind === "ticket") {
		if (cursor !== undefined) throw invalid(`kind ${kind} takes no cursor`);
		return kind === "task" ? { ...rest, taskId: id } : { ...rest, ticketId: id };
	}
	return { ...rest, runId: id, ...(cursor === undefined ? {} : { afterSeq: seqOf(cursor) }) };
}

/** The cursor to pass back, whatever the kind calls its own. */
function cursorOf(kind: WaitKind, result: Record<string, unknown>): string | undefined {
	// A run followed through the API has no event cursor to resume from.
	if (kind === "run") return result.cursor == null ? undefined : String(result.cursor);
	if (kind === "inbox") return JSON.stringify(result.known);
	return undefined;
}

async function waitOn(
	targets: Record<WaitKind, ToolDef>,
	client: Parameters<ToolDef["run"]>[0],
	args: WaitArgs,
	context: ToolContext | undefined,
): Promise<unknown> {
	const kind = args.kind ?? "review";
	const result = (await runAs(
		targets[kind],
		`kind ${kind}`,
		client,
		argsFor(kind, args),
		context,
	)) as Record<string, unknown>;
	const { cursor: _own, ...rest } = result;
	const cursor = cursorOf(kind, result);
	return { ...rest, kind, ...(cursor === undefined ? {} : { cursor }) };
}

function waitTool(targets: Record<WaitKind, ToolDef>): ToolDef {
	return tool({
		name: WAIT_TOOL,
		title: "Wait",
		description: `Block until what you are waiting for needs you, instead of polling. kind review (default): repo and pr, optionally headSha to skip the automatic GitHub head check; returns once the round and pending disputes reach a verdict, with the review and \`steer\`. requestId waits for one request from trigger_review. kind run: id is a run id; returns when it ends or an interrupt waits. kind task: id is a task id; returns its report when it ends or needs the owner. kind inbox: returns when something new waits on the owner. kind ticket: id is a ticket id from open_ticket; returns once a person answers it (ticket.answer) or it closes. One call blocks up to ${CALL_LIMIT}; a timeout means call again, passing back cursor when the result has one.`,
		input: {
			kind: z.enum(KINDS).optional().describe("What to wait for; default review"),
			repo: repo.optional().describe("review: the repository as owner/name"),
			pr: pr.optional().describe("review: the pull request number"),
			headSha: z.string().optional().describe("review: the commit you pushed (git rev-parse HEAD)"),
			requestId: z
				.string()
				.optional()
				.describe("review: a request id to wait for, without headSha"),
			id: z
				.string()
				.optional()
				.describe("run: the run id; task: the task id; ticket: the ticket id"),
			cursor: z
				.string()
				.max(MAX_CURSOR_CHARS)
				.optional()
				.describe("run and inbox: the last result's cursor"),
			until: z
				.enum(["attention", "end"])
				.optional()
				.describe("run: end skips interrupts; default attention"),
			detail: z.boolean().optional().describe(`review: ${DETAIL_DESCRIPTION}`),
			timeoutSeconds: z
				.number()
				.int()
				.positive()
				.optional()
				.describe("Wait less than your client's limit"),
		},
		writes: false,
		run: (client, args, context) => waitOn(targets, client, args, context),
	});
}

/** The tools with `wait` added where the review wait was, and the old waits marked as replaced. */
export function foldWaits(tools: readonly ToolDef[]): ToolDef[] {
	const targets = Object.fromEntries(
		KINDS.map((kind) => [kind, toolNamed(tools, KIND_TOOLS[kind])]),
	) as Record<WaitKind, ToolDef>;
	return tools.flatMap((def) => {
		const kind = KINDS.find((k) => KIND_TOOLS[k] === def.name);
		if (!kind) return [def];
		const alias = replaced(def, `wait(kind: "${kind}")`);
		return kind === "review" ? [waitTool(targets), alias] : [alias];
	});
}
