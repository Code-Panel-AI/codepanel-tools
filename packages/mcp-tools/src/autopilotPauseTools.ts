/**
 * "Stop everything" (GET and POST /api/v1/autopilot/pause, POST
 * /autopilot/resume): the account's kill switch for the agent app. While
 * paused no task is queued, no run starts and the model proxy takes no
 * call; pausing stops every run in progress and lists them.
 */
import { z } from "zod";
import { RUN_MODES } from "../../client/src/agentLiterals";
import type {
	AccountMode,
	AccountModeChange,
	AgentDayCap,
	AgentDayCapChange,
	AgentsPause,
	AgentsPaused,
	AgentsResumed,
} from "../../client/src/apiTypes";
import { DAY_CAP_RECOVERY, PAUSE_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const pauseView = z.object({
	paused: z.boolean(),
	pausedAt: z.number().nullable().describe("Epoch ms the pause began, or null"),
	via: z.string().nullable().describe("Who paused: app, or the API token's name"),
	reason: z.string().nullable(),
});

const stoppedRun = z.object({ runId: z.string(), taskId: z.string(), title: z.string() });

const dayCapView = z.object({
	dayCapUsd: z
		.number()
		.describe("What every run together may spend through the model proxy in a UTC day"),
	source: z.enum(["default", "set"]),
	defaultUsd: z.number(),
	maxUsd: z.number().describe("The highest it can be set"),
	ticketCapUsd: z
		.number()
		.nullable()
		.describe("What every run of one ticket may spend together; null is no per-ticket cap"),
});

const accountModeView = z.object({
	mode: z.enum(RUN_MODES),
	source: z.enum(["default", "set"]),
});

export const AUTOPILOT_PAUSE_TOOLS = [
	tool({
		name: "get_agents_pause",
		title: "Get agents pause",
		description:
			"Use it when a call is refused with reason agents_paused, or before starting work, to see whether the owner stopped every agent. Returns paused, pausedAt (epoch ms or null), via (app, or the API token's name that paused) and reason. While paused, start_task, the runner's claims and every model call are refused; resume_agents lifts it.",
		input: {},
		output: { ...pauseView.shape },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<AgentsPause>("GET", "/autopilot/pause"),
	}),
	tool({
		name: "pause_agents",
		title: "Pause agents",
		description:
			"Use it to stop every agent on the account at once, when runs are doing harm or spending too fast. Stops each run in progress (its task stays retryable, as stop_run leaves it), and until resume_agents no task is queued, no run starts and no model call is made; queued tasks wait. Pausing again keeps the first pause and stops runs a bound left. Needs tasks:write. Returns { before, after, stopped: { runs: [{ runId, taskId, title }], more } }; more: true means pause again.",
		input: {
			reason: z.string().optional().describe("Why, in a line; shown wherever the pause is read"),
		},
		output: {
			before: pauseView,
			after: pauseView,
			stopped: z.object({ runs: z.array(stoppedRun), more: z.boolean() }),
		},
		writes: true,
		idempotent: true,
		recover: PAUSE_RECOVERY,
		run: (c, a) => c.request<AgentsPaused>("POST", "/autopilot/pause", a),
	}),
	tool({
		name: "get_agent_day_cap",
		title: "Get agent day cap",
		description:
			"Use it when a model call is refused with day_cap, or a rule's event is skipped because the account's day cap is spent, to read the cap. Also when one is refused with ticket_cap. Returns dayCapUsd (what every run together may spend through the model proxy in a UTC day, on credits and own keys alike), source (default|set), defaultUsd, maxUsd and ticketCapUsd (what every run of one ticket may spend together, over any number of days; null for none). get_inbox's stats.spentTodayUsd is today's spend against it.",
		input: {},
		output: { ...dayCapView.shape },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<AgentDayCap>("GET", "/autopilot/day-cap"),
	}),
	tool({
		name: "set_agent_day_cap",
		title: "Set agent day cap",
		description:
			"Use it to raise or lower what the account's agents may spend in a UTC day, or on one ticket, only when the owner asked for that amount. usd: dollars a day, more than 0 and at most maxUsd, or null for the default; ticketUsd: dollars per ticket (a task's ticket, over all its runs), or null for none; pass one or both. Applies to the next model call; spend already made stays. Needs the budget:write scope, which no other scope implies. Returns { before, after }, each as the day_cap setting reads.",
		input: {
			usd: z
				.number()
				.positive()
				.nullable()
				.optional()
				.describe("Dollars a day, or null for the default"),
			ticketUsd: z
				.number()
				.positive()
				.nullable()
				.optional()
				.describe("Dollars per ticket over all its runs, or null for none"),
		},
		output: { before: dayCapView, after: dayCapView },
		writes: true,
		idempotent: true,
		recover: DAY_CAP_RECOVERY,
		run: (c, a) => c.request<AgentDayCapChange>("POST", "/autopilot/day-cap", a),
	}),
	tool({
		name: "resume_agents",
		title: "Resume agents",
		description:
			"Use it to undo pause_agents, only when the owner wants agents running again. Lifts the pause: queued tasks are claimed again and model calls are taken; runs the pause stopped stay stopped (start_task to run that work again). Needs agents:write. Returns { before, after }; before.paused false means nothing was paused.",
		input: {},
		output: { before: pauseView, after: pauseView },
		writes: true,
		idempotent: true,
		recover: PAUSE_RECOVERY,
		run: (c) => c.request<AgentsResumed>("POST", "/autopilot/resume", {}),
	}),
	tool({
		name: "get_account_mode",
		title: "Get account permission mode",
		description:
			"Use it to read the account's current permission mode (ask, auto, autopilot, or full_access) and whether it is the default or explicitly set by the owner. Needs the read scope. Returns { mode, source }.",
		input: {},
		output: { ...accountModeView.shape },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<AccountMode>("GET", "/autopilot/mode"),
	}),
	tool({
		name: "set_account_mode",
		title: "Set account permission mode",
		description:
			"Use it to set the account's permission mode (ask, auto, autopilot, or full_access), only when the owner explicitly asks for it. New runs start in it, and cloud runs in progress take it at once; each run is narrowed by its coding agent's mode ceiling. Needs the owner-confirmed agents:write scope. Returns { before, after }, each as the account_mode setting reads, and runs: each cloud run in progress it was sent to ({ runId, mode, status }: status applied when its loop took it, refused when its loop is not running, unknown when it did not answer; set the mode again to retry).",
		input: {
			mode: z.enum(RUN_MODES).describe("Permission mode: ask, auto, autopilot, or full_access"),
		},
		output: {
			before: accountModeView,
			after: accountModeView,
			runs: z.array(
				z.object({
					runId: z.string(),
					mode: z.enum(RUN_MODES),
					status: z.enum(["applied", "refused", "unknown"]),
				}),
			),
		},
		writes: true,
		idempotent: true,
		recover: PAUSE_RECOVERY,
		run: (c, a) => c.request<AccountModeChange>("POST", "/autopilot/mode", a),
	}),
];
