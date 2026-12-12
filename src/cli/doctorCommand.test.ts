import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "./args";
import {
	MAX_RULES_LINES,
	type RunSync,
	runDoctor,
	TIME_MACHINE_XATTR,
	TIME_MACHINE_XATTR_HEX,
} from "./doctorChecks";
import { executeDoctor, exitCodeDoctor, formatDoctor } from "./doctorCommand";

let tempDir: string | null = null;

afterEach(() => {
	if (tempDir) rmSync(tempDir, { recursive: true, force: true });
	tempDir = null;
});

function gitInit(dir: string): void {
	const run = (args: string[]) => {
		const res = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
		if (res.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${res.stderr}`);
	};
	run(["init", "-q", "-b", "main"]);
	run(["config", "user.name", "Test"]);
	run(["config", "user.email", "test@example.com"]);
	writeFileSync(join(dir, "README.md"), "hello\n");
	run(["add", "README.md"]);
	run(["commit", "-q", "-m", "init"]);
}

describe("codepanel doctor args", () => {
	test("parses flags and rejects extra positionals", () => {
		expect(parseArgs(["doctor"])).toEqual({
			command: { kind: "doctor", fix: false },
			json: false,
		});
		expect(parseArgs(["doctor", "--fix", "--path", "/tmp/repo", "--json"])).toEqual({
			command: { kind: "doctor", fix: true, path: "/tmp/repo" },
			json: true,
		});
		expect(() => parseArgs(["doctor", "extra"])).toThrow();
	});
});

describe("runDoctor", () => {
	test("detects and fixes prunable worktrees and repo-local git config", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-git-")));
		const repo = join(tempDir, "repo");
		const wt = join(tempDir, "wt-stale");
		mkdirSync(repo, { recursive: true });
		gitInit(repo);
		const added = spawnSync("git", ["worktree", "add", "-q", "-b", "feat-stale", wt], {
			cwd: repo,
			encoding: "utf8",
		});
		expect(added.status).toBe(0);
		rmSync(wt, { recursive: true, force: true });

		const before = runDoctor({ cwd: repo, fix: false, platform: "linux" });
		expect(before.status).toBe("warn");
		expect(exitCodeDoctor(before)).toBe(1);
		const wtBefore = before.checks.find((c) => c.id === "worktree-prune");
		expect(wtBefore?.status).toBe("warn");
		expect(wtBefore?.summary).toContain(wt);
		expect(before.checks.find((c) => c.id === "git-config")?.status).toBe("warn");

		const after = runDoctor({ cwd: repo, fix: true, platform: "linux" });
		expect(after.status).toBe("ok");
		expect(exitCodeDoctor(after)).toBe(0);
		expect(after.checks.find((c) => c.id === "worktree-prune")).toMatchObject({
			status: "ok",
			fixed: true,
		});
		expect(after.checks.find((c) => c.id === "worktree-prune")?.detail).toContain(wt);
		expect(after.checks.find((c) => c.id === "git-config")).toMatchObject({
			status: "ok",
			fixed: true,
		});
	});

	test("respects explicit opt-outs and never overwrites git config on spawn/timeout errors", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-optout-")));
		const repo = join(tempDir, "repo");
		mkdirSync(repo, { recursive: true });
		gitInit(repo);
		expect(spawnSync("git", ["config", "core.fsmonitor", "no"], { cwd: repo }).status).toBe(0);
		expect(spawnSync("git", ["config", "checkout.workers", "1"], { cwd: repo }).status).toBe(0);

		const report = runDoctor({ cwd: repo, fix: true, platform: "linux" });
		const gitCheck = report.checks.find((c) => c.id === "git-config");
		expect(gitCheck?.status).toBe("ok");
		expect(gitCheck?.fixed).toBe(false);
		expect(gitCheck?.summary).toContain("explicitly disabled");
		expect(gitCheck?.summary).toContain("core.fsmonitor=no");
		expect(gitCheck?.summary).toContain("checkout.workers=1");

		let wroteConfig = false;
		const timeoutRun: RunSync = (cmd, args) => {
			if (cmd === "git" && args[0] === "rev-parse") {
				return { status: 0, stdout: repo, stderr: "" };
			}
			if (cmd === "git" && args[0] === "worktree") {
				return { status: 0, stdout: `worktree ${repo}\n`, stderr: "" };
			}
			if (cmd === "git" && args[0] === "config" && args[1] === "--get") {
				return { status: -1, stdout: "", stderr: "ETIMEDOUT", errorCode: "ETIMEDOUT" };
			}
			if (cmd === "git" && args[0] === "config") wroteConfig = true;
			return { status: 0, stdout: "", stderr: "" };
		};
		const timedOut = runDoctor({ cwd: repo, fix: true, platform: "linux", run: timeoutRun });
		expect(wroteConfig).toBe(false);
		expect(timedOut.checks.find((c) => c.id === "git-config")?.status).toBe("warn");
		expect(timedOut.checks.find((c) => c.id === "git-config")?.summary).toContain("could not read");
	});

	test("does not claim prune success when post-prune git worktree list fails", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-relist-")));
		let listCalls = 0;
		const fakeRun: RunSync = (cmd, args) => {
			if (cmd === "git" && args[0] === "rev-parse") {
				return { status: 0, stdout: tempDir ?? "", stderr: "" };
			}
			if (cmd === "git" && args[0] === "worktree" && args[1] === "list") {
				listCalls++;
				return listCalls === 1
					? { status: 0, stdout: `worktree ${tempDir}\nprunable gone\n`, stderr: "" }
					: { status: 128, stdout: "", stderr: "fatal: corrupt worktree" };
			}
			if (cmd === "git" && args[0] === "worktree" && args[1] === "prune") {
				return { status: 0, stdout: "", stderr: "" };
			}
			if (cmd === "git" && args[0] === "config") {
				return { status: 0, stdout: args[2] === "checkout.workers" ? "0" : "true", stderr: "" };
			}
			return { status: 0, stdout: "", stderr: "" };
		};

		const report = runDoctor({ cwd: tempDir, fix: true, platform: "linux", run: fakeRun });
		const wt = report.checks.find((c) => c.id === "worktree-prune");
		expect(wt?.status).toBe("warn");
		expect(wt?.fixed).toBe(false);
		expect(wt?.summary).toContain("could not verify");

		let pruneCalled = false;
		const externalRun: RunSync = (cmd, args) => {
			if (cmd === "git" && args[0] === "rev-parse") {
				return { status: 0, stdout: tempDir ?? "", stderr: "" };
			}
			if (cmd === "git" && args[0] === "worktree" && args[1] === "list") {
				return {
					status: 0,
					stdout: `worktree ${tempDir}\n\nworktree /Volumes/External/wt\nprunable gitdir file points to non-existent location\n`,
					stderr: "",
				};
			}
			if (cmd === "git" && args[0] === "worktree" && args[1] === "prune") pruneCalled = true;
			return { status: 0, stdout: "0", stderr: "" };
		};
		const external = runDoctor({ cwd: tempDir, fix: true, platform: "linux", run: externalRun });
		expect(pruneCalled).toBe(false);
		expect(external.checks.find((c) => c.id === "worktree-prune")?.summary).toContain(
			"removable or network mount",
		);
	});

	test("flags heavy .worktreeinclude dirs (including monorepo paths), skips comments/negations/files, and runs offline", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-files-")));
		const repo = join(tempDir, "repo");
		mkdirSync(repo, { recursive: true });
		gitInit(repo);
		writeFileSync(
			join(repo, ".worktreeinclude"),
			[
				"# /node_modules/",
				".env.local",
				"!/node_modules/",
				"build/config.json",
				"apps/web/dist",
				"crates/x/target",
				"**/dist",
				"node_modules/**/",
				".next/cache/**",
				"target/*",
			].join("\n"),
		);
		writeFileSync(join(repo, "AGENTS.md"), `${"line\n".repeat(MAX_RULES_LINES + 5)}`);
		symlinkSync(join(repo, "AGENTS.md"), join(repo, "CLAUDE.md"));

		const fetchSpy = spyOn(globalThis, "fetch");
		let report: ReturnType<typeof executeDoctor>;
		try {
			report = executeDoctor({ kind: "doctor", fix: false, path: repo });
		} finally {
			fetchSpy.mockRestore();
		}
		expect(fetchSpy).not.toHaveBeenCalled();
		const includeCheck = report.checks.find((c) => c.id === "worktreeinclude");
		expect(includeCheck?.status).toBe("warn");
		expect(includeCheck?.summary).toContain("apps/web/dist");
		expect(includeCheck?.summary).toContain("crates/x/target");
		expect(includeCheck?.summary).toContain("**/dist");
		expect(includeCheck?.summary).toContain("node_modules/**/");
		expect(includeCheck?.summary).toContain(".next/cache/**");
		expect(includeCheck?.summary).toContain("target/*");
		expect(includeCheck?.summary).not.toContain("# /node_modules/");
		expect(includeCheck?.summary).not.toContain("!/node_modules/");
		expect(includeCheck?.summary).not.toContain("build/config.json");

		const rulesCheck = report.checks.find((c) => c.id === "rules-files");
		expect(rulesCheck?.status).toBe("warn");
		expect(rulesCheck?.summary).toContain("AGENTS.md");
		expect(rulesCheck?.summary).not.toContain("CLAUDE.md");
	});

	test("checks iCloud Desktop/Documents sync, macOS xattrs, and renders [warn] when partly fixed", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-mac-")));
		const home = join(tempDir, "home");
		const repo = join(home, "Desktop", "my-repo");
		const runnerDir = join(home, ".codepanel", "runner");
		const devLocal = join(repo, ".dev-local");
		const worktreesDir = join(runnerDir, "worktrees.noindex");
		const legacyDir = join(runnerDir, "worktrees");
		for (const d of [repo, devLocal, worktreesDir, legacyDir]) mkdirSync(d, { recursive: true });
		gitInit(repo);

		const excluded = new Set<string>();
		const fakeRun: RunSync = (cmd, args, cwd) => {
			if (cmd === "/usr/bin/xattr") {
				if (args[0] === "-p") {
					return { status: excluded.has(args[2] ?? "") ? 0 : 1, stdout: "", stderr: "" };
				}
				if (
					args[0] === "-wx" &&
					args[1] === TIME_MACHINE_XATTR &&
					args[2] === TIME_MACHINE_XATTR_HEX
				) {
					excluded.add(args[3] ?? "");
					return { status: 0, stdout: "", stderr: "" };
				}
			}
			const out = spawnSync(cmd, args, { cwd, encoding: "utf8" });
			return { status: out.status ?? 1, stdout: (out.stdout ?? "").trim(), stderr: "" };
		};

		const before = runDoctor({
			cwd: repo,
			fix: false,
			platform: "darwin",
			homeDir: home,
			runnerDir,
			run: fakeRun,
		});
		expect(before.checks.find((c) => c.id === "icloud-sync")?.status).toBe("warn");
		const macBefore = before.checks.find((c) => c.id === "macos-exclusions");
		expect(macBefore?.status).toBe("warn");
		expect(macBefore?.summary).toContain("missing Time Machine xattr");
		expect(macBefore?.summary).toContain("legacy pre-.noindex runner dirs");

		const after = runDoctor({
			cwd: repo,
			fix: true,
			platform: "darwin",
			homeDir: home,
			runnerDir,
			run: fakeRun,
		});
		expect(excluded.has(devLocal)).toBe(true);
		expect(excluded.has(worktreesDir)).toBe(true);
		const macAfter = after.checks.find((c) => c.id === "macos-exclusions");
		expect(macAfter?.fixed).toBe(true);
		expect(macAfter?.status).toBe("warn"); // legacyDir still present
		const formatted = formatDoctor(after);
		expect(formatted).toContain("codepanel doctor (darwin):");
		expect(formatted).toContain("[warn]  macos-exclusions:");
		expect(formatted).toContain("next: Restart the CodePanel runner");
	});

	test("reports distinct warnings outside git, when git is missing, or when git rev-parse fails", () => {
		tempDir = realpathSync(mkdtempSync(join(tmpdir(), "cp-doctor-nogit-")));
		const outside = runDoctor({ cwd: tempDir, fix: false, platform: "linux" });
		expect(outside.repoRoot).toBeNull();
		expect(outside.status).toBe("warn");
		expect(outside.checks[0]?.id).toBe("git-repo");
		expect(outside.checks[0]?.summary).toBe("not inside a git repository");

		const missingGit = runDoctor({
			cwd: tempDir,
			fix: false,
			platform: "linux",
			run: () => ({ status: -1, stdout: "", stderr: "spawn git ENOENT", errorCode: "ENOENT" }),
		});
		expect(missingGit.checks[0]?.summary).toContain("git executable not found");

		const timedOutGit = runDoctor({
			cwd: tempDir,
			fix: false,
			platform: "linux",
			run: () => ({ status: -1, stdout: "", stderr: "ETIMEDOUT", errorCode: "ETIMEDOUT" }),
		});
		expect(timedOutGit.checks[0]?.summary).toContain("could not inspect git repository");
	});
});
