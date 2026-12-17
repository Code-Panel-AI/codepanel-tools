/**
 * The local runner's browser: the same pinned codepanel-browse and
 * codepanel-qa a cloud sandbox has (apps/control-plane/fly), installed from
 * this checkout into a runtime folder, with launchers in the chosen bin
 * directory. A run's commands get their own HOME, so the launchers name the
 * browsers' folder outright rather than leave Playwright to look for it.
 */
import { existsSync, realpathSync } from "node:fs";
import { chmod, copyFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const FLY = join(import.meta.dir, "../control-plane/fly");
const PROGRAMS = [
	"browse.mjs",
	"browseDaemon.mjs",
	"browsePage.mjs",
	"pageGuard.mjs",
	"qa.mjs",
	"qaCore.mjs",
];
const LAUNCHERS = { "codepanel-browse": "browse.mjs", "codepanel-qa": "qa.mjs" } as const;

// Outside ~/.codepanel, which holds the login and which a run's sandbox hides;
// the runner's sandbox reads this folder as a toolchain (apps/runner/sandboxScope.ts).
export const DEFAULT_BROWSER_RUNTIME = join(homedir(), ".local", "share", "codepanel-browse");

export interface BrowserInstall {
	/** Where the launchers go: a directory on the PATH the runner's commands see. */
	binDir: string;
	runtime?: string;
	/** An existing Playwright browsers folder to reuse instead of downloading one; inside the runtime's default folder. */
	browsers?: string;
	replace?: boolean;
}

// What npm and Playwright's installer need; the shell's other variables, secrets included, stay behind.
const INSTALL_ENV_KEYS = [
	"PATH",
	"HOME",
	"TMPDIR",
	"LANG",
	"HTTPS_PROXY",
	"HTTP_PROXY",
	"NO_PROXY",
];

function installEnv(browsers: string): Record<string, string | undefined> {
	const env: Record<string, string | undefined> = {
		PLAYWRIGHT_BROWSERS_PATH: browsers,
	};
	for (const [key, value] of Object.entries(process.env))
		if (INSTALL_ENV_KEYS.includes(key) || key.toLowerCase().startsWith("npm_config_"))
			env[key] = value;
	return env;
}

function run(argv: string[], cwd: string, env: Record<string, string | undefined>): void {
	const result = Bun.spawnSync(argv, { cwd, env, stdout: "inherit", stderr: "inherit" });
	if (result.exitCode !== 0)
		throw new Error(`${argv.slice(0, 2).join(" ")} failed. Check Node 24 and npm, then retry.`);
}

const shell = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

async function launcher(
	path: string,
	node: string,
	program: string,
	browsers: string,
	replace: boolean,
) {
	const body = `#!/bin/sh\nPLAYWRIGHT_BROWSERS_PATH=${shell(browsers)} exec ${shell(node)} ${shell(program)} "$@"\n`;
	const temp = `${path}.${process.pid}.tmp`;
	await writeFile(temp, body, { mode: 0o755, flag: "wx" });
	if (!replace && (await Bun.file(path).exists())) {
		await Bun.file(temp).delete();
		throw new Error(`${path} already exists. Pass --replace to update it.`);
	}
	await rename(temp, path);
}

/** A path as the file system resolves it, through any link, for the part of it that exists. */
function realPath(path: string): string {
	if (existsSync(path)) return realpathSync(path);
	const parent = dirname(path);
	return parent === path ? path : join(realPath(parent), basename(path));
}

/**
 * The runner's sandbox lets a run's commands read only the default runtime
 * folder among these (apps/runner/sandboxScope.ts), so a runtime or browsers
 * folder anywhere else would install and then fail in every run. The install
 * for the runner (install.ts) refuses one; the eval installs where it likes.
 */
export function supportedBrowserPath(
	path: string,
	flag: string,
	supportedRoot = DEFAULT_BROWSER_RUNTIME,
): string {
	const supported = realPath(supportedRoot);
	const inside = relative(supported, realPath(path));
	if (inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) return path;
	throw new Error(
		`${flag} ${path} is outside ${supported}, the only browser folder the runner's sandbox lets a run's commands read, so the browser would install and then fail in every run. Leave ${flag} out, or point it inside ${supported}.`,
	);
}

/** Installs the runtime, the Chromium headless shell and the two launchers; returns where they went. */
export async function installBrowser(options: BrowserInstall): Promise<Record<string, string>> {
	const runtime = resolve(options.runtime ?? DEFAULT_BROWSER_RUNTIME);
	const browsers = resolve(options.browsers ?? join(runtime, "browsers"));
	const node = Bun.which("node");
	if (!node) throw new Error("Node is not on PATH. Install Node 24 (.node-version), then retry.");
	await mkdir(runtime, { recursive: true });
	for (const file of ["package.json", "package-lock.json"])
		await copyFile(join(FLY, "qa-runtime", file), join(runtime, file));
	const env = installEnv(browsers);
	run(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], runtime, env);
	for (const file of PROGRAMS) {
		// An earlier install left them read-only.
		await rm(join(runtime, file), { force: true });
		await copyFile(join(FLY, file), join(runtime, file));
	}
	await Promise.all(PROGRAMS.map((file) => chmod(join(runtime, file), 0o555)));
	const cli = join(runtime, "node_modules/playwright-core/cli.js");
	run([node, cli, "install", "chromium", "--only-shell"], runtime, env);
	const binDir = resolve(options.binDir);
	await mkdir(binDir, { recursive: true });
	const installed: Record<string, string> = { runtime, browsers };
	for (const [name, program] of Object.entries(LAUNCHERS)) {
		const path = join(binDir, name);
		await launcher(path, node, join(runtime, program), browsers, options.replace ?? false);
		installed[name] = path;
	}
	return installed;
}
