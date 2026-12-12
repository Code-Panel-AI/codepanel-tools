/** Run and print the learning commands (learningArgs.ts). */
import type {
	CodePanelClient,
	Learning,
	LearningAdded,
	LearningModeSet,
	LearningRated,
} from "@codepanel/client/client";
import type { LearningCommand } from "./learningArgs";

export function executeLearning(
	command: LearningCommand,
	client: CodePanelClient,
): Promise<unknown> {
	const agent =
		command.kind === "learning" || command.kind === "learn"
			? (command.agent ?? process.env.CODEPANEL_AGENT)
			: undefined;
	switch (command.kind) {
		case "learnings":
			return client.listLearnings(command.repo);
		case "learn": {
			const { kind: _, ...args } = command;
			return client.addLearning({ ...args, agent });
		}
		case "learning": {
			const { kind: _, ...args } = command;
			return client.rateLearning({ ...args, agent });
		}
		case "learningMode": {
			const { kind: _, ...args } = command;
			return client.setLearningMode(args);
		}
	}
}

function state(l: Learning): string {
	const s = l.state;
	const mode = l.mode === "observe" ? (l.modePinned ? "observe (pinned)" : "observe") : "enforce";
	switch (s.status) {
		case "active":
			return `${mode} · active (by ${s.by})`;
		case "candidate":
			return `${mode} · candidate, needs ${s.needs}`;
		case "off":
			return `off (by ${s.by}${s.reason ? `, ${s.reason}` : ""})`;
		case "expired":
			return "expired (rate it up to re-confirm)";
		case "retired":
			return `retired (${s.reason}; rate it up to restore)`;
	}
}

/** Where a drafted learning came from, so it can be checked and turned off. */
function drafted(l: Learning): string {
	if (!l.drafted) return "";
	return `\n    drafted from ${l.drafted.evidence.map((e) => e.label).join(", ")}`;
}

/** How often it decided a review (REVIEW_LEARNING_ATTRIBUTION) or logged in observe mode. */
function hits(l: Learning): string {
	const lines: string[] = [];
	if (l.observed && l.observed.hits > 0) {
		lines.push(
			`\n    observed ${l.observed.hits} hit(s), verified on ${l.observed.verifiedPrs} of 2 PRs`,
		);
	}
	if (l.hits) {
		const last = l.hits.lastPrNumber === undefined ? "" : `, last on PR #${l.hits.lastPrNumber}`;
		lines.push(`\n    ${l.hits.count} finding(s) dropped or demoted${last}`);
	}
	return lines.join("");
}

function formatList(learnings: Learning[]): string {
	if (learnings.length === 0)
		return "No learnings yet. Add one with: codepanel learn <owner/name> <text>";
	return learnings
		.map(
			(l) =>
				`${l.ref}  ${state(l)}  ${l.scope || "(whole repository)"}\n    ${l.text}${drafted(l)}${hits(l)}`,
		)
		.join("\n");
}

export function formatLearning(command: LearningCommand, result: unknown): string {
	switch (command.kind) {
		case "learnings":
			return formatList(result as Learning[]);
		case "learn":
			return `Recorded ${(result as LearningAdded).ref}.`;
		case "learning": {
			const r = result as LearningRated;
			return `Rated ${r.target} ${command.rating} (${r.outcome === "created" ? "new" : "replaced your earlier rating"}).`;
		}
		case "learningMode": {
			const r = result as LearningModeSet;
			return `${r.ref} set to ${r.mode}${r.modePinned ? " (pinned)" : ""}. ${r.modeReason}`;
		}
	}
}
