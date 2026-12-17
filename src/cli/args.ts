/**
 * CLI argument parsing: argv in, a typed command out. Pure, so every command
 * shape is tested without a network. Each group of commands has its own
 * parser (setupArgs, reviewArgs, feedbackArgs, learningArgs); this file
 * routes to them.
 */
import { parseAdmin } from "./adminArgs";
import { parseAgents } from "./agentsCommand";
import { parseArtifact, parseArtifacts, parseGovernance, parseHealth } from "./artifactsCommand";
import { parseAutopilot } from "./autopilotCommand";
import { parseCloudSwarm } from "./cloudSwarmCommand";
import type { Command } from "./command";
import { parseConnections } from "./connectionsCommand";
import { parseDecide, parseDecision, parseDecisions } from "./decisionCommand";
import { parseDefaults } from "./defaultsCommand";
import { parseDevices } from "./devicesCommand";
import { parseDoctor } from "./doctorCommand";
import { parseEnvironment } from "./environmentCommand";
import { parseEscapes } from "./escapesCommand";
import { parseEvents, parseTaskReport } from "./eventsCommand";
import { parseAsk, parseFeedback } from "./feedbackArgs";
import { parseSwarms } from "./fleetCommand";
import { parseGateway } from "./gatewayCommand";
import { parseHandoff } from "./handoffArgs";
import { parseInbox, parseTickets } from "./inboxCommand";
import { parseRepoCommand } from "./learningArgs";
import { parseLocalModels } from "./localModelsCommand";
import { parseMachines } from "./machinesCommand";
import { parseOutcomes } from "./outcomesCommand";
import { parsePlan, parsePlans } from "./planCommand";
import { parsePolicy } from "./policyCommand";
import { parsePrecisionAudit } from "./precisionAuditCommand";
import { parsePeers, parsePresence } from "./presenceCommand";
import { parseQuality } from "./qualityCommand";
import { parseRecords } from "./recordsCommand";
import {
	parseFindings,
	parseRequest,
	parseReview,
	parseRoundList,
	parseRounds,
} from "./reviewArgs";
import { parseRoute } from "./routeCommand";
import { parseRules } from "./rulesCommand";
import { parseRun, parseTasks } from "./runCommand";
import { parseRunners } from "./runnersCommand";
import { parseReviews, parseSession, parseSessions } from "./sessionCommand";
import {
	parseAutoReload,
	parseBudget,
	parseCreditsFirst,
	parseCreditsLow,
} from "./settingsCommand";
import { parsePanel, parseRepos } from "./setupArgs";
import { parseSetup } from "./setupCommand";
import { parseTask } from "./taskCommand";
import { parseKeyOrder, parseTeams } from "./teamsCommand";
import { noExtra, prArg, Reader, repoArg, tokenize } from "./tokens";
import { UsageError } from "./usageError";
import { parseWorkloadIdentity } from "./workloadIdentityCommand";

export type { Command } from "./command";
export { UsageError } from "./usageError";

export interface Parsed {
	command: Command;
	json: boolean;
}

function parsePrCommand(group: string, rest: string[], r: Reader): Command {
	const { repo, pr, rest: more } = prArg(rest);
	if (group === "handoff") return parseHandoff(repo, pr, more, r);
	return group === "ask" ? parseAsk(repo, pr, more, r) : parseFeedback(repo, pr, more, r);
}

function parseCommand(positionals: string[], r: Reader): Command {
	const [group, ...rest] = positionals;
	switch (group) {
		case undefined:
		case "help":
			return { kind: "help" };
		case "keys":
			if (rest[0] === "order") return parseKeyOrder(rest.slice(1), r);
			noExtra(rest);
			return { kind: group };
		case "models":
			noExtra(rest);
			return r.bool("low-cost") ? { kind: group, lowCost: true } : { kind: group };
		case "whoami":
		case "billing":
		case "notifications":
		case "logout":
			noExtra(rest);
			return { kind: group };
		case "login":
			noExtra(rest);
			return {
				kind: "login",
				url: r.flag("url"),
				scopes: r.flag("scopes"),
				for: r.flag("for"),
				name: r.flag("name"),
				allowFewerScopes: r.bool("allow-fewer-scopes"),
			};
		case "doctor":
			return parseDoctor(rest, r);
		case "repos":
			return parseRepos(rest[0], rest.slice(1), r);
		case "panel":
			return parsePanel(rest, r);
		case "review":
			return parseReview(rest, r);
		case "request":
			return parseRequest(rest, r);
		case "round":
			if (!rest[0]) throw new UsageError("expected a round id");
			noExtra(rest.slice(1));
			return { kind: "round", id: rest[0], outputs: r.bool("outputs") };
		case "findings":
			return parseFindings(rest, r);
		case "feedback":
		case "ask":
		case "handoff":
			return parsePrCommand(group, rest, r);
		case "rounds":
			return rest.length === 0 ? parseRoundList(rest, r) : parseRounds(rest);
		case "spend":
		case "optimize":
			noExtra(rest.slice(1));
			return { kind: group, repo: repoArg(rest[0]) };
		case "quality":
			noExtra(rest.slice(1));
			return parseQuality(rest, r);
		case "precision-audit":
			noExtra(rest.slice(1));
			return parsePrecisionAudit(rest, r);
		case "escapes":
			return parseEscapes(rest, r);
		case "outcomes":
			return parseOutcomes(rest, r);
		case "decide":
			return parseDecide(rest, r);
		case "decisions":
			return parseDecisions(rest, r);
		case "decision":
			return parseDecision(rest, r);
		case "presence":
			return parsePresence(rest, r);
		case "projects":
			noExtra(rest);
			return { kind: "presence", projects: true };
		case "peers":
			return parsePeers(rest, r);
		case "reviews":
			return parseReviews(rest, r);
		case "sessions":
			return parseSessions(rest, r);
		case "session":
			return parseSession(rest, r);
		case "task":
			return rest[0] === "report" ? parseTaskReport(rest.slice(1), r) : parseTask(rest, r);
		case "events":
			return parseEvents(rest, r);
		case "tasks":
			return parseTasks(rest, r);
		case "run":
			return parseRun(rest, r);
		case "tickets":
			return parseTickets(rest, r);
		case "inbox":
			return parseInbox(rest, r);
		case "swarms":
			return parseSwarms(rest, r);
		case "cloud-swarm":
			return parseCloudSwarm(rest, r);
		case "agents":
			return parseAgents(rest, r);
		case "teams":
			return parseTeams(rest, r);
		case "records":
			return parseRecords(rest, r);
		case "route":
			return parseRoute(rest);
		case "local-models":
			return parseLocalModels(rest, r);
		case "runners":
			return parseRunners(rest);
		case "machines":
			return parseMachines(rest);
		case "devices":
			return parseDevices(rest, r);
		case "workload-identity":
			return parseWorkloadIdentity(rest, r);
		case "gateway":
			return parseGateway(rest, r);
		case "setup":
			return parseSetup(rest, r);
		case "autopilot":
			return parseAutopilot(rest, r);
		case "defaults":
			return parseDefaults(rest, r);
		case "rules":
			return parseRules(rest, r);
		case "env":
			return parseEnvironment(rest, r);
		case "connections":
			return parseConnections(rest, r);
		case "budget":
			// `budget set` rejects its own extras with a clearer message.
			noExtra(rest[0] === "set" ? [] : rest.slice(1));
			return parseBudget(rest, r);
		case "admin":
			return parseAdmin(rest, r);
		case "auto-reload":
			return parseAutoReload(rest, r);
		case "credits-first":
			return parseCreditsFirst(rest);
		case "credits-low":
			return parseCreditsLow(rest);
		case "plans":
			return parsePlans(rest, r);
		case "plan":
			return parsePlan(rest, r);
		case "policy":
			return parsePolicy(rest, r);
		case "sharing":
			noExtra(rest.slice(1));
			return { kind: "sharing", source: rest[0] };
		case "conversation":
			noExtra(rest.slice(1));
			return { kind: "conversation", source: rest[0] };
		case "artifacts":
			return parseArtifacts(rest, r);
		case "artifact":
			return parseArtifact(rest, r);
		case "governance":
			return parseGovernance(rest);
		case "health":
			return parseHealth(rest);
		default:
			return parseRepoCommand(group, rest, r);
	}
}

export function parseArgs(argv: string[]): Parsed {
	const tokens = tokenize(argv);
	const reader = new Reader(tokens);
	if (reader.bool("help")) return { command: { kind: "help" }, json: false };
	const command = parseCommand(tokens.positionals, reader);
	reader.done();
	return { command, json: tokens.flags.get("json") === true };
}

export { USAGE } from "./usage";
