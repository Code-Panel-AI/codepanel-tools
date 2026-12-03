import { expect, test } from "bun:test";
import type { PrecisionAudit } from "@codepanel/client/apiTypes";
import { formatPrecisionAudit } from "./precisionAuditCommand";

const empty: PrecisionAudit = {
	repo: "acme/app",
	target: { precision: 0.7, sample: 150 },
	judged: {
		audited: 0,
		truePositives: 0,
		precision: null,
		interval: null,
		drawn: 0,
		awaitingAudit: 0,
		met: null,
	},
	targeted: [],
	weeks: [],
	week: null,
	items: [],
	missing: 0,
	ratingsCapped: 0,
	truncated: false,
};

test("says nothing is drawn yet before the first job", () => {
	const text = formatPrecisionAudit(empty);
	expect(text).toContain("Target: 70% at the 95% interval's lower bound over the latest 150");
	expect(text).toContain("not judged until 150 are audited");
	expect(text).toContain("Nothing drawn yet");
});

test("lists the week's draw with each finding's review page and verdict", () => {
	const audit: PrecisionAudit = {
		...empty,
		judged: {
			...empty.judged,
			audited: 1,
			truePositives: 1,
			precision: 1,
			interval: { low: 0.207, high: 1 },
			drawn: 2,
			awaitingAudit: 1,
		},
		targeted: [
			{
				bucket: "suggestion/low",
				drawn: 30,
				audited: 10,
				truePositives: 2,
				precision: 0.2,
				interval: { low: 0.057, high: 0.51 },
			},
		],
		week: "2026-W42",
		items: [
			{
				findingId: "f1" as PrecisionAudit["items"][number]["findingId"],
				ref: "F3",
				prNumber: 12,
				sessionId: null,
				kind: "proportional",
				bucket: "warning/high",
				severity: "warning",
				file: "src/a.ts",
				line: 8,
				message: "Missing check",
				verdict: "true_positive",
				verdictSource: "person_up",
				reviewUrl: "https://codepanel.ai/reviews/s1",
			},
		],
	};
	const text = formatPrecisionAudit(audit);
	expect(text).toContain("Judged: 1 audited of 150, precision 100% [21-100%]");
	expect(text).toContain("suggestion/low: 10 of 30 audited, 20% [6-51%]");
	expect(text).toContain("F3 #12 warning/high src/a.ts:8: true positive");
	expect(text).toContain("https://codepanel.ai/reviews/s1");
	const first = audit.items[0];
	if (!first) throw new Error("expected an item");
	const revised = formatPrecisionAudit({ ...audit, items: [{ ...first, severity: "critical" }] });
	expect(revised).toContain("F3 #12 warning/high (now critical) src/a.ts:8");
	expect(formatPrecisionAudit({ ...audit, ratingsCapped: 2 })).toContain(
		"2 drawn findings have too many raters",
	);
});
