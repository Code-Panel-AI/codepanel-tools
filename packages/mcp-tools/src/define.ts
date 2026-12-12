/**
 * What every MCP tool definition is made of: its shape, a typed constructor,
 * and the input fields most tools share.
 */
import { z } from "zod";
import type { ApiErrorCode } from "../../client/src/apiTypes";
import { type CodePanelClient, ESCALATION_TRIGGERS } from "../../client/src/client";
import type { LocalRunnerHandle } from "../../client/src/waitRun";

export const repo = z
	.string()
	.regex(/^[\w.-]+\/[\w.-]+$/)
	.describe("Repository as owner/name");
export const pr = z.number().int().positive().describe("Pull request number");
/** A PR's automatic round limit: a count, or "+N", "stop" or "reset" as in `/rounds`. */
export const rounds = z
	.union([z.number().int().min(0).max(50), z.string()])
	.describe('0 to 50 (0 stops, like "stop"), "+N", "stop" or "reset"');
/** The repository's cap on automatic rounds per pull request. */
const maxAutoRounds = z
	.number()
	.int()
	.min(1)
	.max(50)
	.nullable()
	.optional()
	.describe(
		"Automatic review rounds per pull request (1-50), or null for no limit. /review still runs past it.",
	);
/** How many rounds in all a bot may extend a pull request to with `/rounds`. */
const botMaxRounds = z
	.number()
	.int()
	.min(0)
	.max(50)
	.nullable()
	.optional()
	.describe(
		"Rounds in all a bot commenting /rounds may extend a pull request to (0-50; 0 stops bots adding rounds), or null for the default of 5. Owners, members and collaborators are not held to it.",
	);
/** The round from which reviews carry the step-back notice. */
const stepBackAfterRounds = z
	.number()
	.int()
	.min(0)
	.max(50)
	.nullable()
	.optional()
	.describe(
		"The round from which the review carries a step-back notice (payload.stepBack) advising to reconsider the approach rather than patch the latest finding (0-50; 0 turns it off), or null for the default of 3. It stops nothing and never changes the gate.",
	);
/** Hours a pull request waits on its author before the one idle nudge. */
const idleNudgeHours = z
	.number()
	.int()
	.min(0)
	.max(23)
	.nullable()
	.optional()
	.describe(
		"Hours without a push, comment, rating or read after which CodePanel posts one comment naming the pull request's nextAction, when that action is its author's (0-23; 0 turns it off), or null for the default of 6. Once per head commit, at most 10 a day per repository; it changes no status or gate.",
	);
/** A repository's round settings, as update_repo_settings takes them. */
export const roundSettings = { maxAutoRounds, botMaxRounds, stepBackAfterRounds, idleNudgeHours };
/** Who to ask about findings no agent can settle (payload.escalation). */
export const escalation = z
	.strictObject({
		contacts: z.array(z.string()).min(1).max(5).describe("1-5 GitHub logins to ask, @ optional"),
		triggers: z
			.array(z.enum(ESCALATION_TRIGGERS))
			.min(1)
			.optional()
			.describe(
				"When to ask: upheld_critical (a critical the orchestrator upheld after the author's dispute), round_limit (a critical left at the round limit), step_back (anything gated left while the step-back notice shows), novel (a warning or critical the orchestrator judged a decision for a person; needs REVIEW_NOVEL_ESCALATION on). Absent means upheld_critical and round_limit.",
			),
	})
	.nullable()
	.optional()
	.describe(
		"Escalate findings no agent can settle to these people: nextAction becomes escalate, the commit status names them and one PR comment asks them to answer with /feedback. Null clears it; absent leaves it. Off unless set. A token may add contacts but not remove them (403); a person removes them in the dashboard.",
	);
/** Judge a change outside its author's model family (payload.crossFamily). */
export const crossFamilyReview = z
	.strictObject({
		enabled: z.boolean(),
		fullLanePaths: z
			.array(z.string())
			.max(50)
			.optional()
			.describe(
				"Globs over changed files; a pull request that changes one is full lane: its verdict also comes from a frontier model",
			),
		fullLaneMarker: z
			.string()
			.optional()
			.describe(
				'A phrase or heading in the pull request description that makes it full lane, e.g. "## Whiteboard defense"',
			),
	})
	.nullable()
	.optional()
	.describe(
		"Never judge a change only by the model family that wrote it: when the author's family is known, the orchestrator runs on a usable model of another family, with the choice on payload.crossFamily and the review comment. Null clears it; absent leaves it. Off unless set. A token may turn it on but not off (403); a person turns it off in the dashboard.",
	);
export const panelId = z.string().describe("Panel id, from get_panel");

export interface LocalRunnerPort {
	/** The live runner that claimed a run (by get_run's runner.runnerId), else the first one. */
	find(runnerId?: string | null): LocalRunnerHandle | null;
	/** Asks it to check for queued tasks now; true when it answered. */
	wake(): Promise<boolean>;
}

/** What the server hands a running tool besides its arguments. */
export interface ToolContext {
	/** Fires when the client cancels the call. */
	signal?: AbortSignal;
	/** Lets a long call tell the client it is still alive. */
	progress?: (message: string) => void;
	/** The clock a waiting tool polls by. Injected in tests. */
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	now?: () => number;
	/**
	 * The longest one call may block, whatever timeoutSeconds asks for: below
	 * the client's own timeout (TOOL_WAIT_CAP_MS in packages/client/src/waitMessages.ts).
	 * A wait cut short says to call again, as any timeout does.
	 */
	maxWaitMs?: number;
	/**
	 * Adds to a successful result before it is sent, such as the local
	 * server's `peers` block (presence.ts). The remote server passes none.
	 */
	decorate?: (result: unknown) => unknown;
	/**
	 * The runner on this machine, from the stdio server only: the hosted
	 * server runs in Convex, which has no file system or loopback to reach one.
	 */
	localRunner?: LocalRunnerPort;
}

export interface ToolDef {
	name: string;
	/** Human-readable name shown by clients and required by the Claude connectors directory. */
	title: string;
	description: string;
	input: z.ZodRawShape;
	/** False for reads. Writes are flagged so clients can ask before running them. */
	writes: boolean;
	/**
	 * The result's shape, listed as the tool's outputSchema; a tool with one
	 * also returns its result as structuredContent.
	 */
	output?: z.ZodRawShape;
	/**
	 * The call to make next for each error code, added to an error that does
	 * not carry its own nextAction (run.ts), so an agent acts on the code.
	 */
	recover?: Recovery;
	/** Whether the same call again changes nothing more; writes only (shared.ts). */
	idempotent?: boolean;
	/** Set on an old name kept for one release: callable, and left off the hosted listing. */
	replacedBy?: string;
	run: (
		client: CodePanelClient,
		args: Record<string, unknown>,
		context?: ToolContext,
	) => Promise<unknown>;
}

export type Recovery = Partial<Record<ApiErrorCode, string>>;

/** Narrow `args` to the tool's declared shape. The SDK has already validated it. */
export function tool<S extends z.ZodRawShape>(def: {
	name: string;
	title: string;
	description: string;
	input: S;
	writes: boolean;
	output?: z.ZodRawShape;
	recover?: Recovery;
	idempotent?: boolean;
	run: (
		client: CodePanelClient,
		args: z.infer<z.ZodObject<S>>,
		context: ToolContext,
	) => Promise<unknown>;
}): ToolDef {
	return def as unknown as ToolDef;
}
