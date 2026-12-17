/**
 * `codepanel policy explain <owner/name>#<pr>`
 * `codepanel policy backtest <owner/name> [--file <path>] [--days <n>]`
 * `codepanel policy break-glass <owner/name>#<pr> --incident <id> [--reason <text>]`
 * `codepanel policy proposals <owner/name> [--status open|all]`
 * `codepanel policy check-baselines <owner/name>`
 * `codepanel policy resolve-proposal <owner/name> --proposal <id> --status open|accepted|dismissed [--note <text>] [--agent <name>]`
 */
import { readFileSync } from "node:fs";
import type {
	BreakGlassResult,
	CheckPolicyBaselinesResponse,
	CodePanelClient,
	PolicyBacktestReport,
	PolicyProposalsResponse,
	PrPolicySummary,
	RepoPolicy,
	ResolvePolicyProposalResponse,
} from "@codepanel/client/client";
import { noExtra, prArg, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type PolicyCommand =
	| { kind: "policy.security"; repo?: string }
	| { kind: "policy"; repo: string; refresh: boolean }
	| { kind: "policy.explain"; repo: string; pr: number; refresh: boolean }
	| { kind: "policy.backtest"; repo: string; file?: string; days?: number }
	| { kind: "policy.breakGlass"; repo: string; pr: number; incidentId: string; reason?: string }
	| { kind: "policy.proposals"; repo: string; status?: "open" | "all" }
	| { kind: "policy.checkBaselines"; repo: string }
	| {
			kind: "policy.resolveProposal";
			repo: string;
			proposalId: string;
			status: "open" | "accepted" | "dismissed";
			note?: string;
			agent?: string;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
	required(name: string): string;
}

function parseBacktest(more: string[], r: FlagReader): PolicyCommand {
	const [repo, ...extra] = more;
	noExtra(extra);
	const daysRaw = r.flag("days");
	const days = daysRaw === undefined ? undefined : Number(daysRaw);
	if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 365)) {
		throw new UsageError("--days must be an integer between 1 and 365");
	}
	return { kind: "policy.backtest", repo: repoArg(repo), file: r.flag("file"), days };
}

function parseResolveProposal(more: string[], r: FlagReader): PolicyCommand {
	const [repo, ...extra] = more;
	noExtra(extra);
	const statusRaw = r.required("status");
	if (statusRaw !== "open" && statusRaw !== "accepted" && statusRaw !== "dismissed") {
		throw new UsageError("--status must be open, accepted, or dismissed");
	}
	return {
		kind: "policy.resolveProposal",
		repo: repoArg(repo),
		proposalId: r.required("proposal"),
		status: statusRaw,
		note: r.flag("note"),
		agent: r.flag("agent"),
	};
}

function parseSecurity([name, ...extra]: string[]): PolicyCommand {
	noExtra(extra);
	return { kind: "policy.security", repo: name ? repoArg(name) : undefined };
}

export function parsePolicy(rest: string[], r: FlagReader): PolicyCommand {
	const [sub, ...more] = rest;
	if (!sub)
		throw new UsageError(
			"expected subcommand: security [owner/name], show <repo>, explain <repo>#<pr>, backtest <repo>, break-glass <repo>#<pr> --incident <id>, proposals <repo>, check-baselines <repo>, or resolve-proposal <repo> --proposal <id> --status open|accepted|dismissed",
		);
	if (sub === "security") return parseSecurity(more);
	if (sub === "explain") {
		const { repo, pr, rest: extra } = prArg(more);
		noExtra(extra);
		return { kind: "policy.explain", repo, pr, refresh: r.bool("refresh") };
	}
	if (sub === "backtest") return parseBacktest(more, r);
	if (sub === "break-glass") {
		const { repo, pr, rest: extra } = prArg(more);
		noExtra(extra);
		return {
			kind: "policy.breakGlass",
			repo,
			pr,
			incidentId: r.required("incident"),
			reason: r.flag("reason"),
		};
	}
	if (sub === "proposals") {
		const [repo, ...extra] = more;
		noExtra(extra);
		const statusRaw = r.flag("status");
		if (statusRaw !== undefined && statusRaw !== "open" && statusRaw !== "all") {
			throw new UsageError("--status must be open or all");
		}
		return { kind: "policy.proposals", repo: repoArg(repo), status: statusRaw };
	}
	if (sub === "check-baselines") {
		const [repo, ...extra] = more;
		noExtra(extra);
		return { kind: "policy.checkBaselines", repo: repoArg(repo) };
	}
	if (sub === "resolve-proposal") return parseResolveProposal(more, r);
	if (sub === "show") {
		const [repo, ...extra] = more;
		noExtra(extra);
		return { kind: "policy", repo: repoArg(repo), refresh: r.bool("refresh") };
	}
	noExtra(more);
	return { kind: "policy", repo: repoArg(sub), refresh: r.bool("refresh") };
}

export async function executePolicy(
	command: PolicyCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (command.kind) {
		case "policy":
			return client.getPolicy(command.repo, command.refresh);
		case "policy.security":
			return client.getSecurityReport(command.repo);
		case "policy.explain":
			return client.getPullPolicy(command.repo, command.pr, command.refresh);
		case "policy.backtest": {
			const policyYaml = command.file ? readFileSync(command.file, "utf8") : undefined;
			return client.backtestPolicy({
				repo: command.repo,
				...(policyYaml !== undefined ? { policyYaml } : {}),
				...(command.days !== undefined ? { days: command.days } : {}),
			});
		}
		case "policy.breakGlass":
			return client.declareBreakGlass({
				repo: command.repo,
				pr: command.pr,
				incidentId: command.incidentId,
				...(command.reason ? { reason: command.reason } : {}),
			});
		case "policy.proposals":
			return client.listPolicyProposals(command.repo, command.status);
		case "policy.checkBaselines":
			return client.checkPolicyBaselines(command.repo);
		case "policy.resolveProposal":
			return client.resolvePolicyProposal({
				repo: command.repo,
				proposalId: command.proposalId,
				status: command.status,
				...(command.note ? { note: command.note } : {}),
				...(command.agent ? { agent: command.agent } : {}),
			});
	}
}

function formatProposals(result: PolicyProposalsResponse): string {
	if (result.proposals.length === 0) return `${result.repo}: no policy tightening proposals.`;
	return [
		`${result.repo}: ${result.proposals.length} proposal(s)`,
		...result.proposals.map(
			(p) =>
				`- ${p.id} [${p.status}] ${p.triggerKind} tier-${p.tier} on ${p.pathPrefix} (${p.evidence.escapedPrs}/${p.evidence.mergedPrs} escaped) -> ${p.proposedRuleId}`,
		),
	].join("\n");
}

function formatSecurity(result: unknown) {
	const report = result as Awaited<ReturnType<CodePanelClient["getSecurityReport"]>>;
	const lines = report.repositories.flatMap((r) => [
		`${r.repo} · ${r.active ? "active" : "inactive"} · policy ${r.policy} · ${r.level} (${r.mode}) · ${r.rules.length} rules · ${r.history.length} events`,
		...r.pulls.map(
			(p) =>
				`  #${p.pr} ${p.headSha.slice(0, 8)} ${p.state} · ${p.open} open · ${p.confirmed} confirmed fixes · ${p.nextAction}`,
		),
		...(r.historyTruncated ? ["  Older automation events omitted for this repository."] : []),
		...(r.truncated ? ["  Older pull requests omitted."] : []),
		...(!r.pulls.length ? ["  No pull requests in scope."] : []),
	]);

	if (report.truncated) lines.push("More repositories omitted. Specify owner/name.");
	return lines.join("\n") || "No repositories connected.";
}

export function formatPolicy(command: PolicyCommand, result: unknown): string {
	if (command.kind === "policy.security") return formatSecurity(result);
	if (command.kind === "policy.explain") {
		const s = result as PrPolicySummary;
		return [
			`PR #${s.prNumber} (${s.headSha.slice(0, 7)}) — ${s.passed ? "PASS" : "BLOCKED"}`,
			`Gate: ${s.effectiveGate} · CodePanel: ${s.codepanelAction} · Humans: ${s.humansSatisfied}/${s.humansRequired}`,
			`Summary: ${s.summary}`,
			...(s.missingSignals.length > 0 ? [`Missing signals: ${s.missingSignals.join(", ")}`] : []),
			...(s.missingOwners.length > 0 ? [`Missing owners: ${s.missingOwners.join(", ")}`] : []),
		].join("\n");
	}
	if (command.kind === "policy.backtest") {
		const b = result as PolicyBacktestReport;
		if (b.status === "insufficient_data") return `Backtest: insufficient_data (${b.reason})`;
		return [
			`Backtest ready (${b.totalPrs} PRs, ${b.recordedOutcomes} escapes/outcomes)`,
			`Overall — recall ${(b.overall.escapeRecall * 100).toFixed(1)}%, escalation ${(b.overall.escalationRate * 100).toFixed(1)}%, diff ${(b.overall.diffVsCurrentGate * 100).toFixed(1)}%`,
			`Held-out — recall ${(b.heldOut.escapeRecall * 100).toFixed(1)}%, escalation ${(b.heldOut.escalationRate * 100).toFixed(1)}%`,
		].join("\n");
	}
	if (command.kind === "policy.breakGlass") {
		const g = result as BreakGlassResult;
		return `Break-glass ${g.incidentId} recorded by ${g.declaredBy} (${g.declaredSource}); post-merge follow-up queued.`;
	}
	if (command.kind === "policy.proposals")
		return formatProposals(result as PolicyProposalsResponse);
	if (command.kind === "policy.checkBaselines") {
		const res = result as CheckPolicyBaselinesResponse;
		const trunc = res.truncated ? " (truncated to newest 500 PRs)" : "";
		return `${res.repo}: baseline check complete — created ${res.created}, updated ${res.updated}, open ${res.openProposals.length}${trunc}.`;
	}
	if (command.kind === "policy.resolveProposal") {
		const { proposal: p } = result as ResolvePolicyProposalResponse;
		return `Proposal ${p.id} (${p.pathPrefix}) is now ${p.status}.`;
	}
	const p = result as RepoPolicy;
	return [
		`${p.repo} (${p.defaultBranch}) · ${p.rules.length} rule(s) · errors: ${p.errors.length}`,
		...p.rules.map(
			(r) =>
				`- ${r.id} [${r.effectiveMode}] gate=${r.verdict.gate ?? "default"} humans=${r.verdict.humans ?? 0} (${r.paths.join(", ")})`,
		),
	].join("\n");
}
