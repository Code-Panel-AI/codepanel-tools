/** Fakes shared by the presence tests: a git runner, the server's view, and a client. */
import type { PresenceView } from "@codepanel/client/apiTypes";
import { CodePanelClient } from "@codepanel/client/client";
import type { GitRunner } from "./presenceGit";

export const OUTPUT: Record<string, string> = {
	"rev-parse --show-toplevel": "/Users/someone/code/repo-wt\n",
	"remote get-url origin": "git@github.com:acme/app.git\n",
	"rev-parse --abbrev-ref HEAD": "feature\n",
	"rev-parse HEAD": "abc123\n",
	"symbolic-ref --quiet --short refs/remotes/origin/HEAD": "origin/main\n",
	"merge-base HEAD origin/main": "base0\n",
	"diff --name-only base0": "src/a.ts\nsrc/b.ts\n",
	"ls-files --others --exclude-standard --full-name -- :/": "src/new.ts\n",
	"diff --name-only base0 origin/main": "src/b.ts\nREADME.md\n",
};

export function fakeGit(
	overrides: Record<string, string | null> = {},
): GitRunner & { calls: number } {
	const run = (async (args: string[]) => {
		run.calls++;
		const key = args.join(" ");
		const value = key in overrides ? overrides[key] : OUTPUT[key];
		if (value === undefined || value === null) throw new Error(`git ${key} failed`);
		return value;
	}) as GitRunner & { calls: number };
	run.calls = 0;
	return run;
}

export const VIEW: PresenceView = {
	repo: "acme/app",
	you: { id: "s1", sessionKey: "s1", agent: "claude-code", fileCount: 3 },
	peers: [
		{
			id: "s2",
			agent: "codex",
			branch: "other",
			fileCount: 1,
			startedAt: 0,
			lastSeenAt: 0,
			secondsSinceSeen: 30,
		},
	],
	overlaps: [
		{
			with: "s2",
			agent: "codex",
			branch: "other",
			kind: "both_editing",
			fileCount: 1,
			files: ["src/a.ts"],
		},
	],
	nextAction: "coordinate",
	note: "overlap",
	liveWindowSeconds: 600,
};

export const CONNECTED = [{ githubFullName: "Acme/App", isActive: true }];

/** Answers GET /repos with `repos` and every heartbeat with `respond`, keeping the heartbeat bodies. */
export function fakeClient(respond: () => Response, repos: unknown[] = CONNECTED) {
	const bodies: Record<string, unknown>[] = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		if (String(url).endsWith("/repos")) return Response.json(repos);
		bodies.push(JSON.parse(String(init?.body ?? "{}")));
		return respond();
	}) as typeof fetch;
	return {
		client: new CodePanelClient({ url: "http://localhost", token: "t", fetch: fetchImpl }),
		bodies,
	};
}

export const json =
	(body: unknown, status = 200) =>
	() =>
		Response.json(body, { status });
