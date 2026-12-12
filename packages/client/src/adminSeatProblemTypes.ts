import type { SeatProblemKind } from "./runLiterals";

/** Reports of broken input from reviewers (REVIEW_SEAT_PROBLEMS), by kind: the notes themselves are not sent. */
export interface AdminSeatProblems {
	total: number;
	truncated: boolean;
	byKind: { code: SeatProblemKind; count: number }[];
	rows: {
		id: string;
		sessionId: string;
		userId: string;
		login: string | null;
		repo: string | null;
		prNumber: number | null;
		prUrl: string | null;
		round: number | null;
		model: string;
		kind: SeatProblemKind;
		createdAt: number;
	}[];
}
