import { describe, expect, test } from "bun:test";
import { formatSpend } from "./money";

describe("formatSpend", () => {
	test("a cost under a cent is never shown as $0.00", () => {
		expect(formatSpend(0.0042)).toBe("<$0.01");
		expect(formatSpend(0.0000001)).toBe("<$0.01");
	});

	test("none, cents and dollars", () => {
		expect(formatSpend(0)).toBe("$0");
		expect(formatSpend(0.01)).toBe("$0.01");
		expect(formatSpend(1234.5)).toBe("$1,234.50");
	});

	test("a negative amount keeps its sign rather than reading as a small cost", () => {
		expect(formatSpend(-2)).toBe("-$2.00");
	});
});
