/**
 * Review quality as numbers an author agent cannot inflate: verified true
 * and false positives per model, role, severity and confidence, kept apart
 * from what an agent produces by complying (addressedByCommit, its own
 * ratings); and how the review loop converges (rounds, gate state, rounds
 * after green).
 */
import { z } from "zod";
import { repo, tool } from "./define";

export const GET_QUALITY_TOOL = "get_quality";

export const QUALITY_TOOLS = [
	tool({
		name: GET_QUALITY_TOOL,
		title: "Get review quality",
		description:
			"A repository's verified review precision over the last days (default 30, at most 90): overall and per byModel, byRole, bySeverity, byConfidence and bySeverityConfidence, rows keyed by key. precision = TP/(TP+FP) with a 95% interval, counted only from verdicts the author agent cannot give itself (disputes the orchestrator upheld, revised or withdrew; trusted people's ratings and dismissals), null with insufficientData below minSample. unverified is not precision: it counts findings a commit resolved and agents' own ratings. Role is matched from reviewer names, so it is approximate. convergence covers pull requests merged in the window, overall and byPipeline: rounds, firstGreen, afterGreen (re-blocks after green, by trigger) and findingsByRound; convergence.loop is the author agent's side by guidanceHash: pushes, tool calls and bytes per round, what followed each nextAction, and pushAfterDone. devex reports empirical DevEx and outcome metrics for merged reviewed PRs in the window: roundsP95, medianHoursToGreen, medianHoursToMerge, medianHoursToDeploy, cohort-scoped deduplicated reverts and revertsPer1000, valid outcome counts byKind, humanTierShare (`<= 1` and `0` human shares across evaluated PRs), tierEscapes (per-tier escape & revert rates), and ruleEscapes (top matched rules by escapes).",
		input: {
			repo,
			days: z.number().int().min(1).max(90).optional().describe("Window in days, default 30"),
		},
		writes: false,
		run: (c, a) => c.getQuality(a.repo, a.days),
	}),
];
