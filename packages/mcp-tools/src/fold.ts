/**
 * What folding several tools into one needs (docs/harness-plan.md, HX-6):
 * each call is still checked by the target's own schema and answered with its
 * own recovery, and the old name stays callable for one release.
 */
import { z } from "zod";
import { CodePanelError } from "../../client/src/client";
import { toolArgs } from "./args";
import type { ToolContext, ToolDef } from "./define";

export const invalid = (message: string) =>
	new CodePanelError(400, message, { code: "invalid_input" });

export function toolNamed(tools: readonly ToolDef[], name: string): ToolDef {
	const found = tools.find((t) => t.name === name);
	if (!found) throw new Error(`no tool ${name} to fold`);
	return found;
}

/** The old tool, callable and left off the hosted listing. */
export function replaced(def: ToolDef, replacedBy: string): ToolDef {
	return { ...def, replacedBy, description: `Old name of ${replacedBy}, kept for one release.` };
}

/** Runs `target` as a caller of it would: its schema, then its handler and its next action for a refusal. */
export async function runAs(
	target: ToolDef,
	label: string,
	client: Parameters<ToolDef["run"]>[0],
	args: Record<string, unknown>,
	context: ToolContext | undefined,
): Promise<unknown> {
	const parsed = toolArgs(target).safeParse(args);
	if (!parsed.success) throw invalid(`${label}: ${z.prettifyError(parsed.error)}`);
	try {
		return await target.run(client, parsed.data, context);
	} catch (error) {
		if (!(error instanceof CodePanelError) || error.details.nextAction !== undefined) throw error;
		const nextAction =
			target.recover?.[error.details.code as keyof NonNullable<ToolDef["recover"]>];
		if (nextAction === undefined) throw error;
		throw new CodePanelError(error.status, error.message, { ...error.details, nextAction });
	}
}
