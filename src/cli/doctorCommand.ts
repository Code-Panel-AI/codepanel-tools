/**
 * `codepanel doctor [--fix] [--path <dir>] [--json]`: local environment
 * hygiene check for parallel coding agents (runs offline without a token).
 */
import { resolve } from "node:path";
import { type DoctorReport, runDoctor } from "./doctorChecks";
import { noExtra } from "./tokens";

export type DoctorCommand = {
	kind: "doctor";
	fix: boolean;
	path?: string;
};

interface FlagReader {
	bool(name: string): boolean;
	flag(name: string): string | undefined;
}

export function parseDoctor(rest: string[], r: FlagReader): DoctorCommand {
	noExtra(rest);
	const path = r.flag("path");
	return {
		kind: "doctor",
		fix: r.bool("fix"),
		...(path ? { path } : {}),
	};
}

export function executeDoctor(command: DoctorCommand): DoctorReport {
	const cwd = command.path ? resolve(command.path) : process.cwd();
	const envRunnerDir = process.env.CODEPANEL_RUNNER_DIR;
	return runDoctor({
		cwd,
		fix: command.fix,
		...(envRunnerDir ? { runnerDir: envRunnerDir } : {}),
	});
}

export function formatDoctor(report: DoctorReport): string {
	const lines: string[] = [];
	const target = report.repoRoot ?? "(not a git repository)";
	lines.push(`codepanel doctor (${report.platform}): ${target}`);
	for (const check of report.checks) {
		const badge = check.status === "warn" ? "[warn]" : check.fixed ? "[fixed]" : "[ok]";
		lines.push(`  ${badge.padEnd(7)} ${check.id}: ${check.summary}`);
		if (check.status === "warn" && check.nextAction) {
			lines.push(`          next: ${check.nextAction}`);
		}
	}
	lines.push("");
	lines.push(
		`Summary: ${report.summary.ok} ok, ${report.summary.warn} warn, ${report.summary.fixed} fixed.`,
	);
	lines.push(`Next: ${report.nextAction}`);
	return lines.join("\n");
}

export function exitCodeDoctor(report: DoctorReport): number {
	return report.status === "ok" ? 0 : 1;
}
