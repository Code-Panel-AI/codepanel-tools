/**
 * Limits and literal lists shared by the editor, the API and the runner: a
 * panel member's name and instructions, the reviewers a panel runs, an
 * agent's budget, a run's messages, interrupts, patch and metrics, and agent
 * presence.
 */

// A multiple of four keeps each base64 fragment independently decodable.
export const EVIDENCE_FRAGMENT_CHARS = 4096;
export const AGENT_NAME_MAX_CHARS = 40;
export const AGENT_INSTRUCTIONS_MAX_CHARS = 4000;

/**
 * Most reviewers one panel runs. Each is a model call on every round, so this
 * caps a round's cost; it sits above the one-per-provider panel seeded from a
 * user's keys.
 */
export const MAX_REVIEWERS_PER_PANEL = 10;

/** Agent presence: how long a session counts as live and how much one session may report (docs/agent-presence-plan.md). */
export const PRESENCE_LIMITS = {
	liveNames: 200,
	searchWindow: 1024,
	/** A session with no heartbeat for this long is no longer shown as working. */
	liveMs: 10 * 60_000,
	/** Rows older than this are deleted by the next heartbeat in the repository. */
	pruneAfterMs: 24 * 60 * 60_000,
	/** Stale rows one heartbeat deletes, so a heartbeat stays a small write. */
	prunePerHeartbeat: 20,
	/** Rows one disconnect deletes per mutation; it schedules another for the rest. */
	forgetOnDisconnect: 500,
	/** Live sessions read per repository. */
	sessionsPerRepo: 50,
	/** Changed files kept per session. */
	files: 200,
	pathChars: 300,
	intentChars: 300,
	labelChars: 120,
	sessionKeyChars: 80,
} as const;

/**
 * What a run measured beyond its tokens and spend, which the model proxy
 * records (the performance addendum on #516): wall time split into model,
 * tool and owner-wait time, turns and tool calls, and the questions for
 * the owner no one answered (packages/agent/src/loop/ask.ts), which keep a run from
 * counting as a first-try pass (lib/runRecord.ts). Running totals like the
 * other counters, and optional, since runs recorded before them have none.
 */
export const RUN_METRIC_COUNTERS = [
	"modelMs",
	"toolMs",
	"ownerWaitMs",
	"turns",
	"toolCalls",
	"unansweredQuestions",
] as const;
export type RunMetricCounter = (typeof RUN_METRIC_COUNTERS)[number];

/** Allow and deny answer anything waiting; a batch of grouped permissions takes only these. */
export const VERDICTS = ["allow", "deny"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** `reply` answers a question in words, with `text`. */
export const ANSWERS = [...VERDICTS, "reply"] as const;
export type InterruptAnswer = (typeof ANSWERS)[number];

/** Characters of a mid-run steering message kept. */
export const RUN_MESSAGE_MAX_CHARS = 4_000;
/** Maximum pending steering messages queued on one run at once. */
export const MAX_PENDING_RUN_MESSAGES = 50;

/** The most one subtask may be given by default; a team's run cap still applies above it. */
export const MAX_AGENT_BUDGET_USD = 1000;

/** Characters of an interrupt's summary kept: enough to decide on, never a whole tool output. */
export const INTERRUPT_SUMMARY_MAX_CHARS = 2_000;
/** Characters of a run's patch kept; a longer one is cut and says so. */
export const RUN_PATCH_MAX_CHARS = 200_000;
export const RUN_STAT_MAX_CHARS = 20_000;

/** Minimum time between requests to dispatch a still-queued cloud task. */
export const CLOUD_RETRY_MS = 60_000;

const TASK_SEARCH_CHARS = 120;
const TASK_SEARCH_WORDS = 16;
export const TASK_SEARCH_HINT = `Use up to ${TASK_SEARCH_WORDS} words and ${TASK_SEARCH_CHARS} characters.`;
export const TASK_SEARCH_DESCRIPTION = `Match every word in the title in any order, ignoring case. ${TASK_SEARCH_HINT}`;
export function taskSearchTooLong(value: string) {
	const text = value.trim();
	return text.length > TASK_SEARCH_CHARS || text.split(/\s+/).length > TASK_SEARCH_WORDS;
}
