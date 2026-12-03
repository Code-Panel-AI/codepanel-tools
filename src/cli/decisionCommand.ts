/**
 * Decision Maker CLI commands:
 * - `codepanel decide <owner/name> <question...> [--depth auto|fast|panel] [--reversibility easy|moderate|hard] [--file path] [--option text] [--context text]`
 * - `codepanel decisions [owner/name] [--status pending|decided|escalated|overridden|failed]`
 * - `codepanel decision get <id>`
 * - `codepanel decision override <id> <decision...> [--reason text] [--learn]`
 */
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra, repoArg } from "./tokens";
import { UsageError } from "./usageError";

export type DecisionCommand =
	| {
			kind: "decision.ask";
			repo: string;
			question: string;
			options?: string[];
			files?: string[];
			context?: string;
			depth?: "auto" | "fast" | "panel";
			reversibility?: "easy" | "moderate" | "hard";
			agent?: string;
	  }
	| {
			kind: "decision.list";
			repo?: string;
			status?: string;
	  }
	| {
			kind: "decision.get";
			id: string;
	  }
	| {
			kind: "decision.override";
			id: string;
			decision: string;
			reason?: string;
			promoteToLearning?: boolean;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
	bool(name: string): boolean;
}

const DEPTHS = new Set(["auto", "fast", "panel"]);
const REVERSIBILITIES = new Set(["easy", "moderate", "hard"]);

export function parseDecide(positionals: string[], r: FlagReader): DecisionCommand {
	const [repo, ...words] = positionals;
	const checked = repoArg(repo);
	const question = words.join(" ").trim();
	if (!question) throw new UsageError("expected a question after owner/name");
	const depth = r.flag("depth");
	if (depth !== undefined && !DEPTHS.has(depth)) {
		throw new UsageError("--depth must be auto, fast, or panel");
	}
	const reversibility = r.flag("reversibility");
	if (reversibility !== undefined && !REVERSIBILITIES.has(reversibility)) {
		throw new UsageError("--reversibility must be easy, moderate, or hard");
	}
	const file = r.flag("file");
	const option = r.flag("option");
	return {
		kind: "decision.ask",
		repo: checked,
		question,
		...(file
			? {
					files: file
						.split(",")
						.map((s) => s.trim())
						.filter(Boolean),
				}
			: {}),
		...(option
			? {
					options: option
						.split("|")
						.map((s) => s.trim())
						.filter(Boolean),
				}
			: {}),
		context: r.flag("context"),
		depth: depth as "auto" | "fast" | "panel" | undefined,
		reversibility: reversibility as "easy" | "moderate" | "hard" | undefined,
		agent: r.flag("agent"),
	};
}

export function parseDecisions(positionals: string[], r: FlagReader): DecisionCommand {
	const [first, ...rest] = positionals;
	noExtra(rest);
	return {
		kind: "decision.list",
		repo: first ? repoArg(first) : undefined,
		status: r.flag("status"),
	};
}

export function parseDecision(positionals: string[], r: FlagReader): DecisionCommand {
	const [sub, id, ...rest] = positionals;
	if (sub === "get") {
		if (!id) throw new UsageError("expected a decision id");
		noExtra(rest);
		return { kind: "decision.get", id };
	}
	if (sub === "override") {
		if (!id) throw new UsageError("expected a decision id");
		const decision = rest.join(" ").trim();
		if (!decision) throw new UsageError("expected the override decision text");
		return {
			kind: "decision.override",
			id,
			decision,
			reason: r.flag("reason"),
			promoteToLearning: r.bool("learn"),
		};
	}
	throw new UsageError("expected: decision get <id> | decision override <id> <decision>");
}

export function executeDecision(
	command: DecisionCommand,
	client: CodePanelClient,
): Promise<unknown> {
	switch (command.kind) {
		case "decision.ask": {
			const { kind: _, ...args } = command;
			return client.request("POST", "/decisions/ask", {
				...args,
				agent: args.agent ?? process.env.CODEPANEL_AGENT,
			});
		}
		case "decision.list":
			return client.request("GET", "/decisions", {
				repo: command.repo,
				status: command.status,
			});
		case "decision.get":
			return client.request("GET", "/decisions/get", { id: command.id });
		case "decision.override":
			return client.request("POST", "/decisions/override", {
				id: command.id,
				decision: command.decision,
				reason: command.reason,
				promoteToLearning: command.promoteToLearning,
			});
	}
}

interface DecisionSummary {
	id: string;
	ref: string;
	repo: string;
	status: string;
	nextAction: string;
	question: string;
	decision: string | null;
	rationale: string | null;
	confidence: string | null;
	reversibility: string | null;
	decidedBy?: { tier: string | null; models: string[] };
	escalationReason?: string | null;
}

function formatOne(d: DecisionSummary): string {
	const tier = d.decidedBy?.tier ?? "pending";
	const meta = [d.status, tier, d.confidence, d.reversibility].filter(Boolean).join(" · ");
	const lines = [`${d.ref} (${d.repo}) [${meta}]`, `Question: ${d.question}`];
	if (d.decision) lines.push(`Decision: ${d.decision}`);
	if (d.rationale) lines.push(`Rationale: ${d.rationale}`);
	if (d.escalationReason) lines.push(`Escalation: ${d.escalationReason}`);
	lines.push(`Next: ${d.nextAction} (id: ${d.id})`);
	return lines.join("\n");
}

export function formatDecision(command: DecisionCommand, result: unknown): string {
	if (command.kind === "decision.list") {
		const { decisions } = result as { decisions: DecisionSummary[] };
		if (decisions.length === 0) return "No decisions found.";
		return decisions
			.map((d) => `${d.ref} [${d.status}] ${d.repo}: ${d.question} -> ${d.decision ?? "(pending)"}`)
			.join("\n");
	}
	return formatOne(result as DecisionSummary);
}
