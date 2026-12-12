/**
 * macOS-specific checks for `codepanel doctor`: iCloud Desktop/Documents sync
 * detection and non-blocking Time Machine exclusion (`xattr -wx`) on local
 * ephemeral agent directories.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type DoctorCheck, okCheck, type RunSync, warnCheck } from "./doctorChecks";

/** Sticky macOS Time Machine exclusion extended attribute (`"com.apple.backupd"` bplist). */
export const TIME_MACHINE_XATTR = "com.apple.metadata:com_apple_backup_excludeItem";
export const TIME_MACHINE_XATTR_HEX =
	"62706c69737430305f1011636f6d2e6170706c652e6261636b75706408000000000000010100000000000000010000000000000000000000000000001c";

const XATTR_BIN = "/usr/bin/xattr";
const RUNNER_NOINDEX_DIRS = ["worktrees.noindex", "homes.noindex", "bundles.noindex"] as const;
const RUNNER_LEGACY_DIRS = ["worktrees", "homes", "bundles"] as const;

export function checkIcloudSync(repoRoot: string, homeDir: string): DoctorCheck {
	const desktop = join(homeDir, "Desktop");
	const documents = join(homeDir, "Documents");
	const inDesktop = repoRoot === desktop || repoRoot.startsWith(`${desktop}/`);
	const inDocuments = repoRoot === documents || repoRoot.startsWith(`${documents}/`);
	if (!inDesktop && !inDocuments) {
		return okCheck("icloud-sync", "repository is outside Desktop and Documents");
	}
	return warnCheck(
		"icloud-sync",
		`repository sits under ${inDesktop ? "~/Desktop" : "~/Documents"} (may sync with iCloud Drive)`,
		"Move active repositories to ~/Developer or a dedicated unindexed APFS volume.",
	);
}

function exclusionTargets(repoRoot: string | null, runnerDir: string): string[] {
	const targets: string[] = [];
	if (repoRoot) {
		const devLocal = join(repoRoot, ".dev-local");
		if (existsSync(devLocal)) targets.push(devLocal);
	}
	for (const sub of RUNNER_NOINDEX_DIRS) {
		const full = join(runnerDir, sub);
		if (existsSync(full)) targets.push(full);
	}
	return targets;
}

function applyMissingExclusions(
	missing: readonly string[],
	fix: boolean,
	run: RunSync,
): { fixedCount: number; stillMissing: string[] } {
	let fixedCount = 0;
	const stillMissing: string[] = [];
	for (const dir of missing) {
		if (
			fix &&
			run(XATTR_BIN, ["-wx", TIME_MACHINE_XATTR, TIME_MACHINE_XATTR_HEX, dir]).status === 0
		) {
			fixedCount++;
		} else {
			stillMissing.push(dir);
		}
	}
	return { fixedCount, stillMissing };
}

export function checkMacosExclusions(
	repoRoot: string | null,
	runnerDir: string,
	fix: boolean,
	run: RunSync,
): DoctorCheck {
	const targets = exclusionTargets(repoRoot, runnerDir);
	const legacy = RUNNER_LEGACY_DIRS.map((sub) => join(runnerDir, sub)).filter((p) => existsSync(p));
	const missing = targets.filter(
		(dir) => run(XATTR_BIN, ["-p", TIME_MACHINE_XATTR, dir]).status !== 0,
	);
	const { fixedCount, stillMissing } = applyMissingExclusions(missing, fix, run);
	if (stillMissing.length === 0 && legacy.length === 0) {
		const summary =
			fixedCount > 0
				? `excluded ${fixedCount} ephemeral director${fixedCount === 1 ? "y" : "ies"} from Time Machine`
				: targets.length > 0
					? `all ${targets.length} ephemeral directories have Time Machine exclusions`
					: "no local ephemeral directories need exclusion yet";
		return okCheck("macos-exclusions", summary, fixedCount > 0);
	}
	const notes: string[] = [];
	if (stillMissing.length > 0) notes.push(`missing Time Machine xattr: ${stillMissing.join(", ")}`);
	if (legacy.length > 0) notes.push(`legacy pre-.noindex runner dirs: ${legacy.join(", ")}`);
	return warnCheck(
		"macos-exclusions",
		notes.join("; "),
		stillMissing.length > 0
			? "Run `codepanel doctor --fix` to apply non-blocking Time Machine exclusions via xattr."
			: "Restart the CodePanel runner or remove old pre-.noindex directories once no run needs them.",
		{ fixable: stillMissing.length > 0, fixed: fixedCount > 0 },
	);
}
