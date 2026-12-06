/**
 * What a compact task keeps of routing (apps/api taskRoute.ts), the routed
 * model and why, and of landing (apps/api reviews/landing.ts). A task an
 * agent or team was named for has no route; one with land off, no landing.
 */

type Routed = { routedModel?: string; routeReason?: string | null; landing?: unknown };

export function routeOf<T extends object>(task: T & Routed): Routed {
	return {
		...(task.routedModel
			? { routedModel: task.routedModel, routeReason: task.routeReason ?? null }
			: {}),
		...(task.landing ? { landing: task.landing } : {}),
	};
}
