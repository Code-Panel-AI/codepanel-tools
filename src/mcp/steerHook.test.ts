import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ReviewSnapshot, ReviewStatus } from "@codepanel/client/client";
import { fakeGit } from "./presenceFakes";
import {
	classifyBashCommand,
	evaluatePushGuard,
	FORCE_PUSH_ENV,
	prFromResponse,
	RAW_GH_ENV,
	runSteerHook,
	STEER_ENV,
	type SteerClient,
	type SteerHookDeps,
	type SteerHookInput,
	type SteerHookState,
} from "./steerHook";

const GIT_DIR = "/Users/dev/repo/.git";

function status(patch: Partial<ReviewStatus> = {}): ReviewStatus {
	return {
		found: true,
		sessionId: "s1" as ReviewStatus["sessionId"],
		status: "ready",
		finished: true,
		outcome: "completed",
		headSha: "abc1234567890",
		lastReviewedSha: "abc1234567890",
		sessionHeadSha: "abc1234567890",
		activity: null,
		error: null,
		errorCode: null,
		nextAction: null,
		publishError: null,
		prState: "open",
		refused: null,
		disputes: { pending: 0, countsAt: null, retryAt: null },
		...patch,
	};
}

function review(
	action: NonNullable<NonNullable<ReviewSnapshot["payload"]>["nextAction"]>["action"],
	open = { critical: 0, warning: 0, suggestion: 0 },
	nextRound: "will-run-on-push" | "cap-reached" | "disabled" = "will-run-on-push",
): ReviewSnapshot {
	return {
		found: true,
		status: "complete",
		round: 1,
		rounds: { completed: 1, limit: 5, perPr: false, running: false },
		open,
		gate: {
			level: "warning",
			blocking: action === "fix",
			unanswered: action === "fix" ? ["F1"] : [],
		},
		findings: [],
		payload: {
			schemaVersion: 1,
			round: 1,
			headSha: "abc1234567890",
			inProgress: false,
			counts: { open: open.critical + open.warning + open.suggestion, ...open },
			verdict: action === "fix" ? "blocked" : "ready",
			blockedBy: action === "fix" ? ["F1"] : [],
			verdictReason: null,
			nextRound,
			findings: [],
			disputes: [],
			nextAction: { action, refs: action === "fix" ? ["F1"] : [], reason: "test" },
		},
	} as unknown as ReviewSnapshot;
}

function harness(opts: {
	reviewStatus?: ReviewStatus;
	reviewSnap?: ReviewSnapshot;
	pr?: number;
	env?: Record<string, string>;
	signedIn?: boolean;
}) {
	const files = new Map<string, SteerHookState>();
	const gitDirs: string[] = [];
	const git = fakeGit({
		"rev-parse --absolute-git-dir": `${GIT_DIR}\n`,
		"remote get-url origin": "git@github.com:acme/app.git\n",
		"rev-parse --abbrev-ref HEAD": "feat/demo\n",
		"rev-parse HEAD": "deadbeef1234567890\n",
	});
	const client: SteerClient = {
		listRepos: async () => [{ githubFullName: "Acme/App", isActive: true }] as never,
		getReviewStatus: async () => opts.reviewStatus ?? status(),
		getReview: async () => opts.reviewSnap ?? review("done"),
	};
	const deps: SteerHookDeps = {
		env: opts.env ?? {},
		now: () => 1_000_000,
		git: (dir) => {
			gitDirs.push(dir);
			return git;
		},
		ghPrNumber: async () => opts.pr,
		client: async () => (opts.signedIn === false ? undefined : client),
		readState: async (p) => files.get(p),
		writeState: async (p, s) => void files.set(p, structuredClone(s)),
	};
	return {
		deps,
		gitDirs,
		run: (input: SteerHookInput) => runSteerHook(input, deps),
	};
}

describe("classifyBashCommand", () => {
	test("recognizes git push, gh pr create, and gh pr comment commands", () => {
		expect(classifyBashCommand("git push origin feat/x")).toEqual({
			kind: "git_push",
			prefixes: {},
		});
		expect(classifyBashCommand("git -C /tmp push origin feat/x")).toEqual({
			kind: "git_push",
			prefixes: {},
			chdirs: ["/tmp"],
		});
		expect(classifyBashCommand("command git push origin feat/x")).toEqual({
			kind: "git_push",
			prefixes: {},
		});
		expect(classifyBashCommand(`env ${FORCE_PUSH_ENV}=1 git push origin feat/x`)).toEqual({
			kind: "git_push",
			prefixes: { [FORCE_PUSH_ENV]: "1" },
		});
		expect(classifyBashCommand("git push --dry-run origin feat/x")).toBeNull();
		expect(classifyBashCommand("git status")).toBeNull();
		// Non-push git commands mentioning the word "push" in flags/messages are ignored (F1).
		expect(classifyBashCommand("git log --grep=push")).toBeNull();
		expect(classifyBashCommand('git commit -m "fix push behavior"')).toBeNull();
		expect(classifyBashCommand("gh pr create --fill")).toEqual({
			kind: "gh_pr_create",
			prefixes: {},
		});
		expect(classifyBashCommand('gh pr comment 42 --body "/feedback F1 up fixed"')).toEqual({
			kind: "gh_pr_comment_command",
			prefixes: {},
		});
		expect(classifyBashCommand('gh pr comment 42 --body "/review"')).toEqual({
			kind: "gh_pr_comment_command",
			prefixes: {},
		});
		// Mid-sentence prose or hyphenated slash words are not CodePanel commands (F14, F22).
		expect(
			classifyBashCommand('gh pr comment 42 --body "please /review the auth module"'),
		).toBeNull();
		expect(
			classifyBashCommand('gh pr comment 42 --body "see /review-notes and /feedback-loop"'),
		).toBeNull();
		expect(classifyBashCommand('gh pr comment 42 --body "LGTM!"')).toBeNull();
	});

	test("captures escape hatches only as leading env prefixes, never inside quoted bodies", () => {
		expect(classifyBashCommand(`${FORCE_PUSH_ENV}=1 git push origin feat/x`)?.prefixes).toEqual({
			[FORCE_PUSH_ENV]: "1",
		});
		expect(
			classifyBashCommand(`gh pr comment 42 --body "/feedback F1 up fixed ${RAW_GH_ENV}=1"`)
				?.prefixes,
		).toEqual({});
	});

	test("extracts PR repo and number from gh pr create output", () => {
		expect(prFromResponse({ stdout: "https://github.com/acme/app/pull/42\n" })).toEqual({
			repo: "acme/app",
			pr: 42,
		});
	});
});

describe("evaluatePushGuard", () => {
	test("blocks push while a round is running, disputes are settling, PR is green, or suggestions-only", () => {
		const running = evaluatePushGuard(42, status({ finished: false, outcome: null }), null);
		expect(running?.kind).toBe("deny");
		expect(running && "reason" in running ? running.reason : "").toContain("wait_for_review");

		const disputing = evaluatePushGuard(
			42,
			status({ disputes: { pending: 2, countsAt: 60_000, retryAt: 20_000 } }),
			review("wait"),
		);
		expect(disputing?.kind).toBe("deny");
		expect(disputing && "reason" in disputing ? disputing.reason : "").toContain("dispute");

		const green = evaluatePushGuard(42, status(), review("done"));
		expect(green?.kind).toBe("deny");
		expect(green && "reason" in green ? green.reason : "").toContain("already green");

		const suggestions = evaluatePushGuard(
			42,
			status(),
			review("rate", { critical: 0, warning: 0, suggestion: 2 }),
		);
		expect(suggestions?.kind).toBe("deny");
		expect(suggestions && "reason" in suggestions ? suggestions.reason : "").toContain(
			"rate_finding",
		);
	});

	test("allows push when blocking findings need a fix or PR is merged", () => {
		expect(
			evaluatePushGuard(42, status(), review("fix", { critical: 0, warning: 1, suggestion: 0 })),
		).toBeUndefined();
		expect(evaluatePushGuard(42, status({ prState: "merged" }), review("done"))).toBeUndefined();
	});
});

describe("runSteerHook end-to-end", () => {
	test("PreToolUse blocks git push on a green PR unless CODEPANEL_FORCE_PUSH=1 is set", async () => {
		const h = harness({ pr: 42, reviewStatus: status(), reviewSnap: review("done") });
		const blocked = await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "git push origin feat/demo" },
		});
		expect(blocked?.kind).toBe("deny");
		expect(blocked && "reason" in blocked ? blocked.reason : "").toContain(FORCE_PUSH_ENV);

		// Inline escape hatch (including via `env`) lets the push through (F19).
		const escaped = await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: `env ${FORCE_PUSH_ENV}=1 git push origin feat/demo` },
		});
		expect(escaped).toBeUndefined();

		// `git -C <dir> push`, chained absolute `-C`, `~/` expansion, and `cd <dir> && git push` (F18, F29, F31, F32).
		h.gitDirs.length = 0;
		await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "git -C ../other-repo push origin feat/demo" },
		});
		expect(h.gitDirs[0]).toBe("/Users/dev/other-repo");

		h.gitDirs.length = 0;
		await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "git -C /first -C /second push origin feat/demo" },
		});
		expect(h.gitDirs[0]).toBe("/second");

		h.gitDirs.length = 0;
		await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "git -C ~/my-repo push origin feat/demo" },
		});
		expect(h.gitDirs[0]).toBe(join(homedir(), "my-repo"));

		h.gitDirs.length = 0;
		await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "cd ../sibling && git push origin feat/demo" },
		});
		expect(h.gitDirs[0]).toBe("/Users/dev/sibling");
	});

	test("PreToolUse blocks gh pr comment with /feedback unless CODEPANEL_RAW_GH=1", async () => {
		const h = harness({ pr: 42 });
		const blocked = await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: 'gh pr comment 42 --body "/feedback F1 up fixed"' },
		});
		expect(blocked?.kind).toBe("deny");
		expect(blocked && "reason" in blocked ? blocked.reason : "").toContain("rate_finding");

		const escaped = await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: `${RAW_GH_ENV}=1 gh pr comment 42 --body "/feedback F1 up fixed"` },
		});
		expect(escaped).toBeUndefined();

		// Escape hatch inside comment body text does NOT disable the guard (F3).
		const inBody = await h.run({
			hook_event_name: "PreToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: `gh pr comment 42 --body "/feedback F1 ${RAW_GH_ENV}=1"` },
		});
		expect(inBody?.kind).toBe("deny");

		// Signed-out users fail open on gh pr comment (F2).
		const signedOut = harness({ pr: 42, signedIn: false });
		expect(
			await signedOut.run({
				hook_event_name: "PreToolUse",
				cwd: "/Users/dev/repo",
				tool_input: { command: 'gh pr comment 42 --body "/feedback F1 up fixed"' },
			}),
		).toBeUndefined();
	});

	test("PostToolUse steers forward after git push and gh pr create", async () => {
		const h = harness({ pr: 42 });
		const afterPush = await h.run({
			hook_event_name: "PostToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "git push" },
			tool_response: { stdout: "To github.com:acme/app.git\n" },
		});
		expect(afterPush).toEqual({
			kind: "context",
			text: 'Pushed deadbee to PR #42 (Acme/App). Call wait_for_review(repo: "Acme/App", pr: 42, headSha: "deadbee") to wait for the verdict instead of polling gh.',
		});

		const afterCreate = await h.run({
			hook_event_name: "PostToolUse",
			cwd: "/Users/dev/repo",
			tool_input: { command: "gh pr create --fill" },
			tool_response: { stdout: "https://github.com/acme/app/pull/99\n" },
		});
		expect(afterCreate).toEqual({
			kind: "context",
			text: 'Opened PR #99 (Acme/App). Call wait_for_review(repo: "Acme/App", pr: 99, headSha: "deadbee") to wait for the verdict instead of polling gh.',
		});
	});

	test("fails open when signed out, CODEPANEL_STEER=off, or command failed", async () => {
		const signedOut = harness({ pr: 42, signedIn: false });
		expect(
			await signedOut.run({
				hook_event_name: "PreToolUse",
				cwd: "/Users/dev/repo",
				tool_input: { command: "git push" },
			}),
		).toBeUndefined();

		const disabled = harness({ pr: 42, env: { [STEER_ENV]: "off" } });
		expect(
			await disabled.run({
				hook_event_name: "PreToolUse",
				cwd: "/Users/dev/repo",
				tool_input: { command: "git push" },
			}),
		).toBeUndefined();

		const h = harness({ pr: 42 });
		expect(
			await h.run({
				hook_event_name: "PostToolUse",
				cwd: "/Users/dev/repo",
				tool_input: { command: "git push" },
				tool_response: { interrupted: true },
			}),
		).toBeUndefined();
	});
});
