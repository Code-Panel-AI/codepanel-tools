/**
 * The account's local runners (GET /api/v1/tasks/runners), one per machine:
 * whether each is checking in and which repositories it has a checkout
 * for, so an agent can tell before starting a task whether one will claim it.
 */
import { z } from "zod";
import type { RunnerList } from "../../client/src/apiTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const runner = z.object({
	runnerId: z.string().nullable().describe("Null for a runner from before runner ids"),
	name: z.string().nullable().describe("The machine's host name"),
	state: z.enum(["online", "offline", "unknown"]),
	lastSeenAt: z.number().nullable(),
	registeredAt: z.number(),
	heartbeatMs: z.number().nullable(),
	checkouts: z
		.array(z.string())
		.nullable()
		.describe("owner/name of each checkout it claims tasks for"),
});

export const RUNNER_TOOLS = [
	tool({
		name: "list_runners",
		title: "List runners",
		description:
			"Use it before start_task, or when a queued task does not start, to see which machines can work it. Lists the account's local runners, one per machine, most recently heard first: runnerId, name (the host name), state (online while it checks in, offline after 3 missed beats, unknown for a runner from before heartbeats), lastSeenAt, and checkouts (the repositories it claims tasks for). A queued task starts on a runner that is online with a checkout of its repository; with none, connect one in the desktop app's Settings → Runners. online counts the runners online now.",
		input: {},
		output: { runners: z.array(runner), online: z.number() },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<RunnerList>("GET", "/tasks/runners"),
	}),
];
