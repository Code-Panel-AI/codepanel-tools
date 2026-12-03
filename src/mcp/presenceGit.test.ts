import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectGitState, gitRunner } from "./presenceGit";

test("untracked files anywhere in the checkout are found from a subdirectory", async () => {
	const root = mkdtempSync(join(tmpdir(), "presence-git-"));
	try {
		const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
		git("init", "-q", "-b", "main");
		git("remote", "add", "origin", "git@github.com:acme/app.git");
		mkdirSync(join(root, "src"));
		writeFileSync(join(root, "src", "a.ts"), "a\n");
		git("add", ".");
		git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");
		writeFileSync(join(root, "top.ts"), "new\n");
		writeFileSync(join(root, "with space.ts"), "new\n");
		writeFileSync(join(root, "café.ts"), "new\n");
		const state = await collectGitState(gitRunner(join(root, "src")));
		expect(state?.files).toEqual(["café.ts", "top.ts", "with space.ts"]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
