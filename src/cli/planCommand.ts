/**
 * `codepanel plans [owner/name]` lists tracked plans; `codepanel plan <id>`
 * prints one with its next action; `plan create <file|->` saves one from
 * create_plan's JSON; `plan step <id> S3 <status>` moves a step.
 */

import type { TrackedPlan, TrackedPlanList } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import {
	type CreatePlanArgs,
	createPlan,
	getPlan,
	listPlans,
	PLAN_STATUSES,
	STEP_STATUSES,
	updatePlanStep,
} from "@codepanel/client/trackedPlanClient";
import { readSource } from "./input";
import { noExtra, type Reader, repoArg } from "./tokens";
import { UsageError } from "./usageError";

type PlanStatus = (typeof PLAN_STATUSES)[number];
type StepStatus = (typeof STEP_STATUSES)[number];

export type PlanCommand =
	| { kind: "plans"; repo?: string; status?: PlanStatus; subplans: boolean }
	| { kind: "plan"; planId: string }
	| { kind: "plan.create"; source: string }
	| {
			kind: "plan.step";
			planId: string;
			step: string;
			status: StepStatus;
			reason?: string;
			evidence?: string;
			agent?: string;
	  };

function oneOf<T extends string>(
	value: string | undefined,
	allowed: readonly T[],
	what: string,
): T {
	if (!value || !(allowed as readonly string[]).includes(value)) {
		throw new UsageError(`${what} must be one of: ${allowed.join(", ")}`);
	}
	return value as T;
}

/** `positionals` are what follows `plans`. */
export function parsePlans(positionals: string[], r: Reader): PlanCommand {
	const [repo, ...extra] = positionals;
	noExtra(extra);
	const status = r.flag("status");
	return {
		kind: "plans",
		repo: repo === undefined ? undefined : repoArg(repo),
		status: status === undefined ? undefined : oneOf(status, PLAN_STATUSES, "--status"),
		subplans: r.bool("all"),
	};
}

/** `positionals` are what follows `plan`. */
export function parsePlan(positionals: string[], r: Reader): PlanCommand {
	const [first, ...rest] = positionals;
	if (first === "create") {
		const [source, ...extra] = rest;
		noExtra(extra);
		if (!source) throw new UsageError("expected a JSON file, or - for stdin");
		return { kind: "plan.create", source };
	}
	if (first === "step") {
		const [planId, step, status, ...extra] = rest;
		noExtra(extra);
		if (!planId || !step) throw new UsageError("expected a plan id and a step, like S3");
		return {
			kind: "plan.step",
			planId,
			step,
			status: oneOf(status, STEP_STATUSES, "the status"),
			reason: r.flag("reason"),
			evidence: r.flag("evidence"),
			agent: r.flag("agent"),
		};
	}
	noExtra(rest);
	if (!first) throw new UsageError("expected a plan id (see codepanel plans)");
	return { kind: "plan", planId: first };
}

function createArgs(text: string): CreatePlanArgs {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new UsageError("the plan must be JSON, in create_plan's shape");
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new UsageError("the plan must be a JSON object with a title and steps");
	}
	return parsed as CreatePlanArgs;
}

export async function executePlan(
	command: PlanCommand,
	client: CodePanelClient,
	signal?: AbortSignal,
): Promise<TrackedPlan | TrackedPlanList> {
	const agent = process.env.CODEPANEL_AGENT;
	switch (command.kind) {
		case "plans":
			return listPlans(client, {
				repo: command.repo,
				status: command.status,
				includeSubplans: command.subplans || undefined,
			});
		case "plan":
			return getPlan(client, command.planId);
		case "plan.create": {
			const args = createArgs(await readSource(command.source, signal));
			return createPlan(client, { ...args, agent: args.agent ?? agent });
		}
		case "plan.step": {
			const { kind: _, ...args } = command;
			return updatePlanStep(client, { ...args, agent: args.agent ?? agent });
		}
	}
}

const MARKS: Record<StepStatus, string> = {
	pending: "[ ]",
	in_progress: "[>]",
	done: "[x]",
	blocked: "[!]",
	skipped: "[-]",
};

function nextLine(next: TrackedPlan["nextAction"]): string {
	const target = next.step
		? ` ${next.step}`
		: next.steps.length > 0
			? ` ${next.steps.join(", ")}`
			: "";
	return `Next: ${next.action}${target} in ${next.planId} (${next.reason})`;
}

function formatOne(plan: TrackedPlan): string {
	const lines = [
		`${plan.title} [${plan.status}] ${plan.planId}${plan.repo ? ` (${plan.repo})` : ""}`,
	];
	if (plan.goal) lines.push(`Goal: ${plan.goal}`);
	lines.push(nextLine(plan.nextAction), "");
	for (const step of plan.steps) {
		const why = step.reason ? ` (${step.reason})` : "";
		lines.push(`${MARKS[step.status]} ${step.ref} ${step.title}${why}`);
		if (step.acceptance) lines.push(`      acceptance: ${step.acceptance}`);
		if (step.evidence) lines.push(`      evidence: ${step.evidence}`);
		for (const sub of step.subplans)
			lines.push(`      sub-plan ${sub.planId} ${sub.title} [${sub.status}]`);
	}
	return lines.join("\n");
}

export function formatPlan(command: PlanCommand, result: unknown): string {
	if (command.kind !== "plans") return formatOne(result as TrackedPlan);
	const { plans } = result as TrackedPlanList;
	if (plans.length === 0) return "No plans.";
	return plans
		.map((p) => {
			const done = p.progress.done + p.progress.skipped;
			const where = p.repo ? `  ${p.repo}` : "";
			return `${p.planId}  ${p.status}  ${done}/${p.progress.total}  ${p.title}${where}`;
		})
		.join("\n");
}
