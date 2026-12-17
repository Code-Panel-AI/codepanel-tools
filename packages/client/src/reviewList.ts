import type { paths } from "./api/openapi.gen";

export const REVIEW_VIEWS = ["latest", "open", "blocked"] as const;
export type ReviewScope = Exclude<(typeof REVIEW_VIEWS)[number], "latest">;
export function reviewScope(value: unknown): ReviewScope | undefined {
	return value === "open" || value === "blocked" ? value : undefined;
}

export const REVIEW_WORD_LIMIT = 16;
export function reviewWords(search?: string) {
	return search?.split(/\s+/).filter(Boolean) ?? [];
}

export type ReviewFeed =
	paths["/api/v1/reviews/feed"]["get"]["responses"][200]["content"]["application/json"];

// The full reviewer arrays can dominate an agent's context. Read those on demand with get_review.
export function reviewList(rows: ReviewFeed) {
	const nextCursor = rows.at(-1)?.nextCursor ?? null;
	return {
		reviews: rows.map(
			({
				sessionId,
				repoFullName,
				prNumber,
				prTitle,
				pr,
				status,
				createdAt,
				open,
				errorCode,
				failureResolvedAt,
			}) => ({
				sessionId,
				repo: repoFullName,
				prNumber,
				title: prTitle,
				pr,
				status,
				createdAt,
				open,
				errorCode,
				failureResolvedAt,
			}),
		),
		nextCursor,
		nextAction: nextCursor
			? "Pass nextCursor as cursor with the same filters for older reviews."
			: "Read a pull request with get_review or codepanel review owner/name#number.",
	};
}
