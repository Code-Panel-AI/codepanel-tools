/**
 * `codepanel feedback owner/name#123 F3 down false-positive --note "…"`:
 * rate a finding (or `review`, the whole review) as an agent or a person.
 * The same words as a `/feedback` line: the rating may be left out when the
 * reason settles it ("F3 fixed"), and the reason may come after the rating
 * or as --reason. The server reads the reason as leniently as a comment's
 * ("false-positive", "fp") and names the choices when it cannot.
 */
import type { FeedbackRating, RatingResult } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export interface FeedbackCommand {
	kind: "feedback";
	repo: string;
	pr: number;
	/** "F3", "3" or "review". */
	ref: string;
	/** Absent when the reason implies it; the server fills it in. */
	rating?: FeedbackRating;
	reason?: string;
	note?: string;
	agent?: string;
}

const RATINGS: Record<string, FeedbackRating> = {
	up: "up",
	"+1": "up",
	down: "down",
	"-1": "down",
};

interface FlagReader {
	flag(name: string): string | undefined;
}

export function parseFeedback(
	repo: string,
	pr: number,
	positionals: string[],
	r: FlagReader,
): FeedbackCommand {
	const [ref, ...rest] = positionals.filter(Boolean);
	if (!ref || !/^(f?\d+|review)$/i.test(ref)) {
		throw new UsageError("expected a finding like F3, or review");
	}
	const rating = RATINGS[(rest[0] ?? "").toLowerCase()];
	const [reasonWord, ...extra] = rating ? rest.slice(1) : rest;
	noExtra(extra);
	const flagged = r.flag("reason");
	if (reasonWord !== undefined && flagged !== undefined) {
		throw new UsageError("give the reason once: after the rating or as --reason");
	}
	const reason = reasonWord ?? flagged;
	if (!rating && reason === undefined) {
		throw new UsageError("expected up or down after the finding, or a reason such as fixed");
	}
	return {
		kind: "feedback",
		repo,
		pr,
		ref,
		...(rating ? { rating } : {}),
		...(reason === undefined ? {} : { reason }),
		note: r.flag("note"),
		agent: r.flag("agent"),
	};
}

/**
 * `codepanel ask owner/name#123 [F3] <question…> [--agent name] [--timeout secs]`:
 * ask the review's orchestrator, and wait for the answer.
 */
export interface AskCommand {
	kind: "ask";
	repo: string;
	pr: number;
	ref?: string;
	question: string;
	agent?: string;
	timeoutSeconds?: number;
}

export function parseAsk(
	repo: string,
	pr: number,
	positionals: string[],
	r: FlagReader,
): AskCommand {
	const words = positionals.filter(Boolean);
	const ref = words[0] && /^f\d+$/i.test(words[0]) ? words.shift() : undefined;
	const question = words.join(" ").trim();
	if (!question) throw new UsageError("expected a question");
	const timeout = r.flag("timeout");
	if (timeout !== undefined && !/^[1-9]\d*$/.test(timeout)) {
		throw new UsageError("--timeout must be a positive number of seconds");
	}
	return {
		kind: "ask",
		repo,
		pr,
		...(ref ? { ref: ref.toUpperCase() } : {}),
		question,
		agent: r.flag("agent"),
		...(timeout ? { timeoutSeconds: Number.parseInt(timeout, 10) } : {}),
	};
}

/**
 * A rating's reply: what was recorded, the dispute it opened, and the
 * server's notice, which says when the rating answered nothing (#547).
 */
export function formatRating(r: RatingResult & { notice?: string; steer?: string }): string {
	const lines = [
		`Rated ${r.target} ${r.rating} (${r.outcome === "created" ? "new" : "replaced your earlier rating"}).`,
	];
	if (r.dispute) {
		const why = r.dispute.reason ? `: ${r.dispute.reason}` : "";
		lines.push(`Dispute: ${r.dispute.status}${why}.`);
	}
	if (r.notice) lines.push(`Note: ${r.notice}.`);
	if (r.steer) lines.push(`Next: ${r.steer}`);
	return lines.join("\n");
}
