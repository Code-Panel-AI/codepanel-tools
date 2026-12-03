/**
 * `codepanel escapes owner/name [--days n]`: what the repository's reviews
 * missed (GET /api/v1/escapes): lines a reviewed pull request added that a
 * later fix or revert commit on the default branch changed, with no finding
 * near them, and the rate per 100 reviewed pull requests merged.
 * `codepanel escapes mark|unmark owner/name E3 [--note text] [--agent name]`
 * marks one as not an escape, or takes the mark back.
 */
import type { CodePanelClient, EscapeMarked, Escapes } from "@codepanel/client/client";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type EscapesCommand =
	| { kind: "escapes"; repo: string; days?: number }
	| {
			kind: "escapes.mark";
			repo: string;
			ref: string;
			notEscape: boolean;
			note?: string;
			agent?: string;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
}

const REF = /^[Ee]\d+$/;
const SHORT_SHA = 7;
const DAY_MS = 86_400_000;

/** `positionals` are what follows `escapes`. */
export function parseEscapes(positionals: string[], r: FlagReader): EscapesCommand {
	const [first, ...rest] = positionals;
	if (first === "mark" || first === "unmark") {
		const [repo, ref, ...extra] = rest;
		noExtra(extra);
		const checked = repoArg(repo);
		if (!ref || !REF.test(ref)) throw new UsageError("expected an escape such as E3");
		return {
			kind: "escapes.mark",
			repo: checked,
			ref,
			notEscape: first === "mark",
			note: r.flag("note"),
			agent: r.flag("agent"),
		};
	}
	noExtra(rest);
	const days = r.flag("days");
	if (days !== undefined && !/^[1-9]\d*$/.test(days)) {
		throw new UsageError("--days must be a whole number of days");
	}
	return {
		kind: "escapes",
		repo: repoArg(first),
		days: days === undefined ? undefined : Number(days),
	};
}

export function executeEscapes(command: EscapesCommand, client: CodePanelClient): Promise<unknown> {
	if (command.kind === "escapes") return client.listEscapes(command.repo, command.days);
	const { kind: _, ...args } = command;
	return client.markEscape({ ...args, agent: args.agent ?? process.env.CODEPANEL_AGENT });
}

type Escape = Escapes["escapes"][number];

function escapeLine(e: Escape): string {
	const lines = e.startLine === e.endLine ? `${e.startLine}` : `${e.startLine}-${e.endLine}`;
	const fixes = e.fixes
		.map((f) => `    ${f.rule} ${f.sha.slice(0, SHORT_SHA)} ${f.subject}`)
		.join("\n");
	const days = Math.round((e.firstFixedAt - e.mergedAt) / DAY_MS);
	const marked = e.notEscape
		? ` [not an escape, marked by ${e.notEscape.agent ?? "a person"}]`
		: "";
	const beside = e.insertionOnly ? " (inserted beside)" : "";
	return `  ${e.ref} #${e.prNumber} round ${e.round} ${e.path}:${lines}${beside}, ${days}d after merge${marked}\n${fixes}`;
}

function scanLine(scan: NonNullable<Escapes["scan"]>): string {
	const short = scan.stoppedShort
		? `; stopped short${scan.failure ? ` (${scan.failure})` : ""}`
		: "";
	return `Last scan ${new Date(scan.ranAt).toISOString()}: ${scan.listed} commits listed, ${scan.fetched} read, ${scan.filesSkipped} files skipped${short}.`;
}

/** The rate, or why there is none and the daily scan's last one. */
function rateText(r: Escapes["rate"]): string {
	const gap = r.unavailable;
	if (gap) {
		const cached = gap.cached?.per100;
		const last =
			cached === null || cached === undefined || gap.cachedAt === null
				? "no earlier rate kept"
				: `${cached} per 100 over ${gap.cached?.days} days as of ${new Date(gap.cachedAt).toISOString()}`;
		return `no rate (${gap.cause}: ${gap.detail}); last scan's: ${last}`;
	}
	return r.per100 === null
		? "no reviewed pull request merged in the window"
		: `${r.per100} per 100 (${r.escapes} escapes on ${r.escapedPullRequests} of ${r.reviewedMerged} reviewed pull requests merged)`;
}

function formatList(e: Escapes): string {
	const r = e.rate;
	const rate = rateText(r);
	const lines = [
		`${e.repo} escapes, last ${e.days} days: ${rate}. ${r.stillInWindow} merged under ${e.windowDays} days ago can still gain one; ${r.notEscapes} marked not an escape.`,
		e.scan ? scanLine(e.scan) : "Not scanned yet: the daily job reads each default branch.",
		...e.escapes.map(escapeLine),
	];
	if (e.truncated) lines.push("Only the newest were read.");
	return lines.join("\n");
}

export function formatEscapes(command: EscapesCommand, result: unknown): string {
	if (command.kind === "escapes") return formatList(result as Escapes);
	const marked = result as EscapeMarked;
	if (marked.outcome === "unchanged") {
		return `${marked.ref} was already ${marked.notEscape ? "marked not an escape" : "counted as an escape"}.`;
	}
	return marked.notEscape
		? `${marked.ref} marked not an escape: kept, and no longer counted. Undo: codepanel escapes unmark ${command.repo} ${marked.ref}`
		: `${marked.ref} counts as an escape again.`;
}
