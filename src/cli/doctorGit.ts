/**
 * Git-specific checks for `codepanel doctor`: stale/excessive worktrees and
 * repo-local parallel checkout / fsmonitor settings (respecting explicit user
 * opt-outs under `--fix`).
 */
import {
	type DoctorCheck,
	MAX_ACTIVE_WORKTREES,
	okCheck,
	type RunSync,
	warnCheck,
} from "./doctorChecks";

interface GitSettingSpec {
	key: string;
	recommended: string;
}

const REMOVE_WORKTREE_HINT =
	"Inspect `git worktree list` and remove merged checkouts with `git worktree remove <path>`.";

const RECOMMENDED_GIT_SETTINGS: readonly GitSettingSpec[] = [
	{ key: "checkout.workers", recommended: "0" },
	{ key: "core.fsmonitor", recommended: "true" },
];

/** Standard removable or network mount roots where a missing path may just be unmounted. */
const EXTERNAL_MOUNT_PREFIXES = ["/Volumes/", "/mnt/", "/media/"] as const;
/** Git boolean spellings treated as false (`git-config(1)`). */
const GIT_FALSE_VALUES: ReadonlySet<string> = new Set(["", "0", "false", "no", "off"]);

function isExternalMountPath(path: string): boolean {
	return EXTERNAL_MOUNT_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function parseWorktrees(porcelain: string): { total: number; prunablePaths: string[] } {
	let total = 0;
	let currentPath: string | null = null;
	const prunablePaths: string[] = [];
	for (const line of porcelain.split("\n")) {
		if (line.startsWith("worktree ")) {
			total++;
			currentPath = line.slice("worktree ".length).trim();
		} else if (line.startsWith("prunable")) {
			prunablePaths.push(currentPath ?? "(unknown)");
		} else if (line.trim() === "") {
			currentPath = null;
		}
	}
	return { total, prunablePaths };
}

function formatPruneOutcome(
	prunablePaths: readonly string[],
	after: { total: number; prunablePaths: string[] },
): DoctorCheck {
	const prunable = prunablePaths.length;
	const remaining = after.prunablePaths.length;
	const noun = prunable === 1 ? "registration" : "registrations";
	const removed = prunablePaths.filter((p) => !after.prunablePaths.includes(p)).join(", ");
	const detail = removed ? { detail: `pruned: ${removed}` } : {};
	if (remaining > 0) {
		return warnCheck(
			"worktree-prune",
			`${remaining} prunable worktree registration${remaining === 1 ? "" : "s"} still remain after pruning`,
			"Inspect `git worktree list --porcelain` (locked entries need `git worktree unlock` before pruning).",
			{ fixed: remaining < prunable, ...detail },
		);
	}
	if (after.total > MAX_ACTIVE_WORKTREES) {
		return warnCheck(
			"worktree-prune",
			`pruned ${prunable} stale ${noun}; ${after.total} active worktrees still remain`,
			REMOVE_WORKTREE_HINT,
			{ fixable: true, fixed: true, ...detail },
		);
	}
	return {
		...okCheck("worktree-prune", `pruned ${prunable} stale worktree ${noun}`, true),
		...detail,
	};
}

function pruneWorktrees(
	repoRoot: string,
	prunablePaths: readonly string[],
	run: RunSync,
): DoctorCheck {
	const external = prunablePaths.filter(isExternalMountPath);
	if (external.length > 0) {
		return warnCheck(
			"worktree-prune",
			`skipped auto-prune: missing worktree sits on a removable or network mount (${external.join(", ")})`,
			"Mount or lock the volume (`git worktree lock <path>`), or run `git worktree prune` manually if it was deleted.",
		);
	}
	const pruned = run("git", ["worktree", "prune"], repoRoot);
	if (pruned.status !== 0) {
		return warnCheck(
			"worktree-prune",
			`git worktree prune failed (${prunablePaths.length} prunable)`,
			"Run `git worktree prune` manually to inspect why metadata could not be pruned.",
			{ detail: pruned.stderr || "git worktree prune failed" },
		);
	}
	const relisted = run("git", ["worktree", "list", "--porcelain"], repoRoot);
	if (relisted.status !== 0) {
		return warnCheck(
			"worktree-prune",
			"ran git worktree prune but could not verify remaining worktrees",
			"Run `git worktree list` to verify repository metadata.",
			{ detail: relisted.stderr || "git worktree list failed" },
		);
	}
	return formatPruneOutcome(prunablePaths, parseWorktrees(relisted.stdout));
}

export function checkWorktrees(repoRoot: string, fix: boolean, run: RunSync): DoctorCheck {
	const listed = run("git", ["worktree", "list", "--porcelain"], repoRoot);
	if (listed.status !== 0) {
		return warnCheck(
			"worktree-prune",
			"could not list git worktrees",
			"Run `git worktree list` to inspect repository metadata.",
			{ detail: listed.stderr || "git worktree list failed" },
		);
	}
	const { total, prunablePaths } = parseWorktrees(listed.stdout);
	const prunable = prunablePaths.length;
	if (prunable === 0) {
		return total > MAX_ACTIVE_WORKTREES
			? warnCheck(
					"worktree-prune",
					`${total} active worktrees (over ${MAX_ACTIVE_WORKTREES}); none prunable`,
					REMOVE_WORKTREE_HINT,
				)
			: okCheck("worktree-prune", `${total} worktree${total === 1 ? "" : "s"}, none prunable`);
	}
	if (fix) return pruneWorktrees(repoRoot, prunablePaths, run);
	const noun = prunable === 1 ? "registration" : "registrations";
	return warnCheck(
		"worktree-prune",
		`${prunable} prunable worktree ${noun} (${total} total): ${prunablePaths.join(", ")}`,
		"Run `codepanel doctor --fix` or `git worktree prune` (mount or lock removable-volume worktrees first).",
		{ fixable: true },
	);
}

function applyGitSettings(
	repoRoot: string,
	unset: readonly GitSettingSpec[],
	run: RunSync,
): DoctorCheck {
	const applied: string[] = [];
	const failed: string[] = [];
	for (const s of unset) {
		const res = run("git", ["config", s.key, s.recommended], repoRoot);
		if (res.status === 0) applied.push(`${s.key}=${s.recommended}`);
		else failed.push(`${s.key}=${s.recommended}`);
	}
	if (failed.length === 0) {
		return okCheck("git-config", `set repo-local git config: ${applied.join(", ")}`, true);
	}
	const prefix = applied.length > 0 ? `set ${applied.join(", ")}; ` : "";
	return warnCheck(
		"git-config",
		`${prefix}could not set repo-local git config: ${failed.join(", ")}`,
		"Check permissions on .git/config and set the remaining values manually.",
		{ fixed: applied.length > 0 },
	);
}

export function checkGitConfig(repoRoot: string, fix: boolean, run: RunSync): DoctorCheck {
	const unset: GitSettingSpec[] = [];
	const explicit: string[] = [];
	for (const spec of RECOMMENDED_GIT_SETTINGS) {
		const res = run("git", ["config", "--get", spec.key], repoRoot);
		if (res.status === 0) explicit.push(`${spec.key}=${res.stdout}`);
		else if (res.status === 1 && !res.errorCode && res.stderr === "") unset.push(spec);
		else {
			return warnCheck(
				"git-config",
				`could not read git config for ${spec.key}`,
				"Run `git config --list` to check for syntax or permission errors.",
				{ detail: res.stderr || res.errorCode || `git config exited ${res.status}` },
			);
		}
	}
	if (unset.length === 0) {
		const optedOut = explicit.filter((v) => {
			if (v === "checkout.workers=1") return true;
			if (!v.startsWith("core.fsmonitor=")) return false;
			return GIT_FALSE_VALUES.has(v.slice("core.fsmonitor=".length).trim().toLowerCase());
		});
		return optedOut.length > 0
			? okCheck("git-config", `git config respected (explicitly disabled: ${optedOut.join(", ")})`)
			: okCheck("git-config", "parallel checkout and fsmonitor are enabled");
	}
	if (fix) return applyGitSettings(repoRoot, unset, run);
	const missing = unset.map((s) => `${s.key}=${s.recommended}`).join(", ");
	return warnCheck(
		"git-config",
		`missing recommended git settings: ${missing}`,
		"Run `codepanel doctor --fix` to set them locally on this repository.",
		{ fixable: true },
	);
}
