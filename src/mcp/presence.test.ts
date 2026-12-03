import { describe, expect, test } from "bun:test";
import { CodePanelClient } from "@codepanel/client/client";
import type { ToolDef } from "@codepanel/mcp-tools/define";
import { derivedSessionKey } from "@codepanel/mcp-tools/presenceTools";
import { runTool } from "@codepanel/mcp-tools/run";
import { PresenceReporter, presenceEnabled } from "./presence";
import { CONNECTED, fakeClient, fakeGit, json, OUTPUT, VIEW } from "./presenceFakes";
import { collectGitState, repoFromRemote } from "./presenceGit";

describe("presenceGit", () => {
	test("repoFromRemote reads ssh and https GitHub remotes", () => {
		expect(repoFromRemote("git@github.com:acme/app.git")).toBe("acme/app");
		expect(repoFromRemote("https://github.com/acme/app.js")).toBe("acme/app.js");
		expect(repoFromRemote("https://github.com/acme/app/")).toBe("acme/app");
		expect(repoFromRemote("https://gitlab.com/acme/app.git")).toBeUndefined();
		expect(repoFromRemote("https://notgithub.com/acme/app.git")).toBeUndefined();
		expect(repoFromRemote("ssh://git@github.com/acme/app.git")).toBe("acme/app");
	});

	test("collects branch, changed and untracked files, and what the base changed", async () => {
		expect(await collectGitState(fakeGit())).toEqual({
			repo: "acme/app",
			branch: "feature",
			headSha: "abc123",
			worktree: "repo-wt",
			baseRef: "origin/main",
			files: ["src/a.ts", "src/b.ts", "src/new.ts"],
			filesTruncated: false,
			baseChanged: ["src/b.ts", "README.md"],
		});
	});

	test("outside a GitHub checkout there is nothing to report", async () => {
		expect(await collectGitState(fakeGit({ "remote get-url origin": null }))).toBeUndefined();
	});
});

describe("PresenceReporter", () => {
	const make = (respond: () => Response, git = fakeGit(), env = {}, repos = CONNECTED) => {
		const { client, bodies } = fakeClient(respond, repos);
		let now = 0;
		const reporter = new PresenceReporter({
			client,
			run: git,
			sessionKey: "s1",
			agentName: () => "claude-code",
			now: () => now,
			env,
		});
		return { reporter, bodies, advance: (ms: number) => (now += ms) };
	};

	test("sends the checkout's state and adds peers to object results on overlap", async () => {
		const { reporter, bodies } = make(json(VIEW));
		await reporter.tick();
		expect(bodies[0]).toMatchObject({
			repo: "Acme/App",
			sessionKey: "s1",
			agent: "claude-code",
			branch: "feature",
			worktree: "repo-wt",
			files: ["src/a.ts", "src/b.ts", "src/new.ts"],
		});
		const decorated = reporter.decorate({ ok: true }) as Record<string, unknown>;
		expect(decorated.peers).toMatchObject({
			nextAction: "coordinate",
			overlaps: VIEW.overlaps,
			baseDrift: { ref: "origin/main", files: ["src/b.ts"] },
		});
		expect(reporter.decorate([1])).toEqual([1]);
	});

	test("never overwrites a result's own peers, such as list_peers' view", async () => {
		const { reporter } = make(json(VIEW));
		await reporter.tick();
		expect(reporter.decorate({ peers: [1, 2] })).toEqual({ peers: [1, 2] });
	});

	test("a tool with an output schema gets the raw result as structuredContent, peers only in text", async () => {
		const { reporter } = make(json(VIEW));
		await reporter.tick();
		const def = {
			name: "x",
			title: "X",
			description: "x",
			input: {},
			output: {},
			writes: false,
			run: async () => ({ ok: true }),
		} as unknown as ToolDef;
		const { client } = fakeClient(json(VIEW));
		const result = await runTool(def, client, {}, { decorate: reporter.decorate });
		expect(result.structuredContent).toEqual({ ok: true });
		expect(JSON.parse(result.content[0]?.text ?? "{}").peers).toBeDefined();
	});

	test("a remote that changes from unconnected to connected is checked at once", async () => {
		const overrides: Record<string, string | null> = {
			"remote get-url origin": "git@github.com:acme/gone.git",
		};
		const { reporter, bodies } = make(json(VIEW), fakeGit(overrides));
		await reporter.tick();
		overrides["remote get-url origin"] = OUTPUT["remote get-url origin"] ?? null;
		await reporter.tick();
		expect(bodies).toHaveLength(1);
	});

	test("leaves results alone when nothing overlaps", async () => {
		const quiet = { ...VIEW, overlaps: [], nextAction: "continue" };
		const git = fakeGit({ "diff --name-only base0 origin/main": "" });
		const { reporter } = make(json(quiet), git);
		await reporter.tick();
		expect(reporter.decorate({ ok: true })).toEqual({ ok: true });
	});

	test("skips an unchanged heartbeat until the keepalive is due", async () => {
		const { reporter, bodies, advance } = make(json(VIEW));
		await reporter.tick();
		advance(60_000);
		await reporter.tick();
		expect(bodies).toHaveLength(1);
		advance(4 * 60_000);
		await reporter.tick();
		expect(bodies).toHaveLength(2);
	});

	test("stops for good on a 4xx other than 429, and keeps going after server errors", async () => {
		for (const [status, code] of [
			[400, "invalid_input"],
			[403, "missing_scope"],
			[404, "not_found"],
		] as const) {
			const refused = make(json({ error: "no", code }, status));
			await refused.reporter.tick();
			refused.advance(10 * 60_000);
			await refused.reporter.tick();
			expect(refused.bodies).toHaveLength(1);
		}
		for (const [status, code] of [
			[500, "internal"],
			[429, "rate_limited"],
		] as const) {
			const flaky = make(json({ error: "later", code }, status));
			await flaky.reporter.tick();
			await flaky.reporter.tick();
			expect(flaky.bodies).toHaveLength(2);
		}
	});

	test("an unconnected repository is asked about again later, and connecting it takes effect", async () => {
		const repos: typeof CONNECTED = [];
		const unconnected = make(json(VIEW), fakeGit(), {}, repos);
		await unconnected.reporter.tick();
		repos.push(...CONNECTED);
		await unconnected.reporter.tick();
		expect(unconnected.bodies).toHaveLength(0);
		unconnected.advance(10 * 60_000);
		await unconnected.reporter.tick();
		expect(unconnected.bodies).toHaveLength(1);
	});

	test("a changed origin is resolved again instead of reporting under the old name", async () => {
		const repos = [...CONNECTED, { githubFullName: "Acme/Other", isActive: true }];
		const overrides: Record<string, string | null> = {};
		const { reporter, bodies } = make(json(VIEW), fakeGit(overrides), {}, repos);
		await reporter.tick();
		overrides["remote get-url origin"] = "https://github.com/acme/other.git";
		await reporter.tick();
		expect(bodies.map((b) => b.repo)).toEqual(["Acme/App", "Acme/Other"]);
	});

	test("a failing repository lookup is retried on the next tick", async () => {
		let reposDown = true;
		const bodies: unknown[] = [];
		const fetchImpl = (async (url: string, init?: RequestInit) => {
			if (!String(url).endsWith("/repos")) {
				bodies.push(init?.body);
				return Response.json(VIEW);
			}
			if (!reposDown) return Response.json(CONNECTED);
			reposDown = false;
			return Response.json({ error: "down" }, { status: 503 });
		}) as typeof fetch;
		const reporter = new PresenceReporter({
			client: new CodePanelClient({ url: "http://localhost", token: "t", fetch: fetchImpl }),
			run: fakeGit(),
			sessionKey: "s1",
			agentName: () => "claude-code",
		});
		await reporter.tick();
		expect(bodies).toHaveLength(0);
		await reporter.tick();
		expect(bodies).toHaveLength(1);
	});

	test("a failed git run skips the tick and the next one retries", async () => {
		const overrides: Record<string, string | null> = { "remote get-url origin": null };
		const git = fakeGit(overrides);
		const outside = make(json(VIEW), git);
		await outside.reporter.tick();
		expect(outside.bodies).toHaveLength(0);
		overrides["remote get-url origin"] = OUTPUT["remote get-url origin"] ?? null;
		await outside.reporter.tick();
		expect(outside.bodies).toHaveLength(1);
	});

	test("a view older than the live window is not shown, even while heartbeats fail", async () => {
		let fail = false;
		const respond = () =>
			fail ? Response.json({ error: "down" }, { status: 503 }) : Response.json(VIEW);
		const { reporter, advance } = make(respond);
		await reporter.tick();
		expect(reporter.peers()).toBeDefined();
		fail = true;
		advance(11 * 60_000);
		await reporter.tick();
		expect(reporter.peers()).toBeUndefined();
	});

	test("CODEPANEL_PRESENCE=off turns it off", async () => {
		expect(presenceEnabled({ CODEPANEL_PRESENCE: "off" })).toBe(false);
		expect(presenceEnabled({})).toBe(true);
		const git = fakeGit();
		const { reporter } = make(json(VIEW), git, { CODEPANEL_PRESENCE: "off" });
		await reporter.tick();
		expect(git.calls).toBe(0);
	});

	test("the presence tools default to this session's key", () => {
		const { reporter } = make(json(VIEW));
		expect(reporter.localDefaults("list_peers", { repo: "a/b" })).toEqual({
			repo: "a/b",
			sessionKey: "s1",
		});
		expect(reporter.localDefaults("get_review", { repo: "a/b" })).toEqual({ repo: "a/b" });
		expect(() => derivedSessionKey("codex", "fix", undefined)).toThrow("sessionKey or a worktree");
		expect(derivedSessionKey(undefined, undefined, "wt")).toBe("agent:default:wt");
		expect(derivedSessionKey("codex", "fix", "wt-2")).toBe("codex:fix:wt-2");
	});
});
