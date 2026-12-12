/**
 * Shared collaborative design artifacts and repository structural health client
 * on /api/v1 (/artifacts*, /repos/health), shared by MCP tools and the CLI.
 * Response types are inferred directly from the generated OpenAPI contract.
 */
import type { paths } from "./api/openapi.gen";
import type { CodePanelClient } from "./client";

type Json200<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
	responses: { 200: { content: { "application/json": infer T } } };
}
	? T
	: never;

export type DesignArtifactList = Json200<"/api/v1/artifacts", "get">;
export type DesignArtifactSummary = DesignArtifactList["artifacts"][number];
export type DesignArtifactDetail = Json200<"/api/v1/artifacts/get", "get">;
export type DecomposeArtifactResult = Json200<"/api/v1/artifacts/decompose", "post">;
export type RepoHealthReport = Json200<"/api/v1/repos/health", "get">;

export const ARTIFACT_KINDS = ["adr", "spec", "rfc", "plan"] as const;
export const ARTIFACT_STATUSES = ["draft", "in_review", "approved", "superseded"] as const;
export const ARTIFACT_COMMENT_KINDS = ["comment", "proposal", "objection", "approval"] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number];
export type ArtifactCommentKind = (typeof ARTIFACT_COMMENT_KINDS)[number];

export interface ListArtifactsArgs {
	repo?: string;
	status?: ArtifactStatus;
	kind?: ArtifactKind;
}

export interface CreateArtifactArgs {
	title: string;
	body: string;
	kind?: ArtifactKind;
	slug?: string;
	repo?: string;
	agent?: string;
}

export interface UpdateArtifactArgs {
	artifactId: string;
	expectedVersion: number;
	title?: string;
	body?: string;
	status?: ArtifactStatus;
	summary?: string;
	agent?: string;
	overrideOpenObjections?: boolean;
	overrideReason?: string;
}

export interface CommentArtifactArgs {
	artifactId: string;
	kind: ArtifactCommentKind;
	body: string;
	section?: string;
	parentId?: string;
	agent?: string;
}

export interface ResolveArtifactCommentArgs {
	artifactId: string;
	commentId: string;
	resolutionNote?: string;
	agent?: string;
}

export interface DecomposeTicketSpec {
	title: string;
	prompt: string;
	lane?: string;
	writeScope?: string[];
	acceptanceCommand?: string;
	maxDiffLines?: number;
	allowSurfaceGrowth?: boolean;
	host?: "local" | "cloud";
	codingAgentId?: string;
	teamId?: string;
}

export interface DecomposeArtifactArgs {
	artifactId: string;
	repo: string;
	tickets: DecomposeTicketSpec[];
	agent?: string;
}

export const listArtifacts = (c: CodePanelClient, args: ListArtifactsArgs = {}) =>
	c.request<DesignArtifactList>("GET", "/artifacts", { ...args });

export const getArtifact = (c: CodePanelClient, artifactId: string) =>
	c.request<DesignArtifactDetail>("GET", "/artifacts/get", { artifactId });

export const createArtifact = (c: CodePanelClient, args: CreateArtifactArgs) =>
	c.request<DesignArtifactDetail>("POST", "/artifacts", { ...args });

export const updateArtifact = (c: CodePanelClient, args: UpdateArtifactArgs) =>
	c.request<DesignArtifactDetail>("POST", "/artifacts/update", { ...args });

export const commentArtifact = (c: CodePanelClient, args: CommentArtifactArgs) =>
	c.request<DesignArtifactDetail>("POST", "/artifacts/comment", { ...args });

export const resolveArtifactComment = (c: CodePanelClient, args: ResolveArtifactCommentArgs) =>
	c.request<DesignArtifactDetail>("POST", "/artifacts/comment/resolve", { ...args });

export const decomposeArtifact = (c: CodePanelClient, args: DecomposeArtifactArgs) =>
	c.request<DecomposeArtifactResult>("POST", "/artifacts/decompose", { ...args });

export const getRepoHealth = (c: CodePanelClient, repo: string) =>
	c.request<RepoHealthReport>("GET", "/repos/health", { repo });
