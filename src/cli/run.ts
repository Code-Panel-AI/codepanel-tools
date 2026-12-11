/**
 * Turn a parsed command into API calls, and the result into text.
 */

import { AdminClient } from "@codepanel/client/adminClient";
import type { PrecisionAudit, SpendReport } from "@codepanel/client/apiTypes";
import { askAndWait } from "@codepanel/client/ask";
import type {
	CodePanelClient,
	ConnectableRepo,
	DismissResult,
	FindingList,
	HandoffResult,
	KeyStatus,
	LocalReviewStored,
	Model,
	Panel,
	Quality,
	Question,
	RatingResult,
	ReopenResult,
	Repo,
	ReviewSnapshot,
	RoleSummary,
	RoundsResult,
	SessionDetail,
	SessionSummary,
	TriggerResult,
} from "@codepanel/client/client";
import type { WaitResult } from "@codepanel/client/wait";
import { executeAdmin, formatAdmin } from "./adminCommand";
import { executeAgentApp, formatAgentApp, isAgentAppCommand } from "./agentAppCommand";
import type { Command } from "./args";
import { executeConnections, formatConnections } from "./connectionsCommand";
import { executeDecision, formatDecision } from "./decisionCommand";
import { executeEscapes, formatEscapes } from "./escapesCommand";
import { formatRating } from "./feedbackArgs";
import { handoffText } from "./handoffArgs";
import { executeKnowledge, formatKnowledge } from "./knowledgeCommand";
import { executeLearning, formatLearning } from "./learningCommand";
import { executeLocalReview, formatLocalReview, type LocalBrief } from "./localReview";
import { executeLocalSubmit, formatLocalSubmit } from "./localSubmit";
import { executePanelPlan, formatPanelPlan } from "./panelPlanCommand";
import { executePlan, formatPlan } from "./planCommand";
import { executePrecisionAudit, formatPrecisionAudit } from "./precisionAuditCommand";
import { executePresence, formatPresence, type PresenceResult } from "./presenceCommand";
import { executeQuality, formatQuality } from "./qualityCommand";
import { executeRecords, formatRecords } from "./recordsCommand";
import {
	type ExecuteOptions,
	executeReview,
	formatReview,
	formatTrigger,
	formatWait,
} from "./reviewCommand";
import { formatFindings, formatQuestion, formatSession, formatSessionDetail } from "./reviewFormat";
import { executeRoute, formatRoute } from "./routeCommand";
import { executeSettings, formatRepoSet, formatSettings } from "./settingsCommand";
import {
	connectedText,
	formatConnectable,
	formatKeys,
	formatModels,
	formatPanels,
	formatRepos,
	formatRoles,
	panelIdOrDefault,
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
	switch (command.kind) {
		case "help":
		case "login":
		case "logout":
			return null;
		case "spend":
		case "optimize":
			return executeSpend(command, client);
		case "whoami":
			return client.me();
		case "repos":
			return command.connectable ? client.listConnectableRepos() : client.listRepos();
		case "repos.connect":
			return client.connectRepo(command.repo);
		case "repos.disconnect":
			return client.disconnectRepo(command.repo);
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
		case "review":
			return executeReview(command, client, options);
		case "review.local":
			return executeLocalReview(command, client, options.git);
		case "review.local.submit":
			return executeLocalSubmit(command, client, options);
		case "sessions": {
			const { kind: _, ...args } = command;
			return client.listSessions(args);
		}
		case "session":
			return client.getSession(command.id);
		case "findings":
			return client.listFindings({
				repo: command.repo,
				pr: command.pr,
				includeResolved: command.all,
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
			return executeAdmin(command, new AdminClient(client));
		case "budget":
		case "budget.set":
		case "repos.switches":
		case "autoReload":
		case "autoReload.set":
		case "creditsFirst":
		case "creditsFirst.set":
			return executeSettings(command, client);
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
	switch (command.kind) {
		case "help":
			return "";
		case "whoami": {
			const me = result as { githubUsername: string | null; token: string; scopes: string[] };
			return `${me.githubUsername ?? "unknown"} via token "${me.token}" (${me.scopes.join(", ")})`;
		}
		case "repos":
			return command.connectable
				? formatConnectable(result as ConnectableRepo[])
				: formatRepos(result as Repo[]);
		case "repos.connect":
			return connectedText(result as Awaited<ReturnType<CodePanelClient["connectRepo"]>>);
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
		case "review":
			if (command.wait) return formatWait(result as WaitResult);
			return command.trigger
				? formatTrigger(command.repo, command.pr, result as TriggerResult)
				: formatReview(result as ReviewSnapshot);
		case "review.local":
			return formatLocalReview(result as LocalBrief);
		case "review.local.submit":
			return formatLocalSubmit(result as LocalReviewStored);
		case "sessions": {
			const sessions = result as SessionSummary[];
			return sessions.length ? sessions.map(formatSession).join("\n") : "No sessions.";
		}
		case "session":
			return formatSessionDetail(result as SessionDetail);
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
			return r.reopened ? `Reopened ${name}.` : `${name} was not dismissed; nothing changed.`;
		}
		case "knowledge":
		case "knowledge.set":
			return formatKnowledge(command, result);
		case "plans":
		case "plan":
		case "plan.create":
		case "plan.step":
			return formatPlan(command, result);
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
			return formatAdmin(command, result);
		case "budget":
		case "budget.set":
		case "repos.switches":
		case "autoReload":
		case "autoReload.set":
		case "creditsFirst":
		case "creditsFirst.set":
			return formatSettings(command, result);
		case "panel.recommend":
		case "panel.apply":
		case "panel.restore":
			return formatPanelPlan(command, result);
		case "repos.set":
			return formatRepoSet(result, command.reviewSwitches !== undefined);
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
			return `Saved ${member.name} (${member._id}): ${member.provider}/${member.modelId}, effort ${member.reasoningEffort ?? "default"}. Review history retained.${member.warnings?.length ? ` Warning: ${member.warnings.join(" ")}` : ""}`;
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
