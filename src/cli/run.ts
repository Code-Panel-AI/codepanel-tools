import { executeConversation } from "./conversationCommand";
import { executeSharing } from "./sharingCommand";
/**
 * Turn a parsed command into API calls, and the result into text.
 */

import type {
	BillingState,
	Notifications,
	PrecisionAudit,
	ReviewRequest,
	SpendReport,
} from "@codepanel/client/apiTypes";
import { askAndWait } from "@codepanel/client/ask";
import type {
	CodePanelClient,
	ConnectableRepo,
	DismissResult,
	FindingList,
	HandoffResult,
	KeyStatus,
	LocalReviewStored,
	Me,
	Model,
	Panel,
	Quality,
	Question,
	RatingResult,
	ReopenResult,
	Repo,
	ReviewSnapshot,
	RoleSummary,
	RoundDetail,
	RoundSummary,
	RoundsResult,
	TriggerResult,
} from "@codepanel/client/client";
import type { WaitResult } from "@codepanel/client/wait";
import type { RequestWaitResult } from "@codepanel/client/waitRequest";
import { executeAdmin, formatAdmin } from "./adminCommand";
import { executePeople, formatPeopleCommand } from "./adminPeopleFormat";
import { executeAgentApp, formatAgentApp, isAgentAppCommand } from "./agentAppCommand";
import type { Command } from "./args";
import { executeArtifacts, formatArtifacts } from "./artifactsCommand";
import { formatBilling, formatWhoamiPlan } from "./billingFormat";
import { executeConnections, formatConnections } from "./connectionsCommand";
import { executeDecision, formatDecision } from "./decisionCommand";
import { executeEscapes, formatEscapes } from "./escapesCommand";
import { executeEvents, formatEvents } from "./eventsCommand";
import { formatRating } from "./feedbackArgs";
import { handoffText } from "./handoffArgs";
import { executeKnowledge, formatKnowledge } from "./knowledgeCommand";
import { executeLearning, formatLearning } from "./learningCommand";
import { executeLocalReview, formatLocalReview, type LocalBrief } from "./localReview";
import { executeLocalSubmit, formatLocalSubmit } from "./localSubmit";
import { formatNotifications } from "./notificationsFormat";
import { executeOutcomes, formatOutcomes } from "./outcomesCommand";
import { executePanelPlan, formatPanelPlan } from "./panelPlanCommand";
import { executePlan, formatPlan } from "./planCommand";
import { executePolicy, formatPolicy } from "./policyCommand";
import { executePrecisionAudit, formatPrecisionAudit } from "./precisionAuditCommand";
import { executePresence, formatPresence, type PresenceResult } from "./presenceCommand";
import { executeQuality, formatQuality } from "./qualityCommand";
import { executeRecords, formatRecords } from "./recordsCommand";
import { executeRequest, formatRequest, formatRequestResult } from "./requestCommand";
import {
	type ExecuteOptions,
	executeReview,
	formatReview,
	formatStatus,
	formatTrigger,
	formatWait,
} from "./reviewCommand";
import { formatFindings, formatQuestion, formatRound, formatRoundDetail } from "./reviewFormat";
import { executeRoute, formatRoute } from "./routeCommand";
import {
	executeSettings,
	formatRepoSet,
	formatSettings,
	isSettingsCommand,
} from "./settingsCommand";
import {
	connectedText,
	formatConnectable,
	formatKeys,
	formatModels,
	formatPanels,
	formatRepos,
	formatRoles,
	panelIdOrDefault,
	readinessText,
	setUpText,
} from "./setupFormat";
import { executeSpend, formatOptimization, formatSpendReport } from "./spendCommand";

export { exitCodeFor } from "./reviewCommand";

const MS = 1000;

export async function execute(
	command: Command,
	client: CodePanelClient,
	options: ExecuteOptions = {},
): Promise<unknown> {
	if (isAgentAppCommand(command)) return executeAgentApp(command, client);
	if (isSettingsCommand(command)) return executeSettings(command, client);
	switch (command.kind) {
		case "help":
		case "login":
		case "logout":
		case "doctor":
			return null;
		case "spend":
		case "optimize":
			return executeSpend(command, client);
		case "whoami":
			return client.me();
		case "billing":
			return client.billing();
		case "repos":
			if (!command.connectable) return client.listRepos();
			return client.listConnectableRepos({
				query: command.query,
				owner: command.owner,
				limit: command.limit,
			});
		case "repos.connect":
			return client.connectRepo(command.repo);
		case "repos.readiness":
			return client.getReviewReadiness(command.repo);
		case "repos.setup": {
			const { repo, cost, quality, maxAutoRounds } = command;
			return client.setUpReviews({ repo, cost, quality, maxAutoRounds });
		}
		case "repos.disconnect":
			return client.disconnectRepo(command.repo);
		case "repos.resume":
			return client.resumeDefaultBranch(command.repo);
		case "repos.set": {
			const { kind: _, ...args } = command;
			return client.updateRepoSettings(args);
		}
		case "panel":
			return client.listPanels({ repo: command.repo, panelId: command.panelId });
		case "panel.tools":
			return client.reviewerTools({ repo: command.repo });
		case "panel.roles":
			return client.listRoles();
		case "panel.recommend":
		case "panel.apply":
		case "panel.restore":
			return executePanelPlan(command, client);
		case "models":
			return client.listModels(command.lowCost);
		case "panel.addReviewer": {
			const { kind: _, panelId, ...args } = command;
			return client.addReviewer({ ...args, panelId: await panelIdOrDefault(client, panelId) });
		}
		case "panel.removeReviewer":
			return client.removeReviewer({
				agentId: command.agentId,
				panelId: await panelIdOrDefault(client, command.panelId),
			});
		case "panel.updateMember": {
			const { kind: _, ...args } = command;
			return client.updateMember(args);
		}
		case "panel.orchestrator": {
			const { kind: _, panelId, ...args } = command;
			return client.setOrchestrator({ ...args, panelId: await panelIdOrDefault(client, panelId) });
		}
		case "panel.set": {
			const { kind: _, panelId, ...args } = command;
			return client.updatePanel({ ...args, panelId: await panelIdOrDefault(client, panelId) });
		}
		case "keys":
			return client.keyStatus();
		case "notifications":
			return client.notifications();
		case "review":
			return executeReview(command, client, options);
		case "review.local":
			return executeLocalReview(command, client, options.git);
		case "review.local.submit":
			return executeLocalSubmit(command, client, options);
		case "rounds.list": {
			const { kind: _, ...args } = command;
			return client.listRounds(args);
		}
		case "request":
			return executeRequest(command, client, options);
		case "request.list":
			return client.listReviewRequests(command.repo, command.pr);
		case "round":
			return client.getRound(command.id, { outputs: command.outputs });
		case "findings":
			return client.listFindings({
				repo: command.repo,
				pr: command.pr,
				includeResolved: command.all,
				detail: command.detail,
				file: command.file,
				severity: command.severity,
			});
		case "findings.dismiss":
			return client.dismissFinding({
				findingId: command.findingId,
				reason: command.reason,
				agent: command.agent ?? process.env.CODEPANEL_AGENT,
				note: command.note,
			});
		case "findings.reopen": {
			const { kind: _, ...target } = command;
			return client.reopenFinding(target);
		}
		case "knowledge":
		case "knowledge.set":
			return executeKnowledge(command, client, options.signal);
		case "plans":
		case "plan":
		case "plan.create":
		case "plan.step":
			return executePlan(command, client, options.signal);
		case "sharing":
			return executeSharing(client, command.source, options.signal);
		case "conversation":
			return executeConversation(client, command.source, options.signal);
		case "artifacts":
		case "artifact":
		case "artifact.create":
		case "artifact.update":
		case "artifact.comment":
		case "artifact.resolve":
		case "artifact.decompose":
		case "governance":
		case "governance.supervision":
		case "governance.refresh":
		case "governance.preview":
		case "health":
			return executeArtifacts(command, client, options.signal);
		case "learnings":
		case "learn":
		case "learning":
			return executeLearning(command, client);
		case "quality":
			return executeQuality(command, client);
		case "precision-audit":
			return executePrecisionAudit(command, client);
		case "escapes":
		case "escapes.mark":
			return executeEscapes(command, client);
		case "events":
		case "events.add":
		case "events.delete":
		case "events.enable":
		case "events.test":
		case "events.deliveries":
		case "events.redeliver":
		case "task.report":
			return executeEvents(command, client);
		case "outcomes":
		case "outcomes.add":
		case "outcomes.mark":
			return executeOutcomes(command, client);
		case "policy":
		case "policy.security":
		case "policy.explain":
		case "policy.backtest":
		case "policy.breakGlass":
		case "policy.proposals":
		case "policy.checkBaselines":
		case "policy.resolveProposal":
			return executePolicy(command, client);
		case "decision.ask":
		case "decision.list":
		case "decision.get":
		case "decision.override":
			return executeDecision(command, client);
		case "presence":
			return executePresence(command, client);
		case "records":
			return executeRecords(command, client);
		case "route":
			return executeRoute(command, client);
		case "connections":
		case "connections.add":
		case "connections.remove":
		case "connections.check":
		case "connections.catalog":
		case "connections.pause":
		case "connections.tool":
		case "connections.approve":
			return executeConnections(command, client);
		case "admin.overview":
		case "admin.report":
		case "admin.audit":
		case "admin.users":
		case "admin.user":
		case "admin.comp":
		case "admin.uncomp":
		case "admin.credit":
		case "admin.budget":
		case "admin.purchaseLimit":
		case "admin.undo":
		case "admin.refreshModels":
		case "admin.alertTest":
		case "admin.release":
		case "admin.inbox":
		case "admin.handle":
		case "admin.balance":
		case "admin.inboxGroups":
		case "admin.answerGroup":
		case "admin.resolveGroup":
		case "admin.actions":
		case "admin.retryDisputes":
		case "admin.ask":
			return executeAdmin(command, client);
		case "admin.people":
		case "admin.person":
			return executePeople(command, client);
		case "feedback": {
			const { kind: _, agent, ...args } = command;
			return client.rate({ ...args, agent: agent ?? process.env.CODEPANEL_AGENT });
		}
		case "handoff":
			return client.submitHandoff({
				repo: command.repo,
				pr: command.pr,
				text: await handoffText(command, options.signal),
				sha: command.sha,
				authorAgent: command.authorAgent,
				authorModel: command.authorModel,
				agent: command.agent ?? process.env.CODEPANEL_AGENT,
			});
		case "rounds":
			return client.setRounds({ repo: command.repo, pr: command.pr, rounds: command.rounds });
		case "ask": {
			const { kind: _, agent, timeoutSeconds, ...args } = command;
			return askAndWait(
				client,
				{ ...args, agent: agent ?? process.env.CODEPANEL_AGENT },
				{ signal: options.signal, timeoutMs: timeoutSeconds && timeoutSeconds * MS },
			);
		}
	}
}

export function format(command: Command, result: unknown): string {
	if (isAgentAppCommand(command)) return formatAgentApp(command, result);
	if (isSettingsCommand(command)) return formatSettings(command, result);
	switch (command.kind) {
		case "help":
		case "doctor":
			return "";
		case "whoami": {
			const me = result as Me;
			const who = `${me.githubUsername ?? "unknown"} via token "${me.token}" (${me.scopes.join(", ")})`;
			return me.plan ? `${who}\n${formatWhoamiPlan(me.plan)}` : who;
		}
		case "billing":
			return formatBilling(result as BillingState);
		case "repos":
			return command.connectable
				? formatConnectable(result as ConnectableRepo[])
				: formatRepos(result as Repo[]);
		case "repos.connect":
			return connectedText(result as Awaited<ReturnType<CodePanelClient["connectRepo"]>>);
		case "repos.readiness":
			return readinessText(result as Awaited<ReturnType<CodePanelClient["getReviewReadiness"]>>);
		case "repos.setup":
			return setUpText(result as Awaited<ReturnType<CodePanelClient["setUpReviews"]>>);
		case "panel":
			return formatPanels(result as Panel[]);
		case "panel.tools": {
			const c = result as Awaited<ReturnType<CodePanelClient["reviewerTools"]>>;
			return `Reviewer tools ${c.enabled ? "enabled" : "disabled"}${c.repo ? ` for ${c.repo}` : " by deployment default"}. Revision: ${c.revision}.\n${c.tools.map((t) => `${t.name}: ${t.description}`).join("\n")}\nLimits: ${c.limits.maxCalls} calls, ${c.limits.maxToolTurns} turns, ${c.limits.maxTotalChars} total characters. Git history: ${c.gitHistory ? "yes" : "no"}. Shell: ${c.shell ? "yes" : "no"}.\n${c.note}`;
		}
		case "panel.roles":
			return formatRoles(result as RoleSummary[]);
		case "models":
			return formatModels(result as Model[], command.lowCost);
		case "keys":
			return formatKeys(result as KeyStatus[]);
		case "notifications":
			return formatNotifications(result as Notifications);
		case "review":
			if (command.statusOnly)
				return formatStatus(result as Awaited<ReturnType<CodePanelClient["getReviewStatus"]>>);
			if (command.wait) return formatWait(result as WaitResult, command.detail);
			return command.trigger
				? formatTrigger(command.repo, command.pr, result as TriggerResult)
				: formatReview(result as ReviewSnapshot, command.detail);
		case "review.local":
			return formatLocalReview(result as LocalBrief);
		case "review.local.submit":
			return formatLocalSubmit(result as LocalReviewStored);
		case "rounds.list": {
			const rounds = result as RoundSummary[];
			return rounds.length ? rounds.map(formatRound).join("\n") : "No rounds.";
		}
		case "request":
			return formatRequestResult(result as ReviewRequest | RequestWaitResult);
		case "request.list": {
			const { requests } = result as { requests: ReviewRequest[] };
			return requests.length ? requests.map(formatRequest).join("\n") : "No requests.";
		}
		case "round":
			return formatRoundDetail(result as RoundDetail);
		case "findings":
			return formatFindings(result as FindingList);
		case "feedback": {
			return formatRating(result as RatingResult & { notice?: string });
		}
		case "ask":
			return formatQuestion(result as Question);
		case "findings.dismiss": {
			const { dispute, steer } = result as DismissResult & { steer?: string };
			const line = dispute
				? `Disputed; the orchestrator answers it (${dispute.status}).`
				: "Dismissed.";
			return steer ? `${line}\nNext: ${steer}` : line;
		}
		case "findings.reopen": {
			const r = result as ReopenResult;
			const name = r.ref ?? r.id;
			return r.reopened
				? `Reopened ${name}.`
				: `${name} was not dismissed or suppressed; nothing changed.`;
		}
		case "knowledge":
		case "knowledge.set":
			return formatKnowledge(command, result);
		case "plans":
		case "plan":
		case "plan.create":
		case "plan.step":
			return formatPlan(command, result);
		case "sharing":
		case "conversation":
			return JSON.stringify(result, null, 2);
		case "artifacts":
		case "artifact":
		case "artifact.create":
		case "artifact.update":
		case "artifact.comment":
		case "artifact.resolve":
		case "artifact.decompose":
		case "governance":
		case "governance.supervision":
		case "governance.refresh":
		case "governance.preview":
		case "health":
			return formatArtifacts(command, result);
		case "learnings":
		case "learn":
		case "learning":
			return formatLearning(command, result);
		case "quality":
			return formatQuality(result as Quality);
		case "precision-audit":
			return formatPrecisionAudit(result as PrecisionAudit);
		case "escapes":
		case "escapes.mark":
			return formatEscapes(command, result);
		case "events":
		case "events.add":
		case "events.delete":
		case "events.enable":
		case "events.test":
		case "events.deliveries":
		case "events.redeliver":
		case "task.report":
			return formatEvents(command, result);
		case "outcomes":
		case "outcomes.add":
		case "outcomes.mark":
			return formatOutcomes(command, result);
		case "policy":
		case "policy.security":
		case "policy.explain":
		case "policy.backtest":
		case "policy.breakGlass":
		case "policy.proposals":
		case "policy.checkBaselines":
		case "policy.resolveProposal":
			return formatPolicy(command, result);
		case "decision.ask":
		case "decision.list":
		case "decision.get":
		case "decision.override":
			return formatDecision(command, result);
		case "presence":
			return formatPresence(result as PresenceResult);
		case "records":
			return formatRecords(command, result);
		case "route":
			return formatRoute(result);
		case "connections":
		case "connections.add":
		case "connections.remove":
		case "connections.check":
		case "connections.catalog":
		case "connections.pause":
		case "connections.tool":
		case "connections.approve":
			return formatConnections(command, result);
		case "spend":
			return formatSpendReport(result as SpendReport);
		case "optimize":
			return formatOptimization(result as Parameters<typeof formatOptimization>[0]);
		case "admin.overview":
		case "admin.report":
		case "admin.audit":
		case "admin.users":
		case "admin.user":
		case "admin.comp":
		case "admin.uncomp":
		case "admin.credit":
		case "admin.budget":
		case "admin.purchaseLimit":
		case "admin.undo":
		case "admin.refreshModels":
		case "admin.alertTest":
		case "admin.release":
		case "admin.inbox":
		case "admin.handle":
		case "admin.balance":
		case "admin.inboxGroups":
		case "admin.answerGroup":
		case "admin.resolveGroup":
		case "admin.actions":
		case "admin.retryDisputes":
		case "admin.ask":
			return formatAdmin(command, result);
		case "admin.people":
		case "admin.person":
			return formatPeopleCommand(command, result);
		case "panel.recommend":
		case "panel.apply":
		case "panel.restore":
			return formatPanelPlan(command, result);
		case "repos.set":
			return formatRepoSet(result, command.reviewSwitches !== undefined);
		case "repos.resume": {
			const r = result as { resumedPrs: number };
			return `Default branch pauses resumed (${r.resumedPrs} waiting landing(s) queued).`;
		}
		case "handoff": {
			const r = result as HandoffResult & { steer?: string };
			const cut = r.truncated ? ", cut to fit" : "";
			const line = `Handoff stored (${r.chars} characters${cut}). Read by ${r.usedBy}.${r.authorshipUsedBy ? ` Authorship: ${r.authorshipUsedBy}.` : ""}`;
			return r.steer ? `${line}\nNext: ${r.steer}` : line;
		}
		case "rounds": {
			const r = result as RoundsResult & { nextAction?: string; steer?: string };
			const limit = r.limit === null ? "no limit" : `a limit of ${r.limit}`;
			const queued = r.reviewQueued ? " The current head will be reviewed if it has not been." : "";
			const line = `Automatic rounds: ${r.completed} done, ${limit}${r.running ? "; a round is running" : ""}.${queued}`;
			const next = r.steer ?? r.nextAction;
			return next ? `${line}\nNext: ${next}` : line;
		}
		case "panel.updateMember": {
			const { member } = result as Awaited<ReturnType<CodePanelClient["updateMember"]>>;
			const fallbacks = member.fallbacks
				? member.fallbacks.length
					? member.fallbacks.map((f) => `${f.provider}/${f.modelId}`).join(", ")
					: "none"
				: "auto (the panel's other providers)";
			return `Saved ${member.name} (${member.id}): ${member.provider}/${member.modelId}, effort ${member.reasoningEffort ?? "default"}, fallbacks ${fallbacks}. Review history retained.${member.warnings?.length ? ` Warning: ${member.warnings.join(" ")}` : ""}`;
		}
		case "panel.addReviewer":
		case "panel.orchestrator": {
			const saved = result as { agentId: string; member?: Panel["reviewers"][number] };
			return `Done. Reviewer id ${saved.agentId}${saved.member?.warnings?.length ? ` Warning: ${saved.member.warnings.join(" ")}` : ""}`;
		}
		default:
			return "Done.";
	}
}
