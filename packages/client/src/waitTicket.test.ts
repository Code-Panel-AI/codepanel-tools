import { expect, test } from "bun:test";
import type { Ticket } from "./apiTypes";
import { waitForTicket } from "./waitTicket";

const OPEN: Ticket = {
	id: "t1",
	kind: "ticket",
	state: "open",
	resolution: null,
	question: "Drop it?",
	details: null,
	choices: ["Drop it", "Keep it"],
	suggested: null,
	suggestedChoice: null,
	repo: null,
	openedBy: "agent",
	openedVia: "agent",
	answer: null,
	answeredBy: null,
	assignee: "person",
	claimedBy: null,
	claimedUntil: null,
	escalation: null,
	escalatedBy: null,
	links: {
		sessionId: null,
		runId: null,
		taskId: null,
		interruptId: null,
		prNumber: null,
		decision: null,
	},
	createdAt: 0,
	closedAt: null,
	nextAction: "",
};
const ANSWERED: Ticket = {
	...OPEN,
	state: "closed",
	resolution: "answered",
	answer: "Keep it",
	closedAt: 1,
};

/** A client that answers each read from the list in turn, recording what it was asked. */
function fakeClient(answers: Ticket[]) {
	const calls: { method: string; path: string; input: unknown }[] = [];
	let i = 0;
	const client = {
		request: async <T>(method: string, path: string, input?: unknown) => {
			calls.push({ method, path, input });
			const ticket = answers[Math.min(i++, answers.length - 1)];
			return { ticket } as T;
		},
	};
	return { client, calls };
}

/** A clock that only moves when the wait sleeps. */
function fakeTime() {
	let t = 0;
	const slept: number[] = [];
	return {
		slept,
		now: () => t,
		sleep: async (ms: number) => {
			slept.push(ms);
			t += ms;
		},
	};
}

test("returns the answer once the ticket closes, reading it by id with a growing interval", async () => {
	const { client, calls } = fakeClient([OPEN, OPEN, ANSWERED]);
	const time = fakeTime();
	const result = await waitForTicket(client, { id: "t1", timeoutMs: 60_000, ...time });
	expect(result.status).toBe("closed");
	expect(result.ticket.answer).toBe("Keep it");
	expect(calls).toEqual(
		Array(3).fill({ method: "GET", path: "/tickets/get", input: { id: "t1" } }),
	);
	expect(time.slept).toEqual([2_000, 4_000]);
});

test("times out at the deadline with the ticket still open, the last sleep cut to it", async () => {
	const { client } = fakeClient([OPEN]);
	const time = fakeTime();
	const result = await waitForTicket(client, { id: "t1", timeoutMs: 5_000, ...time });
	expect(result.status).toBe("timeout");
	expect(result.ticket.state).toBe("open");
	expect(time.slept).toEqual([2_000, 3_000]);
});

test("stops at once when the call is cancelled", async () => {
	const { client, calls } = fakeClient([OPEN]);
	const controller = new AbortController();
	const time = fakeTime();
	const result = await waitForTicket(client, {
		id: "t1",
		timeoutMs: 60_000,
		signal: controller.signal,
		now: time.now,
		sleep: async (ms) => {
			await time.sleep(ms);
			controller.abort();
		},
	});
	expect(result.status).toBe("timeout");
	expect(calls).toHaveLength(1);
});
