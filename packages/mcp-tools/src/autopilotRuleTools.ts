/**
 * Autopilot rules (GET /autopilot/rules and the tasks:write POSTs next to
 * it): what starts a task on its own. Every write answers with the rule as
 * the list shows it, and an update with before and after, so one more call
 * undoes it; enabled: false turns a rule off in one call.
 */
import { z } from "zod";
import { RULE_TRIGGERS, TASK_HOSTS, TASK_ORIGINS } from "../../client/src/agentLiterals";
import type {
	RuleChanged,
	RuleDeleted,
	RuleList,
	RuleOne,
	RuleRotated,
} from "../../client/src/apiTypes";
import { READ_RECOVERY, RULE_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const ruleView = z.object({
	id: z.string(),
	name: z.string(),
	enabled: z.boolean(),
	trigger: z.enum(RULE_TRIGGERS),
	when: z.string().describe("The trigger with its setting, in words"),
	repos: z.array(z.string()).nullable().describe("owner/name it watches; null is every repository"),
	label: z.string().nullable(),
	idleMinutes: z.number().nullable(),
	schedule: z.string().nullable(),
	prompt: z.string(),
	worker: z.string().describe("auto, agent:<id> or team:<id>"),
	workerName: z.string().nullable(),
	workerRemoved: z.boolean().describe("What worker named was removed, so its tasks go to Auto"),
	host: z.enum(TASK_HOSTS).describe("Where its tasks run: local (default) or cloud"),
	webhookTokenPrefix: z
		.string()
		.nullable()
		.describe("Non-secret prefix of the incoming webhook token for webhook rules; null otherwise"),
	taskUsd: z.number(),
	dayUsd: z.number(),
	maxConcurrent: z.number(),
	createdVia: z.enum(TASK_ORIGINS),
	createdAt: z.number(),
	updatedAt: z.number(),
	nextFireAt: z.number().nullable(),
	failureStreak: z.number(),
	disabled: z
		.object({ at: z.number(), by: z.enum(["owner", "auto"]), reason: z.string() })
		.nullable()
		.describe("Why it is off, and whether the owner or CodePanel turned it off; null while on"),
	stats: z
		.object({
			tasks: z.number(),
			ended: z.number(),
			merged: z.number(),
			mergedRate: z.number().nullable(),
			usd: z.number(),
			more: z.boolean(),
			lastEvent: z
				.object({
					status: z.enum(["pending", "started", "skipped"]),
					summary: z.string(),
					skipReason: z.string().nullable(),
					receivedAt: z.number(),
				})
				.nullable(),
		})
		.describe(
			"Its last 7 days: tasks started, ended, merged and mergedRate (null until one ended), usd, and the last event it saw with skipReason when it started nothing",
		),
});

const ruleId = z.string().describe("Id of a rule, from list_rules");
const settings = {
	name: z.string().optional().describe("Up to 80 characters; the trigger's default when left out"),
	repos: z
		.array(z.string())
		.nullable()
		.optional()
		.describe("owner/name of each repository it watches (up to 25); null for every one"),
	label: z.string().optional().describe("issue_labeled: the label that starts it (default agent)"),
	idleMinutes: z
		.number()
		.int()
		.optional()
		.describe(
			"pr_stalled: minutes with open findings and no push since the review (15 to 10080, default 90)",
		),
	schedule: z
		.string()
		.optional()
		.describe("schedule: five-field cron in UTC, at most 4 times an hour, such as 0 2 * * *"),
	prompt: z
		.string()
		.optional()
		.describe(
			"The task's prompt, up to 4,000 characters, with {{placeholders}} the event fills ({{repo}}, {{rule}}, and per trigger {{branch}}, {{sha}}, {{check}}, {{log_url}}, {{pr}}, {{pr_title}}, {{pr_url}}, {{findings}}, {{refs}}, {{issue}}, {{issue_title}}, {{issue_url}}, {{label}}, {{event_id}}, {{source}}, {{title}}, {{severity}}, {{url}}, {{payload}}); the trigger's default when left out",
		),
	worker: z
		.string()
		.optional()
		.describe(
			"auto (the repository's team, else the default team, else the first agent), agent:<id> or team:<id>",
		),
	host: z.enum(TASK_HOSTS).optional().describe("Where its tasks run: local (default) or cloud"),
	taskUsd: z.number().optional().describe("USD one task may spend: 0.1 to 50, default 2"),
	dayUsd: z
		.number()
		.optional()
		.describe("USD its tasks may spend in a UTC day: 0.1 to 500, default 10"),
	maxConcurrent: z
		.number()
		.int()
		.optional()
		.describe("Its tasks running at once: 1 to 10, default 2"),
	enabled: z.boolean().optional().describe("false keeps it but starts nothing; default true"),
};

export const AUTOPILOT_RULE_TOOLS = [
	tool({
		name: "list_rules",
		title: "List autopilot rules",
		description:
			"Use it to see what starts tasks on its own for the owner, and how each rule is doing. Returns { rules }: each with id, name, enabled, trigger and when (in words), repos (null is all), its setting (label, idleMinutes or schedule), prompt, worker, caps (taskUsd, dayUsd, maxConcurrent), createdVia, nextFireAt, failureStreak, disabled (why it is off, by the owner or by CodePanel after 3 failed tasks in a row) and stats (the last 7 days' tasks, merged rate and cost, and the last event with why it was skipped, if it was).",
		input: {},
		output: { rules: z.array(ruleView) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<RuleList>("GET", "/autopilot/rules"),
	}),
	tool({
		name: "create_rule",
		title: "Create autopilot rule",
		description: `Use it when the owner wants work started on its own: when CI fails on the default branch (ci_failed) or on a pull request (pr_ci_failed), a CodePanel review posts blocking findings (review_blocked), a pull request's CodePanel findings sit with no push (pr_stalled), Dependabot opens a pull request (dependabot_pr), an issue is labelled (issue_labeled), on a schedule (schedule), or when an incoming signed webhook fires (webhook). Pass trigger (${RULE_TRIGGERS.join(", ")}) and optional host (local or cloud); every other field has a default. Each event starts at most one task. Needs the tasks:write scope. Returns { rule, webhookSecret, webhookUrl } (webhookSecret is returned once for webhook rules); delete_rule undoes it, update_rule with enabled false turns it off.`,
		input: { trigger: z.enum(RULE_TRIGGERS), ...settings },
		output: {
			rule: ruleView,
			webhookSecret: z.string().nullable(),
			webhookUrl: z.string().nullable(),
		},
		writes: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<RuleOne>("POST", "/autopilot/rules", a),
	}),
	tool({
		name: "rotate_rule_secret",
		title: "Rotate webhook rule secret",
		description:
			"Use it to replace the incoming webhook signing token of a webhook autopilot rule without deleting the rule. Invalidates the previous token immediately. Needs the tasks:write scope. Returns { rule, webhookSecret, webhookUrl } with the new one-time bearer token.",
		input: { ruleId },
		output: {
			rule: ruleView,
			webhookSecret: z.string(),
			webhookUrl: z.string().nullable(),
		},
		writes: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<RuleRotated>("POST", "/autopilot/rules/rotate-secret", a),
	}),
	tool({
		name: "update_rule",
		title: "Update autopilot rule",
		description:
			"Use it to change a rule or to turn it on or off (enabled). Pass ruleId and the fields to change; the rest stay, and the trigger cannot change (create a new rule). Turning a rule on clears its failure streak. Needs the tasks:write scope. Returns { before, after }: a second call with the values from before undoes it.",
		input: { ruleId, ...settings },
		output: { before: ruleView, after: ruleView },
		writes: true,
		idempotent: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<RuleChanged>("POST", "/autopilot/rules/update", a),
	}),
	tool({
		name: "delete_rule",
		title: "Delete autopilot rule",
		description:
			"Use it to remove a rule for good; to pause it, update_rule with enabled false instead. Tasks it started stay. Needs the tasks:write scope. Returns { rule } as it was, so create_rule with those values brings it back under a new id.",
		input: { ruleId },
		output: { rule: ruleView },
		writes: true,
		recover: RULE_RECOVERY,
		run: (c, a) => c.request<RuleDeleted>("POST", "/autopilot/rules/delete", a),
	}),
];
