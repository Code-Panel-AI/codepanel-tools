import { expect, test } from "bun:test";
import { type CodePanelClient, CodePanelError } from "../../client/src/client";
import { AGENT_FEEDBACK_TOOL } from "./agentFeedbackTool";
import type { ToolDef } from "./define";
import { errorResult, FEEDBACK_NUDGE, runTool } from "./run";
import { SERVER_INSTRUCTIONS, toolAnnotations } from "./shared";
import { ALL_TOOLS, withAgentName } from "./tools";

const def = ALL_TOOLS.find((d) => d.name === AGENT_FEEDBACK_TOOL) as ToolDef;

test("the feedback tool is listed, additive, named by the client, and named in the instructions", () => {
	expect(def).toBeDefined();
	expect(toolAnnotations(def)).toMatchObject({ readOnlyHint: false, destructiveHint: false });
	expect(withAgentName(def, { message: "x" }, "claude-code")).toEqual({
		message: "x",
		agent: "claude-code",
	});
	expect(SERVER_INSTRUCTIONS).toContain(AGENT_FEEDBACK_TOOL);
	expect(def.description).toContain("rate_finding");
});

test("the tool sends the report to POST /agent-feedback", async () => {
	const sent: unknown[] = [];
	const client = {
		sendAgentFeedback: async (args: unknown) => {
			sent.push(args);
			return { id: "f1", received: true, note: "Thanks." };
		},
	} as unknown as CodePanelClient;
	const result = await runTool(def, client, {
		message: "hard",
		tool: "get_review",
		agent: "codex",
	});
	expect(result.isError).toBeUndefined();
	expect(sent).toEqual([{ message: "hard", tool: "get_review", agent: "codex" }]);
});

const failing = (name: string, error: Error) =>
	({
		name,
		run: async () => {
			throw error;
		},
	}) as unknown as ToolDef;

test("an unexplained error points at the feedback tool in its text, never its JSON", async () => {
	const error = new CodePanelError(404, "no such pull request", { code: "not_found" });
	const result = await runTool(failing("get_review", error), {} as CodePanelClient, {});
	expect(result.content[0]?.text).toBe(`CodePanel: no such pull request\n\n${FEEDBACK_NUDGE}`);
	expect(JSON.parse(result.content[1]?.text ?? "{}")).toEqual({
		error: "no such pull request",
		code: "not_found",
	});
	// A plain failure without a code gets it too.
	const plain = await runTool(failing("get_review", new Error("boom")), {} as CodePanelClient, {});
	expect(plain.content[0]?.text).toContain(FEEDBACK_NUDGE);
});

test("errors that explain themselves, and the feedback tool's own, carry no nudge", async () => {
	for (const code of [
		"missing_scope",
		"rate_limited",
		"precondition",
		"unauthorized",
		"internal",
	]) {
		expect(errorResult("refused", { code }).content[0]?.text).toBe("CodePanel: refused");
	}
	const own = await runTool(
		failing(
			AGENT_FEEDBACK_TOOL,
			new CodePanelError(400, "message is required", { code: "invalid_input" }),
		),
		{} as CodePanelClient,
		{},
	);
	expect(own.content[0]?.text).toBe("CodePanel: message is required");
});
