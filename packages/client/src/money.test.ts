import { expect, test } from "bun:test";
import { creditFigure } from "./money";

test("an unsettled lookup and sub-cent credit debts cannot appear as a zero balance", () => {
	const debt = creditFigure(-0.004);
	const positive = creditFigure(0.004);
	const zero = creditFigure(0);
	expect(debt.owed).toBe(true);
	expect(positive.owed).toBe(false);
	expect(debt.amount).toBe(positive.amount);
	expect(debt.amount).not.toBe(zero.amount);
	expect(creditFigure(undefined).amount).toBeUndefined();
	expect(creditFigure(-1.25).amount).toBe(creditFigure(1.25).amount);
});
