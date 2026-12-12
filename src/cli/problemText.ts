/**
 * How `run get` and `task get` print a blocked run's problem: the engine's
 * record of the refusal first (stable codes), then what to change, then the
 * agent's own account, labeled as the agent's.
 */
import type { RunProblemView } from "@codepanel/client/apiTypes";

/** The problem as indented lines; the refusal's fields are `key: value`, so an agent can read them. */
export function problemLines(problem: RunProblemView, indent: string): string[] {
	const head = `${indent}problem ${problem.kind}`;
	const { refusal } = problem;
	const agent = `${indent}  agent said (its words, not the engine's): ${problem.detail}`;
	if (!refusal) return [head, agent];
	const rule = refusal.ruleId ? `, rule ${refusal.ruleId}` : "";
	const preset = refusal.preset ?? "unknown";
	return [
		`${head}: refused ${refusal.action.kind}: ${refusal.action.target}`,
		`${indent}  code ${refusal.code}, decided by ${refusal.decidedBy}${rule}; mode ${refusal.mode}, preset ${preset}`,
		`${indent}  next: ${refusal.nextAction}`,
		agent,
	];
}
