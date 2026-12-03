/**
 * Builds the plugin's presence hook: presenceHookMain.ts and what it imports,
 * bundled into one Node script the installed plugin can run without
 * dependencies. `bun run build:hook` writes it; a test fails when the
 * committed copy is stale.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const HOOK_ENTRY = join(import.meta.dir, "presenceHookMain.ts");
export const HOOK_BUNDLE = join(import.meta.dir, "../../plugins/codepanel/hooks/presence.mjs");
export const STEER_HOOK_ENTRY = join(import.meta.dir, "steerHookMain.ts");
export const STEER_HOOK_BUNDLE = join(import.meta.dir, "../../plugins/codepanel/hooks/steer.mjs");

const BANNER = "// Built by `bun run build:hook` from apps/mcp/presenceHookMain.ts. Do not edit.";
const STEER_BANNER =
	"// Built by `bun run build:hook` from apps/mcp/steerHookMain.ts. Do not edit.";

async function buildHook(entry: string, banner: string, label: string): Promise<string> {
	const result = await Bun.build({
		entrypoints: [entry],
		target: "node",
		format: "esm",
		banner,
	});
	const output = result.outputs[0];
	if (!result.success || !output) {
		throw new Error(`The ${label} hook did not build:\n${result.logs.join("\n")}`);
	}
	return output.text();
}

export function buildPresenceHook(): Promise<string> {
	return buildHook(HOOK_ENTRY, BANNER, "presence");
}

export function buildSteerHook(): Promise<string> {
	return buildHook(STEER_HOOK_ENTRY, STEER_BANNER, "steer");
}

if (import.meta.main) {
	await writeFile(HOOK_BUNDLE, await buildPresenceHook());
	console.log(`Wrote ${HOOK_BUNDLE}`);
	await writeFile(STEER_HOOK_BUNDLE, await buildSteerHook());
	console.log(`Wrote ${STEER_HOOK_BUNDLE}`);
}
