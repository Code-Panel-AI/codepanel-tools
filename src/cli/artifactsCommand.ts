/**
 * CLI commands for collaborative design artifacts and repo structural health:
 * - `codepanel artifacts [owner/name] [--status ...] [--kind ...]`
 * - `codepanel artifact <id>`
 * - `codepanel artifact create|update|comment|decompose <file|->`
 * - `codepanel artifact resolve <artifactId> <commentId> [--note ...] [--agent ...]`
 * - `codepanel health <owner/name>`
 */
import type { CodePanelClient } from "@codepanel/client/client";
import {
	ARTIFACT_KINDS,
	ARTIFACT_STATUSES,
	type ArtifactKind,
	type ArtifactStatus,
	type CommentArtifactArgs,
	type CreateArtifactArgs,
	commentArtifact,
	createArtifact,
	type DecomposeArtifactArgs,
	type DecomposeArtifactResult,
	type DesignArtifactDetail,
	type DesignArtifactList,
	decomposeArtifact,
	getArtifact,
	getRepoHealth,
	listArtifacts,
	type RepoHealthReport,
	resolveArtifactComment,
	type UpdateArtifactArgs,
	updateArtifact,
} from "@codepanel/client/designArtifactsClient";
import { readSource } from "./input";
import { noExtra, type Reader, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type ArtifactsCommand =
	| { kind: "artifacts"; repo?: string; status?: ArtifactStatus; artifactKind?: ArtifactKind }
	| { kind: "artifact"; artifactId: string }
	| { kind: "artifact.create"; source: string }
	| { kind: "artifact.update"; source: string }
	| { kind: "artifact.comment"; source: string }
	| {
			kind: "artifact.resolve";
			artifactId: string;
			commentId: string;
			note?: string;
			agent?: string;
	  }
	| { kind: "artifact.decompose"; source: string }
	| { kind: "health"; repo: string };

function oneOf<T extends string>(value: string, allowed: readonly T[], what: string): T {
	if (!(allowed as readonly string[]).includes(value)) {
		throw new UsageError(`${what} must be one of: ${allowed.join(", ")}`);
	}
	return value as T;
}

export function parseArtifacts(positionals: string[], r: Reader): ArtifactsCommand {
	const [repo, ...extra] = positionals;
	noExtra(extra);
	const status = r.flag("status");
	const kind = r.flag("kind");
	return {
		kind: "artifacts",
		repo: repo === undefined ? undefined : repoArg(repo),
		status: status === undefined ? undefined : oneOf(status, ARTIFACT_STATUSES, "--status"),
		artifactKind: kind === undefined ? undefined : oneOf(kind, ARTIFACT_KINDS, "--kind"),
	};
}

export function parseArtifact(positionals: string[], r: Reader): ArtifactsCommand {
	const [sub, ...rest] = positionals;
	if (sub === "create" || sub === "update" || sub === "comment" || sub === "decompose") {
		const [source, ...extra] = rest;
		noExtra(extra);
		if (!source) throw new UsageError("expected a JSON file path, or - for stdin");
		return { kind: `artifact.${sub}`, source };
	}
	if (sub === "resolve") {
		const [artifactId, commentId, ...extra] = rest;
		noExtra(extra);
		if (!artifactId || !commentId) {
			throw new UsageError("expected <artifactId> <commentId>");
		}
		return {
			kind: "artifact.resolve",
			artifactId,
			commentId,
			note: r.flag("note"),
			agent: r.flag("agent"),
		};
	}
	noExtra(rest);
	if (!sub) throw new UsageError("expected an artifact id or subcommand (see codepanel help)");
	return { kind: "artifact", artifactId: sub };
}

export function parseHealth(positionals: string[]): ArtifactsCommand {
	const [repo, ...extra] = positionals;
	noExtra(extra);
	if (!repo) throw new UsageError("expected <owner/name>");
	return { kind: "health", repo: repoArg(repo) };
}

async function readJsonFile<T>(source: string, signal?: AbortSignal): Promise<T> {
	const raw = await readSource(source, signal);
	try {
		return JSON.parse(raw) as T;
	} catch {
		throw new UsageError(`could not parse JSON from ${source}`);
	}
}

export async function executeArtifacts(
	cmd: ArtifactsCommand,
	client: CodePanelClient,
	signal?: AbortSignal,
): Promise<unknown> {
	switch (cmd.kind) {
		case "artifacts":
			return listArtifacts(client, {
				repo: cmd.repo,
				status: cmd.status,
				kind: cmd.artifactKind,
			});
		case "artifact":
			return getArtifact(client, cmd.artifactId);
		case "artifact.create":
			return createArtifact(client, await readJsonFile<CreateArtifactArgs>(cmd.source, signal));
		case "artifact.update":
			return updateArtifact(client, await readJsonFile<UpdateArtifactArgs>(cmd.source, signal));
		case "artifact.comment":
			return commentArtifact(client, await readJsonFile<CommentArtifactArgs>(cmd.source, signal));
		case "artifact.resolve":
			return resolveArtifactComment(client, {
				artifactId: cmd.artifactId,
				commentId: cmd.commentId,
				resolutionNote: cmd.note,
				agent: cmd.agent ?? process.env.CODEPANEL_AGENT,
			});
		case "artifact.decompose":
			return decomposeArtifact(
				client,
				await readJsonFile<DecomposeArtifactArgs>(cmd.source, signal),
			);
		case "health":
			return getRepoHealth(client, cmd.repo);
	}
}

export function formatArtifacts(cmd: ArtifactsCommand, result: unknown): string {
	if (cmd.kind === "artifacts") {
		const { artifacts } = result as DesignArtifactList;
		if (artifacts.length === 0) return "No design artifacts yet.";
		return artifacts
			.map((a) => {
				const flags = [
					a.openObjections > 0 ? `${a.openObjections} objection(s)` : null,
					a.driftedTickets > 0 ? `${a.driftedTickets} drifted` : null,
					`${a.ticketCount} ticket(s)`,
				]
					.filter(Boolean)
					.join(", ");
				return `${a.artifactId}  ${a.kind} v${a.version} [${a.status}]  ${a.title} (${flags})`;
			})
			.join("\n");
	}
	if (cmd.kind === "artifact.decompose") {
		const r = result as DecomposeArtifactResult;
		const lines = [r.nextAction];
		for (const t of r.admitted) lines.push(`  + admitted: ${t.taskId}  ${t.title}`);
		for (const h of r.held) lines.push(`  ! held (${h.status}): ${h.title} — ${h.reason}`);
		return lines.join("\n");
	}
	if (cmd.kind === "health") {
		const h = result as RepoHealthReport;
		const lines = [
			`${h.repo} (${h.windowDays}d): ${h.prCount} PR(s), ${h.activeSessions} active session(s), ${h.escapeCount} escape(s) (${Math.round(h.escapeRate * 100)}%)`,
		];
		for (const spot of h.hotspots) {
			lines.push(
				`  hotspot: ${spot.path} (${spot.touches} PRs, ${Math.round(spot.share * 100)}% share, ${spot.overlappingSessions} overlaps)`,
			);
		}
		for (const esc of h.escalations) {
			lines.push(`  [${esc.severity}] ${esc.title}: ${esc.evidence}`);
		}
		return lines.join("\n");
	}
	const a = result as DesignArtifactDetail;
	const lines = [
		`${a.title} (${a.artifactId})`,
		`Kind: ${a.kind} · Status: ${a.status} · Version: v${a.version}${a.repo ? ` · Repo: ${a.repo}` : ""}`,
		`Open objections: ${a.openObjections} · Approvals: ${a.approvalCount} · Tickets: ${a.ticketCount} (${a.driftedTickets} drifted)`,
		`Next: ${a.nextAction.action} — ${a.nextAction.reason}`,
	];
	return lines.join("\n");
}
