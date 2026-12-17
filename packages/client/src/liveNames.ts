type Named = { agent: string };
const PROJECT_NAMES = 3;

// PostgreSQL C collation sorts UTF-8 by code point. Match it for the
// in-memory path, including names containing supplementary characters.
function compareNames(left: string, right: string) {
	const a = Array.from(left);
	const b = Array.from(right);
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const diff = (a[i]?.codePointAt(0) ?? 0) - (b[i]?.codePointAt(0) ?? 0);
		if (diff) return diff;
	}
	return a.length - b.length;
}

export function agentCounts(peers: readonly Named[]) {
	const counts = new Map<string, number>();
	for (const { agent } of peers) counts.set(agent, (counts.get(agent) ?? 0) + 1);
	return Array.from(counts, ([agent, count]) => ({ agent, count })).sort(
		(a, b) => b.count - a.count || compareNames(a.agent, b.agent),
	);
}

/** Only count returned peers. The account-wide picker uses the population before filters. */
export function agentMix(peers: readonly Named[]) {
	const top = agentCounts(peers).slice(0, PROJECT_NAMES);
	return { top, other: peers.length - top.reduce((n, row) => n + row.count, 0) };
}
