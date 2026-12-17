/**
 * `codepanel billing` and the plan line of `codepanel whoami`: the account's
 * plan (Free with no paid subscription or comp), this month's pull requests
 * and the paid plans for sale. The plan changes only in the browser.
 */

import type { BillingState, MePlan } from "@codepanel/client/apiTypes";

import { creditFigure } from "@codepanel/client/money";

/** Wide enough for the dearest plan's price, so the columns line up. */
const PRICE_WIDTH = 11;

const FREE_LINE =
	"Free: the local runner, your own keys and the local review brief. Hosted reviews and cloud agent runs need a paid plan (plan_required).";

function hours(n: number): string {
	return n === 1 ? "1 sandbox hour" : `${n} sandbox hours`;
}

/** The plan in force, in one line. */
export function planLine(
	plan: Pick<MePlan, "id" | "name" | "source" | "sandboxHoursIncluded">,
): string {
	if (plan.id === "free") return FREE_LINE;
	const via = plan.source === "comp" ? " (comp)" : "";
	return `${plan.name}${via}: ${hours(plan.sandboxHoursIncluded)} included a month.`;
}

export function formatWhoamiPlan(plan: MePlan): string {
	const use =
		plan.prsPerMonth > 0
			? ` ${plan.prsThisMonth} of ${plan.prsPerMonth} pull requests reviewed this month.`
			: "";
	const gate = plan.billingOn ? "" : " (this deployment does not gate on plans)";
	return `Plan: ${planLine(plan)}${use}${gate}`;
}

export function formatBilling(state: BillingState): string {
	const lines = [`Plan: ${planLine(state.plan)}`];
	if (state.available) {
		const { owed, amount } = creditFigure(state.creditBalanceUsd);
		const label = owed ? "Credits owed" : "Credit balance before holds";
		lines.push(`${label}: ${amount ?? "Unavailable"}`);
	}
	if (state.subscription) {
		const end = new Date(state.subscription.currentPeriodEnd).toISOString().slice(0, 10);
		lines.push(
			`Subscription: ${state.subscription.status}, ${state.subscription.cancelAtPeriodEnd ? "ends" : "renews"} ${end}.`,
		);
	}
	if (state.plan.id !== "free") {
		lines.push(`Pull requests this month: ${state.prsThisMonth}.`);
		// Sandbox time is counted only where billing is on.
		if (state.available) lines.push(sandboxLine(state.sandbox));
	}
	if (state.available) {
		lines.push("", "Paid plans:");
		for (const p of state.offer.plans) {
			lines.push(
				`  ${p.name.padEnd(6)} ${`$${p.priceUsd}/month`.padEnd(PRICE_WIDTH)} ${p.prsPerMonth.toLocaleString("en-US")} pull requests, ${p.concurrentRounds} rounds at once, ${hours(p.sandboxHoursIncluded)}`,
			);
		}
	}
	lines.push("", state.nextAction);
	return lines.join("\n");
}

/** This month's cloud sandbox hours against the plan, and the overage they cost. */
export function sandboxLine(sandbox: BillingState["sandbox"]): string {
	const over =
		sandbox.overageUsd > 0
			? `; the hours past them cost $${sandbox.overageUsd.toFixed(2)} in credits`
			: "";
	return `Cloud sandbox hours this month: ${sandbox.usedHours} of ${sandbox.includedHours} included${over} ($${sandbox.overageUsdPerHour.toFixed(2)} an hour past them).`;
}
