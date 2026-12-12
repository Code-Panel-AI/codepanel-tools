/**
 * The minimum sample before a figure of a record means much, and the shape of
 * a figure. Shared by the review record (convex/lib/agentRecord.ts) and the
 * run record (packages/agent/src/run/runRecord.ts).
 */

/** The minimum findings answered before a finding share is more than an anecdote. */
export const MIN_RECORD_FINDINGS = 20;
/** The minimum sample (merged pull requests, or rounds after green) before a pull request figure means much. */
export const MIN_RECORD_PRS = 8;

/** A share of `n`, or a mean over `n`; `low` when `n` is under the figure's minimum. */
export interface Figure {
	value: number | null;
	n: number;
	low: boolean;
}
