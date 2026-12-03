import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CodePanelClient, LocalReviewArgs, LocalReviewStored } from "@codepanel/client/client";
import { parseArgs, UsageError } from "./args";
import type { GitRunner } from "./localReview";
import { executeLocalSubmit, formatLocalSubmit, parseSubmitted } from "./localSubmit";

const HEAD = "a".repeat(40);
const dir = mkdtempSync(join(tmpdir(), "codepanel-local-submit-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const finding: LocalReviewArgs["findings"][number] = {
	file: "src/a.ts",
	line: 3,
	severity: "warning",
	message: "x is unchecked",
	fixed: true,
};

const checkout: GitRunner = async (args) => {
	const key = args.join(" ");
	if (key === "remote get-url origin") return "https://github.com/alice/app.git\n";
	if (key === "rev-parse HEAD") return `${HEAD}\n`;
	return null;
};

const stored: LocalReviewStored = {
	ok: true,
	headSha: HEAD,
	atHead: true,
	counts: { critical: 0, warning: 1, suggestion: 0 },
	total: 1,
	fixed: 1,
	dropped: 0,
	edited: 0,
	shownOn: "the review payload and the review comment",
};

function fakeClient(calls: LocalReviewArgs[]): CodePanelClient {
	return {
		submitLocalReview: async (args: LocalReviewArgs) => {
			calls.push(args);
			return stored;
		},
	} as unknown as CodePanelClient;
}

function resultFile(name: string, body: unknown): string {
	const path = join(dir, name);
	writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body));
	return path;
}

describe("review --local --submit", () => {
	test("parses with the file, an optional PR, --sha and --agent", () => {
		expect(parseArgs(["review", "--local", "--submit", "out.json"]).command).toEqual({
			kind: "review.local.submit",
			source: "out.json",
		});
		expect(
			parseArgs([
				"review",
				"--local",
				"--submit",
				"-",
				"alice/app#12",
				"--sha",
				HEAD,
				"--agent",
				"codex",
			]).command,
		).toEqual({
			kind: "review.local.submit",
			source: "-",
			repo: "alice/app",
			pr: 12,
			sha: HEAD,
			agent: "codex",
		});
		expect(() => parseArgs(["review", "--local", "--submit", "x", "--sha", "abc"])).toThrow(
			"full 40-character",
		);
		expect(() => parseArgs(["review", "--local", "--submit", "x", "alice/app#0"])).toThrow(
			"positive whole number",
		);
		expect(() => parseArgs(["review", "--local", "--submit="])).toThrow("--submit is required");
		expect(() => parseArgs(["review", "--local", "--submit", "x", "--paths", "a"])).toThrow(
			"--paths does not go with --submit",
		);
		// Without --submit, --sha still does not go with --local.
		expect(() => parseArgs(["review", "--local", "--sha", HEAD])).toThrow(UsageError);
	});

	test("reads the findings, or the verdict and findings, from the file", () => {
		expect(parseSubmitted(JSON.stringify([finding]))).toEqual({ findings: [finding] });
		expect(parseSubmitted(JSON.stringify({ verdict: "ready", findings: [] }))).toEqual({
			verdict: "ready",
			findings: [],
		});
		expect(() => parseSubmitted("not json")).toThrow("is not JSON");
		expect(() => parseSubmitted('{"items": []}')).toThrow("expected JSON");
	});

	test("sends it for HEAD of the origin remote's repository unless told otherwise", async () => {
		const calls: LocalReviewArgs[] = [];
		const source = resultFile("found.json", { verdict: "ready", findings: [finding] });
		const result = await executeLocalSubmit(
			{ kind: "review.local.submit", source, pr: 12, agent: "claude-code" },
			fakeClient(calls),
			{ git: checkout, env: { CODEPANEL_AGENT: "codex" } },
		);
		expect(calls).toEqual([
			{
				repo: "alice/app",
				headSha: HEAD,
				pr: 12,
				agent: "claude-code",
				verdict: "ready",
				findings: [finding],
			},
		]);
		expect(formatLocalSubmit(result)).toBe(
			"Local review of aaaaaaa stored: 1 finding, 1 fixed. Shown on the review payload and the review comment as your claim.",
		);
	});

	test("--sha overrides HEAD, and $CODEPANEL_AGENT names the agent unless empty", async () => {
		const calls: LocalReviewArgs[] = [];
		const source = resultFile("sha.json", []);
		const other = "b".repeat(40);
		const submit = (env: Record<string, string>) =>
			executeLocalSubmit({ kind: "review.local.submit", source, sha: other }, fakeClient(calls), {
				git: checkout,
				env,
			});
		await submit({ CODEPANEL_AGENT: "codex" });
		await submit({ CODEPANEL_AGENT: "" });
		expect(calls.map((c) => [c.headSha, c.agent])).toEqual([
			[other, "codex"],
			[other, undefined],
		]);
	});

	test("outside a checkout, it needs the repository and the sha", async () => {
		const source = resultFile("empty.json", []);
		const nowhere: GitRunner = async () => null;
		await expect(
			executeLocalSubmit({ kind: "review.local.submit", source }, fakeClient([]), {
				git: nowhere,
			}),
		).rejects.toThrow("expected a repository");
		await expect(
			executeLocalSubmit(
				{ kind: "review.local.submit", source, repo: "alice/app" },
				fakeClient([]),
				{ git: nowhere },
			),
		).rejects.toThrow("pass --sha");
	});
});
