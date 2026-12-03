/**
 * Tracked plans on /api/v1 (/plans, /plans/get, /plans/steps, /plans/step,
 * /plans/update), shared by the MCP server and the CLI. Kept beside
 * client.ts rather than in it, on the same request.
 */
import type { TrackedPlan, TrackedPlanList } from "./apiTypes";
import type { CodePanelClient } from "./client";

export const PLAN_STATUSES = ["active", "completed", "abandoned"] as const;
export const STEP_STATUSES = ["pending", "in_progress", "done", "blocked", "skipped"] as const;

export interface NewStep {
	title: string;
	detail?: string;
	acceptance?: string;
}

export interface ListPlansArgs {
	repo?: string;
	status?: (typeof PLAN_STATUSES)[number];
	includeSubplans?: boolean;
}

export interface CreatePlanArgs {
	title: string;
	goal?: string;
	repo?: string;
	parentPlanId?: string;
	parentStep?: string;
	steps?: NewStep[];
	agent?: string;
}

export interface AddStepsArgs {
	planId: string;
	steps: NewStep[];
	after?: string;
	reason?: string;
	agent?: string;
}

export interface UpdateStepArgs {
	planId: string;
	step: string;
	status?: (typeof STEP_STATUSES)[number];
	reason?: string;
	evidence?: string;
	title?: string;
	detail?: string;
	acceptance?: string;
	agent?: string;
}

export interface UpdatePlanArgs {
	planId: string;
	title?: string;
	goal?: string;
	status?: "active" | "abandoned";
	reason?: string;
	agent?: string;
}

export const listPlans = (c: CodePanelClient, args: ListPlansArgs) =>
	c.request<TrackedPlanList>("GET", "/plans", { ...args });
export const getPlan = (c: CodePanelClient, planId: string) =>
	c.request<TrackedPlan>("GET", "/plans/get", { planId });
export const createPlan = (c: CodePanelClient, args: CreatePlanArgs) =>
	c.request<TrackedPlan>("POST", "/plans", { ...args });
export const addPlanSteps = (c: CodePanelClient, args: AddStepsArgs) =>
	c.request<TrackedPlan>("POST", "/plans/steps", { ...args });
export const updatePlanStep = (c: CodePanelClient, args: UpdateStepArgs) =>
	c.request<TrackedPlan>("POST", "/plans/step", { ...args });
export const updatePlan = (c: CodePanelClient, args: UpdatePlanArgs) =>
	c.request<TrackedPlan>("POST", "/plans/update", { ...args });
