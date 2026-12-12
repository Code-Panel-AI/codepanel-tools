/**
 * The facts behind a review's next step (docs/harness-plan.md, HX-2): what is
 * left to spend, which commit was reviewed, and when anything pending starts
 * or settles. Times are ISO 8601, so an agent reads them without a clock rule.
 */
export interface QueuedReview {
	/** The commit CodePanel received and has not started reviewing. */
	headSha: string | null;
	since: string;
	/** When its round should start; null while it waits behind another run. */
	expectedStartAt: string | null;
	/** The run it waits behind, if any. */
	behind: string | null;
}

/** Health of the repository's default branch, exposed so agents pause on red `main` instead of chasing it (`HX-12`). */
export interface DefaultBranchResource {
	branch: string;
	status: "unknown" | "green" | "red";
	headSha: string | null;
	since: string | null;
	failingChecks: string[];
	paused: boolean;
	timedOut: boolean;
}

export interface ReviewResources {
	/** The pull request's head as CodePanel last received it from GitHub. */
	headSha: string | null;
	reviewedSha: string | null;
	headReviewed: boolean;
	/** When that head reached CodePanel; null when no push of it was recorded. */
	headPushedAt: string | null;
	rounds: { done: number; limit: number | null; left: number | null; running: boolean };
	/** What the last finished round cost; null when none finished or nothing was priced. */
	lastRoundCostUsd: number | null;
	/** Mean of fully priced completed reviews in the last five sessions, excluding chat. */
	nextRoundEstimate?: { usd: number; sample: number } | null;
	/** What the monthly limits leave for a round here; null when the account has no limits record. */
	budget: {
		status: "unlimited" | "open" | "reached";
		remainingUsd: number | null;
		limitedBy: "repo" | "account" | null;
	} | null;
	queued: QueuedReview | null;
	/** By when each pending hold ends on its own; null when nothing of that kind is pending. */
	settlesBy: { disputes: string | null; fixes: string | null };
	/** Health of the repository's default branch for red-`main` coordination (`HX-12`). */
	defaultBranch?: DefaultBranchResource;
}
