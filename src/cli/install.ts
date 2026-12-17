/** Build optional standalone clients in the checkout or a chosen directory. */
import { link, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { installBrowser, supportedBrowserPath } from "./installBrowser";

// A standalone client reads explicit process settings and the saved login wherever it starts.
export const STANDALONE_ARGS = [
	"--no-compile-autoload-dotenv",
	"--no-compile-autoload-bunfig",
] as const;
export const BYTECODE_ARGS = ["--bytecode", "--format=esm"] as const;

export function supportsAot(): boolean {
	return /^\s*compile\s/m.test(Bun.spawnSync([process.execPath, "--help"]).stdout.toString());
}

export function clientBuildArgs(aot: boolean): string[] {
	return aot
		? ["compile", "--no-script", ...STANDALONE_ARGS]
		: ["build", "--compile", "--minify", ...STANDALONE_ARGS, ...BYTECODE_ARGS];
}

const usage =
	"bun run install:cli [--dir <directory>] [--with-mcp] [--with-browser [--browser-runtime <dir>] [--browsers <dir>]] [--replace] [--aot]";
const entries = {
	codepanel: join(import.meta.dir, "codepanel.ts"),
	"codepanel-mcp": join(import.meta.dir, "../mcp/server.ts"),
};

async function install(name: keyof typeof entries, dir: string, replace: boolean, aot: boolean) {
	const file = process.platform === "win32" ? `${name}.exe` : name;
	const path = join(dir, file);
	const stage = await mkdtemp(join(dir, ".codepanel-build-"));
	try {
		const built = join(stage, file);
		const result = Bun.spawnSync(
			[process.execPath, ...clientBuildArgs(aot), entries[name], "--outfile", built],
			{ stdout: "inherit", stderr: "inherit" },
		);
		if (result.exitCode !== 0)
			throw new Error("Build failed. Run the source with Bun or upgrade Bun and retry.");
		// Publish only complete binaries. An ordinary install must never overwrite an existing command.
		if (replace) await rename(built, path);
		else await link(built, path);
		process.stdout.write(
			`${JSON.stringify({ installed: path, bun: Bun.version, mode: aot ? "aot" : "bytecode" })}\n`,
		);
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "EEXIST") {
			throw new Error(
				`${path} already exists. Choose another --dir or pass --replace to update it.`,
				{ cause: error },
			);
		}
		throw error;
	} finally {
		await rm(stage, { recursive: true, force: true });
	}
}

async function main() {
	const { values } = parseArgs({
		args: process.argv.slice(2),
		options: {
			dir: { type: "string", default: "bin" },
			"with-mcp": { type: "boolean" },
			"with-browser": { type: "boolean" },
			"browser-runtime": { type: "string" },
			browsers: { type: "string" },
			replace: { type: "boolean", default: false },
			aot: { type: "boolean", default: false },
			help: { type: "boolean" },
		},
	});
	if (values.help) {
		process.stdout.write(`${usage}\n`);
		return;
	}
	if (values.aot && !supportsAot()) {
		throw new Error("This Bun does not offer native compilation. Omit --aot for bytecode.");
	}
	// Checked before anything installs, so a refused folder leaves nothing half done.
	const chosen = (path: string | undefined, flag: string) =>
		path === undefined ? undefined : supportedBrowserPath(resolve(path), flag);
	const browserRuntime = chosen(values["browser-runtime"], "--browser-runtime");
	const browsers = chosen(values.browsers, "--browsers");
	const dir = resolve(values.dir);
	await mkdir(dir, { recursive: true });
	await install("codepanel", dir, values.replace, values.aot);
	if (values["with-mcp"]) await install("codepanel-mcp", dir, values.replace, values.aot);
	if (values["with-browser"]) {
		const installed = await installBrowser({
			binDir: dir,
			runtime: browserRuntime,
			browsers,
			replace: values.replace,
		});
		process.stdout.write(`${JSON.stringify({ browser: installed })}\n`);
	}
}

if (import.meta.main) {
	try {
		await main();
	} catch (error) {
		process.stderr.write(`${String(error)}\n${usage}\n`);
		process.exitCode = 1;
	}
}
