/**
 * `codepanel outcomes <owner/name> [--days n] [--kind k] [--include-invalid]`
 * `codepanel outcomes add <owner/name> --kind <k> --title <text> [--pr n] [--sha s] [--note text] [--url u] [--external-id id] [--agent name]`
 * `codepanel outcomes mark|unmark <owner/name> <O3> [--note text] [--agent name]`
 */
import {
	type CodePanelClient,
	OUTCOME_KINDS,
	type OutcomeKind,
	type OutcomeMarked,
	type OutcomeRecorded,
	type Outcomes,
} from "@codepanel/client/client";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type OutcomesCommand =
	| {
			kind: "outcomes";
			repo: string;
			days?: number;
			filterKind?: OutcomeKind;
			includeInvalid: boolean;
	  }
	| {
			kind: "outcomes.add";
			repo: string;
			outcomeKind: OutcomeKind;
			title: string;
			prNumber?: number;
			commitSha?: string;
			note?: string;
			url?: string;
			externalId?: string;
			agent?: string;
	  }
	| {
			kind: "outcomes.mark";
			repo: string;
			ref: string;
			invalid: boolean;
			note?: string;
			agent?: string;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
	required(name: string): string;
}

const REF = /^[Oo]\d+$/;
const SHORT_SHA = 7;

function parseKind(raw: string): OutcomeKind {
	if ((OUTCOME_KINDS as readonly string[]).includes(raw)) return raw as OutcomeKind;
	throw new UsageError(`--kind must be one of: ${OUTCOME_KINDS.join(", ")}`);
}

function parseAdd(rest: string[], r: FlagReader): OutcomesCommand {
	const [repo, ...extra] = rest;
	noExtra(extra);
	const checked = repoArg(repo);
	const pr = r.flag("pr");
	if (pr !== undefined && !/^[1-9]\d*$/.test(pr)) {
		throw new UsageError("--pr must be a positive integer");
	}
	return {
		kind: "outcomes.add",
		repo: checked,
		outcomeKind: parseKind(r.required("kind")),
		title: r.required("title"),
		prNumber: pr === undefined ? undefined : Number(pr),
		commitSha: r.flag("sha"),
		note: r.flag("note"),
		url: r.flag("url"),
		externalId: r.flag("external-id"),
		agent: r.flag("agent"),
	};
}

function parseMark(sub: "mark" | "unmark", rest: string[], r: FlagReader): OutcomesCommand {
	const [repo, ref, ...extra] = rest;
	noExtra(extra);
	const checked = repoArg(repo);
	if (!ref || !REF.test(ref)) throw new UsageError("expected an outcome ref such as O3");
	return {
		kind: "outcomes.mark",
		repo: checked,
		ref,
		invalid: sub === "mark",
		note: r.flag("note"),
		agent: r.flag("agent"),
	};
}

/** `positionals` are what follows `outcomes`. */
export function parseOutcomes(positionals: string[], r: FlagReader): OutcomesCommand {
	const [first, ...rest] = positionals;
	if (first === "add") return parseAdd(rest, r);
	if (first === "mark" || first === "unmark") return parseMark(first, rest, r);
	noExtra(rest);
	const days = r.flag("days");
	if (days !== undefined && !/^[1-9]\d*$/.test(days)) {
		throw new UsageError("--days must be a whole number of days");
	}
	const rawKind = r.flag("kind");
	return {
		kind: "outcomes",
		repo: repoArg(first),
		days: days === undefined ? undefined : Number(days),
		filterKind: rawKind === undefined ? undefined : parseKind(rawKind),
		includeInvalid: r.bool("include-invalid"),
	};
}

export function executeOutcomes(
	command: OutcomesCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "outcomes") {
		return client.listOutcomes({
			repo: command.repo,
			days: command.days,
			kind: command.filterKind,
			includeInvalid: command.includeInvalid,
		});
	}
	if (command.kind === "outcomes.add") {
		return client.recordOutcome({
			repo: command.repo,
			kind: command.outcomeKind,
			title: command.title,
			source: "cli",
			prNumber: command.prNumber,
			commitSha: command.commitSha,
			note: command.note,
			url: command.url,
			externalId: command.externalId,
			agent: command.agent ?? process.env.CODEPANEL_AGENT,
		});
	}
	return client.markOutcome({
		repo: command.repo,
		ref: command.ref,
		invalid: command.invalid,
		note: command.note,
		agent: command.agent ?? process.env.CODEPANEL_AGENT,
	});
}

function outcomeLine(o: Outcomes["outcomes"][number]): string {
	const pr = o.prNumber === null ? "" : ` #${o.prNumber}`;
	const sha = o.commitSha ? ` ${o.commitSha.slice(0, SHORT_SHA)}` : "";
	const invalid = o.markedInvalid ? ` [invalid: ${o.markedInvalid.agent ?? "person"}]` : "";
	const date = new Date(o.occurredAt).toISOString().slice(0, 10);
	const note = o.note ? `\n    ${o.note}` : "";
	return `  ${o.ref} [${o.kind}]${pr}${sha} ${date} ${o.title}${invalid}${note}`;
}

export function formatOutcomes(command: OutcomesCommand, result: unknown): string {
	if (command.kind === "outcomes") {
		const res = result as Outcomes;
		const breakdown = OUTCOME_KINDS.map((k) => `${k} ${res.counts.byKind[k]}`).join(", ");
		const head = `${res.repo} outcomes, last ${res.days} days: ${res.counts.total} valid, ${res.counts.invalid} invalid (${breakdown}).`;
		const lines = res.outcomes.length
			? res.outcomes.map(outcomeLine)
			: ["  No outcomes in window."];
		const cut = res.truncated ? ["Showing newest outcomes only (read cap hit)."] : [];
		return [head, ...lines, ...cut].join("\n");
	}
	if (command.kind === "outcomes.add") {
		const res = result as OutcomeRecorded;
		const status = res.deduplicated ? "deduplicated existing" : "recorded";
		return `${res.outcome.ref} (${status}) [${res.outcome.kind}]: ${res.outcome.title}`;
	}
	const marked = result as OutcomeMarked;
	if (marked.outcome === "unchanged") {
		return marked.invalid
			? `${marked.ref} was already marked invalid.`
			: `${marked.ref} is already valid.`;
	}
	return marked.invalid
		? `${marked.ref} marked invalid: excluded from counts and DevEx revert rates. Undo: codepanel outcomes unmark ${command.repo} ${marked.ref}`
		: `${marked.ref} restored and counted again.`;
}
