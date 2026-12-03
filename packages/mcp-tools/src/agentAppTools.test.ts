/**
 * The bar every agent app tool meets (addendum 2 on #516), checked on the
 * definitions: a tool added to AGENT_APP_TOOLS without an outputSchema, its
 * hints, a next action per error code, a description saying when to use
 * it, or, for a list or a large read, `detail` and a cursor, fails here.
 * agentAppConformance.backend.test.ts drives the same tools through the
 * MCP SDK's client.
 */
import { describe, expect, test } from "bun:test";
import {
	AGENT_APP_DETAIL_READS,
	AGENT_APP_LISTS,
	AGENT_APP_TOOLS,
	DEFAULT_RESPONSE_BYTES,
} from "./agentAppTools";
import { outputSchema, toolAnnotations } from "./shared";
import { ALL_TOOLS } from "./tools";

const NAMES = AGENT_APP_TOOLS.map((def) => def.name);
const ID_INPUTS = ["taskId", "runId", "agentId", "codingAgentId", "name"];
const SHARED_CODES = ["missing_scope", "unauthorized", "rate_limited", "invalid_input", "internal"];

describe("agent app tools", () => {
	test("are all served, under unique names", () => {
		const served = new Set(ALL_TOOLS.map((def) => def.name));
		expect(NAMES.filter((name) => !served.has(name))).toEqual([]);
		expect(new Set(NAMES).size).toBe(NAMES.length);
		for (const name of [...AGENT_APP_DETAIL_READS, ...Object.keys(DEFAULT_RESPONSE_BYTES)]) {
			expect(NAMES).toContain(name);
		}
	});

	test.each(NAMES)("%s lists an outputSchema and every hint", (name) => {
		const def = AGENT_APP_TOOLS.find((d) => d.name === name);
		if (!def) throw new Error(`${name} is not an agent app tool`);
		expect(outputSchema(def)?.type).toBe("object");
		const hints = toolAnnotations(def);
		expect(typeof hints.readOnlyHint).toBe("boolean");
		expect(typeof hints.idempotentHint).toBe("boolean");
		if (def.writes) expect(typeof hints.destructiveHint).toBe("boolean");
		expect(hints.readOnlyHint).toBe(!def.writes);
	});

	test.each(NAMES)("%s says when to use it and what each error code asks next", (name) => {
		const def = AGENT_APP_TOOLS.find((d) => d.name === name);
		expect(def?.description).toMatch(/^Use it /);
		for (const code of SHARED_CODES) expect(def?.recover?.[code as "internal"]).toBeString();
		// A tool that names something by id or name can miss it; a write can be refused.
		const takesId = Object.keys(def?.input ?? {}).some((key) => ID_INPUTS.includes(key));
		if (takesId) expect(def?.recover?.not_found).toBeString();
		if (def?.writes) expect(def.recover?.precondition).toBeString();
	});

	test("lists page with limit and cursor, and large reads take detail", () => {
		for (const name of AGENT_APP_LISTS) {
			const def = AGENT_APP_TOOLS.find((d) => d.name === name);
			expect(Object.keys(def?.input ?? {})).toEqual(expect.arrayContaining(["limit", "cursor"]));
			expect(Object.keys(def?.output ?? {})).toContain("nextCursor");
		}
		for (const name of AGENT_APP_DETAIL_READS) {
			const def = AGENT_APP_TOOLS.find((d) => d.name === name);
			expect(Object.keys(def?.input ?? {})).toContain("detail");
		}
	});
});
