/**
 * `codepanel admin ask "<question>"`: asks the admin console, which answers
 * from the admin reads (people, actions, inbox, models...). Prints the answer
 * and which reads it used; --json prints the whole response.
 */
import { type AdminAskAnswer, askConsole } from "@codepanel/client/adminAskClient";
import type { CodePanelClient } from "@codepanel/client/client";

export type AskCommand = { kind: "admin.ask"; question: string };

export function isAskCommand(command: { kind: string }): command is AskCommand {
	return command.kind === "admin.ask";
}

export function executeAsk(command: AskCommand, client: CodePanelClient): Promise<AdminAskAnswer> {
	return askConsole(client, command.question);
}

const COST_DIGITS = 4;

export function formatAsk(result: AdminAskAnswer): string {
	const reads = result.reads.length ? result.reads.map((r) => r.name).join(", ") : "none";
	const cost =
		result.usage.costUsd === null
			? "cost unknown"
			: `$${result.usage.costUsd.toFixed(COST_DIGITS)}`;
	return `${result.answer}\n\nRead: ${reads} · ${result.model.provider}/${result.model.id} · ${cost}`;
}
