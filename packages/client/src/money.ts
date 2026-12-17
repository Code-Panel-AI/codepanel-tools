/**
 * Spend as the CLI and the app show it, shared so a run that cost a third of
 * a cent reads the same in `codepanel task get`, the inbox stats and the
 * desktop app, never "$0.00". Pure; src/lib/utils.ts re-exports it.
 */

const SMALLEST_SHOWN_USD = 0.01;

const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Spend at a glance: "$0", "<$0.01", "$1.24". */
export function formatSpend(amount: number): string {
	if (amount === 0) return "$0";
	if (amount > 0 && amount < SMALLEST_SHOWN_USD) return "<$0.01";
	return DOLLARS.format(amount);
}

/** Task accounting needs the precision of a micro-dollar, especially on short cloud runs. */
const TASK_USD = new Intl.NumberFormat("en-US", {
	style: "currency",
	currency: "USD",
	maximumFractionDigits: 6,
});

export function taskUsd(usd: number): string {
	return usd > 0 && usd < 0.000001 ? "<$0.000001" : TASK_USD.format(usd);
}

export function machineDebit(micros: number): string {
	return taskUsd(micros / 1_000_000);
}

/** Keep the sign in the label so even a fraction of a cent owed is visible. */
export function creditFigure(usd: number | undefined) {
	return {
		owed: usd != null && usd < 0,
		amount: usd == null ? undefined : formatSpend(Math.abs(usd)),
	};
}
