/** `codepanel admin inbox --grouped`, `answer-group` and `resolve-group` (adminInboxGroupsCommand.ts runs them). */
import {
	ADMIN_INBOX_GROUP_FILTERS,
	type AdminInboxGroupFilter,
} from "@codepanel/client/adminInboxGroupsClient";
import type { FlagReader } from "./adminArgs";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type InboxGroupCommand =
	| { kind: "admin.inboxGroups"; status?: AdminInboxGroupFilter }
	| { kind: "admin.answerGroup"; key: string; body: string; resolve: boolean; reason: string }
	| { kind: "admin.resolveGroup"; key: string; reason: string };

const GROUP_KINDS: ReadonlySet<string> = new Set([
	"admin.inboxGroups",
	"admin.answerGroup",
	"admin.resolveGroup",
]);

export function isInboxGroupCommand(command: { kind: string }): command is InboxGroupCommand {
	return GROUP_KINDS.has(command.kind);
}

function statusFlag(r: FlagReader): AdminInboxGroupFilter | undefined {
	const value = r.flag("status");
	if (value === undefined) return undefined;
	const status = ADMIN_INBOX_GROUP_FILTERS.find((s) => s === value);
	if (!status)
		throw new UsageError(`--status must be one of ${ADMIN_INBOX_GROUP_FILTERS.join(", ")}`);
	return status;
}

function key(args: string[]): string {
	const [value, ...extra] = args;
	if (!value)
		throw new UsageError(
			"expected a group key, such as agent:get_review:gave_up (codepanel admin inbox --grouped lists them)",
		);
	noExtra(extra);
	return value;
}

/** `sub` is `inbox` (with --grouped), `answer-group` or `resolve-group`. */
export function parseInboxGroups(sub: string, args: string[], r: FlagReader): InboxGroupCommand {
	if (sub === "inbox") return { kind: "admin.inboxGroups", status: statusFlag(r) };
	if (sub === "resolve-group")
		return { kind: "admin.resolveGroup", key: key(args), reason: r.required("reason") };
	return {
		kind: "admin.answerGroup",
		key: key(args),
		body: r.required("body"),
		resolve: r.bool("resolve"),
		reason: r.required("reason"),
	};
}
