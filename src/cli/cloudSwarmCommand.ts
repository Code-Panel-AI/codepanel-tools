/**
 * `codepanel cloud-swarm start|list|get` manages parallel cheap-model cloud
 * swarms (POST /cloud/swarms, GET /cloud/swarms, GET /cloud/swarms/get).
 */

import type { CodePanelClient } from "@codepanel/client/client";
import { formatSpend } from "@codepanel/client/money";
import { noExtra, type Reader } from "./tokens";
import { UsageError } from "./usageError";

export type CloudSwarmCommand =
	| { kind: "cloud-swarm.list"; limit?: number }
	| { kind: "cloud-swarm.get"; swarmId: string }
	| {
			kind: "cloud-swarm.start";
			title: string;
			prompt: string;
			items: Array<{ id: string; input: string }>;
			workerProvider?: string;
			workerModel?: string;
			coordinatorProvider?: string;
			coordinatorModel?: string;
			concurrency?: number;
			maxUsd?: number;
	  };

function parseItemArgs(rawItems: string[]): Array<{ id: string; input: string }> {
	if (rawItems.length === 0) {
		throw new UsageError("cloud-swarm start requires at least one item as id=input");
	}
	return rawItems.map((entry) => {
		const eq = entry.indexOf("=");
		if (eq <= 0) {
			throw new UsageError(`item "${entry}" must be formatted as id=input`);
		}
		return { id: entry.slice(0, eq).trim(), input: entry.slice(eq + 1) };
	});
}

function optionalPositiveFloat(r: Reader, flag: string): number | undefined {
	const raw = r.flag(flag);
	if (raw === undefined) return undefined;
	const num = Number(raw);
	if (!Number.isFinite(num) || num <= 0)
		throw new UsageError(`--${flag} must be a positive number`);
	return num;
}

function optionalPositiveInt(r: Reader, flag: string): number | undefined {
	const raw = r.flag(flag);
	if (raw === undefined) return undefined;
	const num = Number(raw);
	if (!Number.isSafeInteger(num) || num < 1) {
		throw new UsageError(`--${flag} must be a positive integer`);
	}
	return num;
}

export function parseCloudSwarm(rest: string[], r: Reader): CloudSwarmCommand {
	const [sub, ...args] = rest;
	if (!sub || sub === "list") {
		noExtra(args);
		return { kind: "cloud-swarm.list", limit: optionalPositiveInt(r, "limit") };
	}
	if (sub === "get") {
		if (!args[0]) throw new UsageError("cloud-swarm get requires a swarm id");
		noExtra(args.slice(1));
		return { kind: "cloud-swarm.get", swarmId: args[0] };
	}
	if (sub === "start") {
		const title = r.flag("title");
		const prompt = r.flag("prompt");
		if (!title || !prompt) {
			throw new UsageError("cloud-swarm start requires --title and --prompt");
		}
		return {
			kind: "cloud-swarm.start",
			title,
			prompt,
			items: parseItemArgs(args),
			workerProvider: r.flag("worker-provider"),
			workerModel: r.flag("worker-model"),
			coordinatorProvider: r.flag("coordinator-provider"),
			coordinatorModel: r.flag("coordinator-model"),
			concurrency: optionalPositiveInt(r, "concurrency"),
			maxUsd: optionalPositiveFloat(r, "max-usd"),
		};
	}
	throw new UsageError(`unknown cloud-swarm subcommand: ${sub}`);
}

export function executeCloudSwarm(
	command: CloudSwarmCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "cloud-swarm.list") {
		return client.request("GET", "/cloud/swarms", { limit: command.limit });
	}
	if (command.kind === "cloud-swarm.get") {
		return client.request("GET", "/cloud/swarms/get", { swarmId: command.swarmId });
	}
	const { kind: _, ...body } = command;
	return client.request("POST", "/cloud/swarms", body);
}

interface SwarmSummary {
	id: string;
	title: string;
	status: string;
	totalItems: number;
	completedItems: number;
	failedItems: number;
	usd: number;
	maxUsd: number;
	digest: string | null;
}

function summaryLine(s: SwarmSummary): string {
	const counts = `${s.completedItems} ok, ${s.failedItems} failed of ${s.totalItems}`;
	const spend = `${formatSpend(s.usd)} of ${formatSpend(s.maxUsd)}`;
	return `${s.id} ${s.status.padEnd(9)} ${s.title}; ${counts}; ${spend}`;
}

export function formatCloudSwarm(command: CloudSwarmCommand, result: unknown): string {
	if (command.kind === "cloud-swarm.list") {
		const { swarms } = result as { swarms: SwarmSummary[] };
		return swarms.length === 0 ? "No cloud swarms yet." : swarms.map(summaryLine).join("\n");
	}
	const { swarm } = result as { swarm: SwarmSummary };
	const header = summaryLine(swarm);
	return swarm.digest ? `${header}\n\n${swarm.digest}` : header;
}
