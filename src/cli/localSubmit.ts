/**
 * `codepanel review --local --submit result.json [owner/name#123]`: send what
 * a local review found (POST /reviews/local), as the MCP tool
 * submit_local_review does. When CodePanel refuses to review a head (a
 * budget, credits, plan or key), nextAction stays review_locally until this
 * arrives, so a CLI-only agent needs it to carry on.
 */
import type { CodePanelClient, LocalReviewArgs, LocalReviewStored } from "@codepanel/client/client";
import { readSource } from "./input";
import type { GitRunner } from "./localReview";
import { repoFromRemote, runGit } from "./localReview";
import { UsageError } from "./usageError";

export interface LocalSubmitCommand {
	kind: "review.local.submit";
	/** Omitted: the origin remote's GitHub repository. */
	repo?: string;
	pr?: number;
	/** A JSON file, or "-" for stdin. */
	source: string;
	/** Omitted: the checkout's HEAD. */
	sha?: string;
	agent?: string;
}

type Submitted = Pick<LocalReviewArgs, "verdict" | "findings">;

const SHAPE_HINT =
	'expected JSON: {"verdict": "ready"|"not-ready", "findings": [{"file", "line", "severity", "message", "fixed"}]}, or the findings array alone';

/** The result file: `{ verdict?, findings }`, or the findings array alone. The server checks each finding. */
export function parseSubmitted(text: string): Submitted {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw new UsageError(`the local review is not JSON; ${SHAPE_HINT}`);
	}
	if (Array.isArray(value)) return { findings: value };
	if (typeof value === "object" && value !== null && Array.isArray((value as Submitted).findings)) {
		const { verdict, findings } = value as Submitted;
		return verdict === undefined ? { findings } : { verdict, findings };
	}
	throw new UsageError(SHAPE_HINT);
}

export async function executeLocalSubmit(
	command: LocalSubmitCommand,
	client: CodePanelClient,
	options: { git?: GitRunner; signal?: AbortSignal; env?: Record<string, string | undefined> } = {},
): Promise<LocalReviewStored> {
	const git = options.git ?? runGit;
	const submitted = parseSubmitted(await readSource(command.source, options.signal));
	const repo = command.repo ?? repoFromRemote(await git(["remote", "get-url", "origin"]));
	if (!repo) {
		throw new UsageError("expected a repository as owner/name (no GitHub origin remote here)");
	}
	const headSha = command.sha ?? (await git(["rev-parse", "HEAD"]))?.trim();
	if (!headSha) throw new UsageError("could not read HEAD here; pass --sha <full commit sha>");
	// An empty $CODEPANEL_AGENT is no name.
	const agent = command.agent || (options.env ?? process.env).CODEPANEL_AGENT || undefined;
	return client.submitLocalReview({
		repo,
		headSha,
		...(command.pr === undefined ? {} : { pr: command.pr }),
		...(agent === undefined ? {} : { agent }),
		...submitted,
	});
}

export function formatLocalSubmit(result: LocalReviewStored): string {
	const sha = result.headSha.slice(0, 7);
	const dropped = result.dropped > 0 ? `, ${result.dropped} past the limit left out` : "";
	return `Local review of ${sha} stored: ${result.total} finding${result.total === 1 ? "" : "s"}, ${result.fixed} fixed${dropped}. Shown on ${result.shownOn} as your claim.`;
}
