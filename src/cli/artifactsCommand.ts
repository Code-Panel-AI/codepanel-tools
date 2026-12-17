import type { CodePanelClient } from "@codepanel/client/client";
import {
	type AdmissionRecord,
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
	type GovernancePreview,
	type GovernancePreviewArgs,
	type GovernanceReport,
	getArtifact,
	getRepoGovernance,
	getRepoHealth,
	getRepoSupervision,
	listArtifacts,
	previewGovernance,
	type RepoHealthReport,
	refreshAdmission,
	resolveArtifactComment,
	type SupervisionReport,
	type UpdateArtifactArgs,
	updateArtifact,
} from "@codepanel/client/designArtifactsClient";
import { readSource } from "./input";
import { formatAdmission, formatSupervision } from "./supervisionFormat";
import { noExtra, prArg, type Reader, repoArg } from "./tokens";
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
	| { kind: "governance"; repo: string }
	| { kind: "governance.preview"; source: string }
	| { kind: "governance.supervision"; repo: string }
	| { kind: "governance.refresh"; repo: string; pr: number }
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

export function parseGovernance(positionals: string[]): ArtifactsCommand {
	const [target, ...rest] = positionals;
	if (target === "supervision") {
		const [repo, ...extra] = rest;
		noExtra(extra);
		return { kind: "governance.supervision", repo: repoArg(repo) };
	}
	if (target === "refresh") {
		const { repo, pr, rest: extra } = prArg(rest);
		noExtra(extra);
		return { kind: "governance.refresh", repo, pr };
	}
	if (target === "preview") {
		const [source, ...extra] = rest;
		noExtra(extra);
		if (!source) throw new UsageError("expected a JSON file path, or - for stdin");
		return { kind: "governance.preview", source };
	}
	noExtra(rest);
	if (!target)
		throw new UsageError(
			"expected <owner/name>, preview <file|->, supervision <owner/name> or refresh <owner/name#pr>",
		);
	return { kind: "governance", repo: repoArg(target) };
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
		case "governance":
			return getRepoGovernance(client, cmd.repo);
		case "governance.supervision":
			return getRepoSupervision(client, cmd.repo);
		case "governance.refresh":
			return refreshAdmission(client, cmd.repo, cmd.pr);
		case "governance.preview":
			return previewGovernance(
				client,
				await readJsonFile<GovernancePreviewArgs>(cmd.source, signal),
			);
		case "health":
			return getRepoHealth(client, cmd.repo);
	}
}

function formatGovernanceDecision(item: GovernancePreview): string {
	const lines = [`${item.decision.toUpperCase()} [${item.code}] ${item.reason}`];
	if (item.taskId) lines.push(`  Task: ${item.taskId}`);
	if (item.paths.length) lines.push(`  Paths: ${item.paths.join(", ")}`);
	lines.push(`  Next: ${item.nextAction}`);
	return lines.join("\n");
}

function formatGovernanceReport(report: GovernanceReport): string {
	const lines = [`${report.repo} · ${report.mode} · PR observations only`];
	if (!report.observations.length) lines.push("No open pull requests recorded.");
	for (const item of report.observations) {
		lines.push(
			`#${item.prNumber} ${item.title} (${item.headSha.slice(0, 12)})`,
			formatGovernanceDecision(item),
		);
	}
	if (report.truncated) lines.push("Partial report. More pull requests may exist.");
	return lines.join("\n");
}

export function formatArtifacts(cmd: ArtifactsCommand, result: unknown): string {
	if (cmd.kind === "governance.supervision") return formatSupervision(result as SupervisionReport);
	if (cmd.kind === "governance.refresh") return formatAdmission(result as AdmissionRecord);
	if (cmd.kind === "governance") return formatGovernanceReport(result as GovernanceReport);
	if (cmd.kind === "governance.preview")
		return formatGovernanceDecision(result as GovernancePreview);
	if (cmd.kind === "artifacts") return formatList(result as DesignArtifactList);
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

function formatList({ artifacts }: DesignArtifactList): string {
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
