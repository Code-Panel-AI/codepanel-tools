/**
 * MCP tools for Shared Collaborative Design Artifacts and Repository Structural
 * Health: multi-agent and human co-authoring with optimistic concurrency,
 * objections, approval, scoped ticket decomposition with anti-slop admission,
 * and live congestion hotspot telemetry.
 */
import { z } from "zod";
import { TASK_HOSTS } from "../../client/src/agentLiterals";
import {
	ARTIFACT_COMMENT_KINDS,
	ARTIFACT_KINDS,
	ARTIFACT_STATUSES,
	commentArtifact,
	createArtifact,
	decomposeArtifact,
	getArtifact,
	getRepoGovernance,
	getRepoHealth,
	getRepoSupervision,
	listArtifacts,
	previewGovernance,
	refreshAdmission,
	resolveArtifactComment,
	updateArtifact,
} from "../../client/src/designArtifactsClient";
import { pr, repo, tool } from "./define";

const artifactId = z
	.string()
	.uuid()
	.describe("Design artifact id, from list_artifacts or create_artifact");
const agent = z.string().optional().describe("Your agent name, recorded in revisions and comments");

const ticketSpec = z.object({
	title: z.string().min(1).max(200),
	prompt: z.string().min(1).max(20_000),
	lane: z.string().min(1).max(64).optional().describe("Domain lane name, e.g. billing or web"),
	writeScope: z
		.array(z.string().min(1).max(200))
		.max(24)
		.optional()
		.describe("Repo-relative paths/prefixes this ticket owns; checked against active leases"),
	acceptanceCommand: z
		.string()
		.min(1)
		.max(400)
		.optional()
		.describe("Deterministic check command proving the ticket is done"),
	maxDiffLines: z.number().int().min(50).max(5_000).optional(),
	allowSurfaceGrowth: z.boolean().optional(),
	host: z.enum(TASK_HOSTS).optional(),
	codingAgentId: z.string().uuid().optional(),
	teamId: z.string().uuid().optional(),
});

export const ARTIFACT_WRITE_TOOLS = [
	"create_artifact",
	"update_artifact",
	"comment_artifact",
	"resolve_artifact_comment",
	"decompose_artifact",
];

export const DESIGN_ARTIFACT_TOOLS = [
	tool({
		name: "list_artifacts",
		title: "List design artifacts",
		description:
			"List shared design artifacts (ADRs, specs, RFCs, plans) that agents and people collaborate on, with version, status, open objections, ticket counts and drift counts.",
		input: {
			repo: repo.optional(),
			status: z.enum(ARTIFACT_STATUSES).optional(),
			kind: z.enum(ARTIFACT_KINDS).optional(),
		},
		writes: false,
		run: (c, a) => listArtifacts(c, a),
	}),
	tool({
		name: "get_artifact",
		title: "Get design artifact",
		description:
			"Read a collaborative design artifact in full: Markdown body, version (for optimistic concurrency updates), comments/proposals/objections/approvals, revision history, linked tickets with live artifactDrift flags, and nextAction.",
		input: { artifactId },
		writes: false,
		run: (c, a) => getArtifact(c, a.artifactId),
	}),
	tool({
		name: "create_artifact",
		title: "Create design artifact",
		description:
			"Create a versioned design artifact (adr, spec, rfc, or plan) so multiple agents and people can review, propose changes, raise objections, approve, and decompose it into scoped tickets.",
		input: {
			title: z.string().min(1).max(200),
			body: z.string().min(1).max(60_000).describe("Structured Markdown design document"),
			kind: z.enum(ARTIFACT_KINDS).optional(),
			slug: z.string().min(1).max(80).optional(),
			repo: repo.optional(),
			agent,
		},
		writes: true,
		run: (c, a) => createArtifact(c, a),
	}),
	tool({
		name: "update_artifact",
		title: "Update design artifact",
		description:
			"Update a design artifact's title, body, or status (draft, in_review, approved, superseded). Requires expectedVersion for optimistic concurrency (returns 409 if another agent edited concurrently). Approving while objections are open refuses unless overrideOpenObjections and overrideReason are given.",
		input: {
			artifactId,
			expectedVersion: z.number().int().min(1).describe("Current version from get_artifact"),
			title: z.string().min(1).max(200).optional(),
			body: z.string().min(1).max(60_000).optional(),
			status: z.enum(ARTIFACT_STATUSES).optional(),
			summary: z.string().min(1).max(300).optional().describe("Short revision summary"),
			overrideOpenObjections: z.boolean().optional(),
			overrideReason: z.string().min(1).max(500).optional(),
			agent,
		},
		writes: true,
		run: (c, a) => updateArtifact(c, a),
	}),
	tool({
		name: "comment_artifact",
		title: "Comment on design artifact",
		description:
			"Add a comment, proposal, objection, or approval to a design artifact, optionally anchored to a Markdown section heading or parent comment. An objection on an approved design moves it back to in_review.",
		input: {
			artifactId,
			kind: z.enum(ARTIFACT_COMMENT_KINDS),
			body: z.string().min(1).max(8_000),
			section: z.string().min(1).max(200).optional().describe("Heading anchor, e.g. ## Data Model"),
			parentId: z.string().uuid().optional().describe("Reply to an existing comment id"),
			agent,
		},
		writes: true,
		run: (c, a) => commentArtifact(c, a),
	}),
	tool({
		name: "resolve_artifact_comment",
		title: "Resolve design artifact comment",
		description: "Mark an open comment, proposal, or objection on a design artifact as resolved.",
		input: {
			artifactId,
			commentId: z.string().uuid(),
			resolutionNote: z.string().max(2_000).optional(),
			agent,
		},
		writes: true,
		run: (c, a) => resolveArtifactComment(c, a),
	}),
	tool({
		name: "decompose_artifact",
		title: "Decompose design artifact into tickets",
		description:
			"Turn an approved design artifact into scoped agent tickets checked by anti-slop admission control. Non-overlapping tickets are queued immediately with artifactId/artifactVersion; overlapping scopes or congestion hotspots are held with concrete reasons and blockingTaskIds.",
		input: {
			artifactId,
			repo,
			tickets: z.array(ticketSpec).min(1).max(20),
			agent,
		},
		writes: true,
		run: (c, a) => decomposeArtifact(c, a),
	}),
	tool({
		name: "get_repo_governance",
		title: "Check repository governance",
		description:
			"Read the repository mode and advisory decisions for recorded open PRs. Check truncated before treating the list as complete. Requires account-wide read.",
		input: { repo },
		writes: false,
		run: (c, a) => getRepoGovernance(c, a.repo),
	}),
	tool({
		name: "preview_governance",
		title: "Preview a proposed task",
		description:
			"Check a proposed task before starting work. Returns go, join, wait, revise or stop with evidence and a next action. Reserves no work and runs no commands. Requires account-wide read.",
		input: {
			repo,
			title: z.string().trim().min(1).max(500),
			writeScope: z
				.array(z.string().max(300))
				.max(50)
				.describe("Repository paths or prefixes the task would change"),
			artifactId: artifactId.optional(),
			acceptanceCommand: z.string().max(500).optional().describe("Proposed verification command"),
		},
		writes: false,
		run: (c, a) => previewGovernance(c, a),
	}),
	tool({
		name: "get_repo_supervision",
		title: "Read repository supervision",
		description:
			"Read the repository’s standing assignment, recent admission decisions and recurring reasons. Records are historical. Call refresh_admission for current GitHub evidence. Requires account-wide read.",
		input: { repo },
		writes: false,
		run: (c, a) => getRepoSupervision(c, a.repo),
	}),
	tool({
		name: "refresh_admission",
		title: "Recheck pull request admission",
		description:
			"Recheck an open pull request against repository supervision and record the decision. Can publish CodePanel / admission on GitHub, including a failure after revocation. Check decision, nextAction and published. Requires account-wide repos:write.",
		input: { repo, pr },
		writes: true,
		run: (c, a) => refreshAdmission(c, a.repo, a.pr),
	}),
	tool({
		name: "get_repo_health",
		title: "Get repository structural health",
		description:
			"Read live structural health for a repository: congestion hotspots (shared files breaking merge-queue lane isolation), active agent presence overlaps, review escape rate, and Inbox escalations.",
		input: { repo },
		writes: false,
		run: (c, a) => getRepoHealth(c, a.repo),
	}),
];
