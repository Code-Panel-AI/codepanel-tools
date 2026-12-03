import { describe, expect, test } from "bun:test";
import { parseArgs } from "./args";

describe("codepanel setup", () => {
	test("runs the live checks, or reads the saved lines with --saved", () => {
		expect(parseArgs(["setup"]).command).toEqual({ kind: "setup", live: true });
		expect(parseArgs(["setup", "--saved"]).command).toEqual({ kind: "setup", live: false });
	});

	test("confirm takes a check id and off; on is the owner's, in the browser", () => {
		expect(parseArgs(["setup", "confirm", "openai.zero_data_retention", "off"]).command).toEqual({
			kind: "setup.confirm",
			check: "openai.zero_data_retention",
			confirmed: false,
		});
		expect(() => parseArgs(["setup", "confirm", "openai.zero_data_retention"])).toThrow();
		expect(() => parseArgs(["setup", "confirm", "openai.zero_data_retention", "on"])).toThrow(
			"browser only",
		);
	});
});
