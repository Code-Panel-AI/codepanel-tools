/**
 * `codepanel request`: where one request for a review stands, or a wait for
 * its end.
 */
import type { ReviewRequest } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { type RequestWaitResult, waitForRequest } from "@codepanel/client/waitRequest";
import type { ReviewCommand } from "./reviewArgs";
import type { ExecuteOptions } from "./reviewCommand";

export function executeRequest(
	command: Extract<ReviewCommand, { kind: "request" }>,
	client: CodePanelClient,
	options: ExecuteOptions,
): Promise<ReviewRequest | RequestWaitResult> {
	if (!command.wait) return client.getReviewRequest(command.id);
	const timeoutMs =
		command.timeoutSeconds === undefined ? undefined : command.timeoutSeconds * 1000;
	return waitForRequest(client, command.id, {
		signal: options.signal,
		sleep: options.sleep,
		now: options.now,
		timeoutMs,
	});
}

export function formatRequest(r: ReviewRequest): string {
	const said = r.message ? `  ${r.message}` : "";
	const next = r.nextAction ? ` Next: ${r.nextAction}` : "";
	return `${r.id}  ${r.state.padEnd(12)} ${r.repo}#${r.pr}  ${r.source}  [${r.nextActionCode}]${said}${next}`;
}

export function formatRequestResult(result: ReviewRequest | RequestWaitResult): string {
	if (!("status" in result)) return formatRequest(result);
	if (result.status === "aborted") return "Stopped waiting.";
	if (result.status === "timeout") return result.message;
	return formatRequest(result.request);
}
