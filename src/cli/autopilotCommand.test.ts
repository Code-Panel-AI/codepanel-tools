import { describe, expect, test } from "bun:test";
import { formatAutopilot, parseAutopilot } from "./autopilotCommand";

const noFlags = { flag: () => undefined };

describe("codepanel autopilot day-cap", () => {
	test("reads with no amount, sets one, or goes back to the default", () => {
		expect(parseAutopilot(["day-cap"], noFlags)).toEqual({ kind: "autopilot.dayCap" });
		expect(parseAutopilot(["day-cap", "50"], noFlags)).toEqual({
			kind: "autopilot.dayCap.set",
			usd: 50,
		});
		expect(parseAutopilot(["day-cap", "default"], noFlags)).toEqual({
			kind: "autopilot.dayCap.set",
			usd: null,
		});
		expect(() => parseAutopilot(["day-cap", "0"], noFlags)).toThrow("positive amount");
		expect(() => parseAutopilot(["day-cap", "50", "60"], noFlags)).toThrow();
	});

	test("says the cap, where it came from, and the change", () => {
		const state = {
			dayCapUsd: 25,
			source: "default" as const,
			defaultUsd: 25,
			maxUsd: 1000,
			ticketCapUsd: null,
		};
		expect(formatAutopilot({ kind: "autopilot.dayCap" }, state)).toBe(
			"Agents may spend $25.00 a UTC day through the model proxy (the default), and no per-ticket cap; at most $1000.00.",
		);
		const after = { ...state, dayCapUsd: 60, source: "set" as const };
		expect(
			formatAutopilot({ kind: "autopilot.dayCap.set", usd: 60 }, { before: state, after }),
		).toBe(
			"Day cap: $25.00 -> $60.00. Agents may spend $60.00 a UTC day through the model proxy, and no per-ticket cap; at most $1000.00.",
		);
		const capped = { ...after, ticketCapUsd: 5 };
		expect(
			formatAutopilot(
				{ kind: "autopilot.ticketCap.set", ticketUsd: 5 },
				{ before: after, after: capped },
			),
		).toBe(
			"Per-ticket cap: none -> $5.00. Agents may spend $60.00 a UTC day through the model proxy, and $5.00 per ticket over all its runs; at most $1000.00.",
		);
	});

	test("ticket-cap reads, sets an amount, or turns the per-ticket cap off", () => {
		expect(parseAutopilot(["ticket-cap"], noFlags)).toEqual({ kind: "autopilot.dayCap" });
		expect(parseAutopilot(["ticket-cap", "5"], noFlags)).toEqual({
			kind: "autopilot.ticketCap.set",
			ticketUsd: 5,
		});
		expect(parseAutopilot(["ticket-cap", "off"], noFlags)).toEqual({
			kind: "autopilot.ticketCap.set",
			ticketUsd: null,
		});
		expect(() => parseAutopilot(["ticket-cap", "-1"], noFlags)).toThrow();
	});
});

describe("codepanel autopilot mode", () => {
	test("reads, sets a valid mode, and rejects unknown modes", () => {
		expect(parseAutopilot(["mode"], noFlags)).toEqual({ kind: "autopilot.mode" });
		expect(parseAutopilot(["mode", "full_access"], noFlags)).toEqual({
			kind: "autopilot.mode.set",
			mode: "full_access",
		});
		expect(() => parseAutopilot(["mode", "root"], noFlags)).toThrow("mode must be one of");
		expect(() => parseAutopilot(["mode", "auto", "extra"], noFlags)).toThrow();
	});

	test("formats read and change output", () => {
		expect(formatAutopilot({ kind: "autopilot.mode" }, { mode: "auto", source: "default" })).toBe(
			"Account permission mode: auto (the default).",
		);
		expect(
			formatAutopilot(
				{ kind: "autopilot.mode.set", mode: "autopilot" },
				{
					before: { mode: "auto", source: "default" },
					after: { mode: "autopilot", source: "set" },
				},
			),
		).toBe("Account permission mode: auto -> autopilot.");
	});
});
