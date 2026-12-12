/**
 * `codepanel setup [--saved]` and `codepanel setup confirm
 * openai.zero_data_retention off`: the setup checklist (GET /api/v1/setup,
 * POST /setup/attest), as the MCP get_setup_status and confirm_setup_check
 * tools. `--saved` reads the saved lines without test-calling anything.
 */
import type { SetupStatus } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type SetupCheckCommand =
	| { kind: "setup"; live: boolean }
	| { kind: "setup.confirm"; check: string; confirmed: false };

interface FlagReader {
	bool(name: string): boolean;
}

/** `positionals` are what follows `setup`. */
export function parseSetup(positionals: string[], r: FlagReader): SetupCheckCommand {
	const [verb, check, value, ...rest] = positionals;
	noExtra(rest);
	if (verb === undefined) return { kind: "setup", live: !r.bool("saved") };
	if (verb !== "confirm") throw new UsageError("expected setup, or setup confirm <check> off");
	if (value === "on") {
		throw new UsageError(
			"only the owner confirms this, in Settings → Setup check (browser only); an agent may withdraw it with off",
		);
	}
	if (check === undefined || value !== "off") {
		throw new UsageError("setup confirm takes a check id and off");
	}
	return { kind: "setup.confirm", check, confirmed: false };
}

export function executeSetup(
	command: SetupCheckCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "setup") {
		return client.request<SetupStatus>("GET", "/setup", command.live ? {} : { live: false });
	}
	const { check, confirmed } = command;
	return client.request<SetupStatus>(
		"POST",
		"/setup/attest",
		{ check, confirmed },
		{ idempotent: true },
	);
}

const MARKS: Record<string, string> = {
	pass: "ok  ",
	attested: "ok  ",
	fail: "FAIL",
	warn: "warn",
	manual: "TODO",
	unchecked: "?   ",
	skipped: "-   ",
};

export function formatSetup(result: unknown): string {
	const status = result as SetupStatus;
	const lines = status.checks.map((c) => {
		const fix = c.fix && c.status !== "skipped" ? `\n       fix: ${c.fix}` : "";
		return `${MARKS[c.status] ?? c.status} ${c.id}: ${c.detail}${fix}`;
	});
	const modes = status.providers
		.filter((p) => p.mode !== "none")
		.map((p) => `  ${p.provider}: ${p.mode}`);
	const head = `Account checks · ${status.ready ? "Passed" : "Incomplete"} · ${status.summary}\nCheck automatic reviews with codepanel repos readiness <owner/name>.`;
	return [head, ...lines, ...(modes.length ? ["Providers:", ...modes] : [])].join("\n");
}
