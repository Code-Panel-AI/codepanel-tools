/**
 * Tracked plans: save a plan of numbered steps, nest sub-plans under a step,
 * and work through it with nextAction, across sessions and agents. Every
 * write returns the whole plan, so the agent sees what to do next.
 */
import { z } from "zod";
import {
	addPlanSteps,
	createPlan,
	getPlan,
	listPlans,
	PLAN_STATUSES,
	STEP_STATUSES,
	updatePlan,
	updatePlanStep,
} from "../../client/src/trackedPlanClient";
import { repo, tool } from "./define";

const planId = z.string().describe("Plan id, from list_plans or create_plan");
const stepRef = z.string().describe("Step ref, like S3");
const agent = z.string().optional().describe("Your agent name, kept in the plan's history");
const reason = z.string().optional();
const newStep = z.object({
	title: z.string().min(1).max(200),
	detail: z.string().optional().describe("How to do it, files, constraints"),
	acceptance: z
		.string()
		.optional()
		.describe("What must be true for it to count as done; marking it done then needs evidence"),
});

const PLAN_SHAPE =
	"Returns the plan: planId, status (active, completed, abandoned), progress, steps (ref like S3, status pending|in_progress|done|blocked|skipped, acceptance, evidence, reason, subplans), history (newest first, with deviations and reasons) and nextAction: the step to start or continue next (in its planId, which may be a sub-plan), steps to unblock, add_steps, or done.";

/** Plan writes that name the agent making them, defaulted to the MCP client's name. */
export const PLAN_WRITE_TOOLS = [
	"create_plan",
	"add_plan_steps",
	"update_plan_step",
	"update_plan",
];

export const TRACKED_PLAN_TOOLS = [
	tool({
		name: "list_plans",
		title: "List tracked plans",
		description:
			"Your saved plans, newest first: planId, title, status, repo, parentPlanId, parentStep and progress counts. Top-level plans only unless includeSubplans. get_plan returns one plan's steps and nextAction. Needs PLAN_TRACKING on the deployment.",
		input: {
			repo: repo.optional(),
			status: z.enum(PLAN_STATUSES).optional(),
			includeSubplans: z.boolean().optional(),
		},
		writes: false,
		run: (c, a) => listPlans(c, a),
	}),
	tool({
		name: "get_plan",
		title: "Get tracked plan",
		description: `One saved plan in full, to pick up where you or another agent left off. ${PLAN_SHAPE}`,
		input: { planId },
		writes: false,
		run: (c, a) => getPlan(c, a.planId),
	}),
	tool({
		name: "create_plan",
		title: "Create tracked plan",
		description: `Save a plan to work through over many sessions: a title, an optional goal and repo, and ordered steps (numbered S1, S2, ... for the plan's life). With parentPlanId and parentStep (like S2) it is a sub-plan expanding that step: the parent's nextAction then leads into it, and the parent step cannot be marked done while it is active. ${PLAN_SHAPE}`,
		input: {
			title: z.string().min(1).max(200),
			goal: z.string().optional().describe("What the plan achieves and why"),
			repo: repo.optional(),
			parentPlanId: z.string().optional().describe("Make this a sub-plan of that plan"),
			parentStep: stepRef
				.optional()
				.describe("The parent's step this sub-plan expands; required with parentPlanId"),
			steps: z.array(newStep).max(200).optional(),
			agent,
		},
		writes: true,
		run: (c, a) => createPlan(c, a),
	}),
	tool({
		name: "add_plan_steps",
		title: "Add steps to a tracked plan",
		description: `Add steps to a plan: after a named step, or at the end. New steps get new numbers; existing refs never change. Give a reason when the plan is being revised; it is kept in the history. A completed plan reopens. ${PLAN_SHAPE}`,
		input: {
			planId,
			steps: z.array(newStep).min(1).max(200),
			after: stepRef.optional().describe("Insert after this step; default the end"),
			reason: reason.describe("Why the plan changed"),
			agent,
		},
		writes: true,
		run: (c, a) => addPlanSteps(c, a),
	}),
	tool({
		name: "update_plan_step",
		title: "Update a tracked plan step",
		description: `Move a step through the plan, or edit it. Rules that keep the plan honest: blocked and skipped need a reason; starting a step while another is in progress, or starting or finishing one before an earlier step that is still open, is a deviation and needs a reason (kept in the history); reopening a done or skipped step needs a reason; done needs evidence (a PR, commit or test run) when the step has acceptance criteria; a step with an active sub-plan keeps its status until the sub-plan closes (block a step inside it instead). The plan completes by itself once every step is done or skipped. ${PLAN_SHAPE}`,
		input: {
			planId,
			step: stepRef,
			status: z.enum(STEP_STATUSES).optional(),
			reason: reason.describe(
				"Why: required for blocked, skipped, reopening and out-of-order starts",
			),
			evidence: z.string().optional().describe("What shows the step is done"),
			title: z.string().min(1).max(200).optional(),
			detail: z.string().optional(),
			acceptance: z.string().optional(),
			agent,
		},
		writes: true,
		run: (c, a) => updatePlanStep(c, a),
	}),
	tool({
		name: "update_plan",
		title: "Update a tracked plan",
		description: `Edit a plan's title or goal, abandon it (needs a reason; its active sub-plans are abandoned with it) or make an abandoned plan active again (its sub-plans stay abandoned until you reactivate each; a sub-plan needs its parent active). Completion is automatic and cannot be set. ${PLAN_SHAPE}`,
		input: {
			planId,
			title: z.string().min(1).max(200).optional(),
			goal: z.string().optional(),
			status: z.enum(["active", "abandoned"]).optional(),
			reason,
			agent,
		},
		writes: true,
		run: (c, a) => updatePlan(c, a),
	}),
];
