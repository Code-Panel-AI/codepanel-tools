import type { SpendReport } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { formatSpend } from "@codepanel/client/money";
import { getOptimization } from "@codepanel/client/optimizationClient";
import { formatPanelPlan } from "./panelPlanCommand";
import { formatQuality } from "./qualityCommand";

export type SpendCommand = { kind: "spend" | "optimize"; repo: string };

export async function executeSpend(command: SpendCommand, client: CodePanelClient) {
	if (command.kind === "optimize") return getOptimization(client, command.repo);
	return client.request<SpendReport>("GET", "/spend", { repo: command.repo });
}

const PERCENT = 100;

/** The account's last 30 days and month, the desktop Spend page's figures. */
function formatAccount(account: SpendReport["account"]): string[] {
	const { window: w, month } = account;
	const perMerged =
		w.usdPerMergedPr === null ? "no PR merged" : `${formatSpend(w.usdPerMergedPr)} per merged PR`;
	const cache =
		w.cacheReadShare === null
			? "no prompt tokens"
			: `${Math.round(w.cacheReadShare * PERCENT)}% of prompt tokens read from cache, saving ${formatSpend(w.cacheSavedUsd)} at listed prices`;
	const projected =
		month.projectedUsd === null ? "" : `, on pace for ${formatSpend(month.projectedUsd)}`;
	return [
		`Account, last ${w.days} UTC days${account.recordedSince ? ` (kept from ${account.recordedSince})` : ""}: ${formatSpend(w.usd)} (${formatSpend(w.creditsUsd)} credits, ${formatSpend(w.ownKeyUsd)} own keys); ${w.mergedPrs} reviewed PRs merged, ${perMerged}; ${cache}.`,
		`Account, ${month.month}: ${formatSpend(month.usd)}${projected}.`,
	];
}

export function formatSpendReport(report: SpendReport): string {
	return [
		`${report.repo}, ${report.month} (UTC): ${formatSpend(report.totalUsd)} recorded model cost, ${report.calls} calls.`,
		`${formatSpend(report.ownKeyUsd)} on own keys; ${formatSpend(report.creditsUsd)} on CodePanel credits. Subscription fees are separate.`,
		`Model itemization: ${report.itemizedCalls}/${report.calls} calls${report.complete ? " (complete)" : " (incomplete)"}; ${report.unpricedCalls} unpriced calls.`,
		...report.byModel.map(
			(r) =>
				`  ${r.role} ${r.provider}/${r.modelId}: ${formatSpend(r.usd)}, ${r.calls} calls, ${r.failedCalls} unusable`,
		),
		...report.suggestions.map((s) => `${s.title}: ${s.evidence} ${s.action}`),
		...formatAccount(report.account),
		report.nextAction,
		`Analyze cost and quality together: codepanel optimize ${report.repo} --json`,
	].join("\n");
}

export function formatOptimization(report: Awaited<ReturnType<typeof getOptimization>>): string {
	return [
		formatSpendReport(report.spend),
		report.authorship
			? `Authorship: ${report.authorship.unknownAuthorRounds} unknown and ${report.authorship.sameAuthorFamilyRounds} same-author-family panels in the last ${report.authorship.sampledRounds} rounds. These are marker-based observations, not unique PR counts or proof of independence.`
			: "Authorship diagnostics unavailable.",
		report.quality ? formatQuality(report.quality) : "Quality diagnostics unavailable.",
		...report.diagnosticErrors.map((e) => `${e.component}: ${e.message}`),
		...Object.entries(report.alternatives).map(([name, panel]) =>
			panel
				? `${name} alternative:\n${formatPanelPlan({ kind: "panel.recommend", repo: report.spend.repo }, panel)}`
				: `${name} alternative unavailable.`,
		),
		report.nextAction,
		`\nCopyable Markdown prompt:\n\n${report.markdownPrompt}`,
	].join("\n");
}
