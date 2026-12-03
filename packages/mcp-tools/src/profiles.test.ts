import { describe, expect, test } from "bun:test";
import { HOSTED_TOOL_NAMES } from "./hosted";
import {
	MCP_PROFILE_ENV,
	REVIEW_PROFILE_TOOLS,
	resolveMcpProfile,
	SETUP_PROFILE_TOOLS,
	toolsForProfile,
} from "./profiles";
import { ALL_TOOLS } from "./tools";

describe("MCP tool profiles", () => {
	test("every tool named in review and setup profiles exists in ALL_TOOLS", () => {
		const known = new Set(ALL_TOOLS.map((d) => d.name));
		for (const name of REVIEW_PROFILE_TOOLS) expect(known.has(name), `missing ${name}`).toBe(true);
		for (const name of SETUP_PROFILE_TOOLS) expect(known.has(name), `missing ${name}`).toBe(true);
	});

	test("review profile dramatically shrinks the registered tool surface", () => {
		const review = toolsForProfile("review");
		const setup = toolsForProfile("setup");
		const all = toolsForProfile("all");
		expect(review.length).toBe(REVIEW_PROFILE_TOOLS.size);
		expect(review.length).toBeLessThan(20);
		expect(setup.length).toBe(SETUP_PROFILE_TOOLS.size);
		expect(all.length).toBe(ALL_TOOLS.length);
		expect(review.map((d) => d.name)).toContain("wait_for_review");
		expect(review.map((d) => d.name)).not.toContain("start_cloud_swarm");
	});

	test("the hosted profile is the hosted connector's set", () => {
		const hosted = toolsForProfile("hosted").map((d) => d.name);
		expect(new Set(hosted)).toEqual(new Set(HOSTED_TOOL_NAMES));
		expect(resolveMcpProfile(["--profile", "hosted"], {})).toBe("hosted");
	});

	test("resolveMcpProfile reads --profile flag, env var, and rejects unknown profiles", () => {
		expect(resolveMcpProfile([], {})).toBe("all");
		expect(resolveMcpProfile(["--profile", "review"], {})).toBe("review");
		expect(resolveMcpProfile(["--profile=setup"], {})).toBe("setup");
		expect(resolveMcpProfile([], { [MCP_PROFILE_ENV]: "review" })).toBe("review");
		expect(resolveMcpProfile(["--profile", "setup"], { [MCP_PROFILE_ENV]: "review" })).toBe(
			"setup",
		);
		expect(() => resolveMcpProfile(["--profile", "unknown"], {})).toThrow("Invalid --profile");
		expect(() => resolveMcpProfile([], { [MCP_PROFILE_ENV]: "nope" })).toThrow(MCP_PROFILE_ENV);
	});
});
