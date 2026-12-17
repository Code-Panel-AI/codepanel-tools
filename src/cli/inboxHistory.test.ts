import { expect, test } from "bun:test";
import { parseArgs } from "./args";

test("Inbox paging preserves each cursor and never treats a history read as a write", () => {
	const read = (...args: string[]) => parseArgs(["inbox", ...args]).command;
	const history = ["--activity-cursor", " 1234.history ", "--since", "0"];
	const page = read("--cursor", "decisions", ...history);
	expect(page).toMatchObject({
		kind: "inbox",
		activitySince: 0,
		activityCursor: "1234.history",
		cursor: "decisions",
	});
	expect(() => read("--activity-cursor", "1234.history")).toThrow();
	expect(() => read("--activity-cursor= ", "--since", "0")).toThrow();
	expect(() => read("--wait", ...history)).toThrow();
	expect(() => read("dismiss", "run", ...history)).toThrow();
	expect(() => read("answer", "allow", "run:request", ...history)).toThrow();
});
