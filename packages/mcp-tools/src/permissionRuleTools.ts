/**
 * Standing permission rules (GET and POST /api/v1/autopilot/permissions, POST
 * /autopilot/permissions/remove): "Always allow in <repo>", one repository and
 * one exact command. Creating one needs `rules:write`, which no token gets
 * by default, since it widens what agents do without asking; listing needs
 * `read`, and removing one, which only narrows, `tasks:write`.
 */
import { z } from "zod";
import type {
	PermissionRuleCreated,
	PermissionRuleRemoved,
	PermissionRules,
} from "../../client/src/apiTypes";
import { READ_RECOVERY, RUN_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const rule = z.object({
	id: z.string().describe("Pass to remove_permission_rule"),
	repo: z.string().nullable().describe("owner/name; null if the repository was removed"),
	pattern: z.string().describe("The exact command it allows"),
	createdVia: z.string().describe("app, or the name of the token that made it"),
	createdAt: z.number().describe("Epoch ms"),
	runId: z.string().nullable().describe("The run whose permission it came from, if any"),
	interruptId: z.string().nullable(),
});

export const PERMISSION_RULE_TOOLS = [
	tool({
		name: "list_permission_rules",
		title: "List permission rules",
		description:
			"Use it to see which commands run without asking: the account's standing allows, each one repository and one exact command, newest first, with who made it and from which run's permission. Every run on the repository adds them to its rules; a preset's deny still wins. Returns { rules }.",
		input: {},
		output: { rules: z.array(rule) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<PermissionRules>("GET", "/autopilot/permissions"),
	}),
	tool({
		name: "always_allow",
		title: "Always allow a command",
		description:
			"Use it only when the owner asked for a command to run without asking from now on. Give runId and interruptId of a waiting or answered permission to run a command (get_run's waiting): its exact command becomes a standing allow in that run's repository, and the permission is allowed if it still waits and the token also holds interrupts:answer. Or give repo (owner/name) and command. A line of several commands, one with a *, or one the judge cannot read is refused: allow it once with answer_interrupt. Needs rules:write, which no token gets by default because it widens what agents may do; a tasks:write token is refused (missing_scope). The same rule again changes nothing (created: false). Returns { rule, created }. Undo with remove_permission_rule.",
		input: {
			runId: z.string().optional().describe("With interruptId: the run whose permission to keep"),
			interruptId: z.string().optional().describe("From get_run's waiting or interrupts"),
			repo: z
				.string()
				.optional()
				.describe("owner/name, with command, when no permission is behind it"),
			command: z.string().optional().describe("With repo: the exact command to allow"),
		},
		output: { rule, created: z.boolean().describe("False when the same rule already stood") },
		writes: true,
		idempotent: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const made = await c.request<PermissionRuleCreated>("POST", "/autopilot/permissions", a);
			// A runner on this machine reads the rule and the allowed permission now.
			await context?.localRunner?.wake().catch(() => false);
			return made;
		},
	}),
	tool({
		name: "remove_permission_rule",
		title: "Remove permission rule",
		description:
			"Use it to take back a standing allow: the command asks again on every run of the repository from the runner's next check. Removing only narrows what agents may do, so it needs tasks:write. Returns { before, after: null }.",
		input: { ruleId: z.string().describe("From list_permission_rules") },
		output: { before: rule, after: z.null() },
		writes: true,
		recover: RUN_RECOVERY,
		run: async (c, a, context) => {
			const removed = await c.request<PermissionRuleRemoved>(
				"POST",
				"/autopilot/permissions/remove",
				a,
			);
			await context?.localRunner?.wake().catch(() => false);
			return removed;
		},
	}),
];
