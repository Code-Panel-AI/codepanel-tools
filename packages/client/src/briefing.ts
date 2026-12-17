import type { Inbox } from "./apiTypes";

type Tasks = NonNullable<Inbox["briefing"]>["tasks"];
type Row = Tasks[number]["attempts"][number];

export function agentLabel(row: Row) {
	return row.reporter ? `Reported by ${row.reporter}` : (row.agentName ?? row.model);
}

export function productionUrl(row: Row) {
	const report = row.pull?.production;
	return (
		report &&
		`https://github.com/${row.repo}/actions/runs/${report.runId}/attempts/${report.attempt}`
	);
}

export function productionLabel(row: Row) {
	switch (row.pull?.production?.result) {
		case "verified":
			return "Live verification passed";
		case "deployed":
			return "Deployed · verification unknown";
		case "failed":
			return "Production workflow failed";
		default:
			return "Deployment unknown";
	}
}

// A task can have many attempts and multiple tasks can refer to one PR.
// Spend includes retries, but count each linked PR only once.
export function summarizeBriefing(tasks: Tasks) {
	const agents = new Map<string, { name: string; usd: number; attempts: number }>();
	const pulls = new Map<string, NonNullable<Row["pull"]>>();
	let interruptions = 0;
	let usd = 0;
	let recovered = 0;
	for (const task of tasks) {
		if (task.attempts[0]?.checksPassed && task.attempts.some((r) => r.checksPassed === false))
			recovered++;
		for (const row of task.attempts) {
			const key = row.reporter ? "report:" + row.reporter : (row.agentId ?? "model:" + row.model);
			const agent = agents.get(key) ?? { name: agentLabel(row), usd: 0, attempts: 0 };
			agent.attempts++;
			agent.usd += row.usd;
			agents.set(key, agent);
			usd += row.usd;
			interruptions += row.ownerInterrupts ?? 0;
			if (row.pull && row.prNumber) {
				const ref = row.repo + "#" + row.prNumber;
				const previous = pulls.get(ref);
				if (
					!previous ||
					row.pull.updatedAt > previous.updatedAt ||
					(row.pull.updatedAt === previous.updatedAt &&
						(row.pull.production?.reportedAt ?? 0) > (previous.production?.reportedAt ?? 0))
				)
					pulls.set(ref, row.pull);
			}
		}
	}
	const merged = [...pulls.values()].filter((p) => p.state === "merged");
	const verified = merged.filter((p) => p.production?.result === "verified").length;
	const failed = merged.filter((p) => p.production?.result === "failed").length;
	return {
		merged: merged.length,
		verified,
		failed,
		usd,
		interruptions,
		recovered,
		perMerge: merged.length ? usd / merged.length : null,
		perVerified: verified ? usd / verified : null,
		agents: [...agents].map(([id, a]) => ({ id, ...a })).sort((a, b) => b.usd - a.usd),
	};
}
