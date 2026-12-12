/**
 * `codepanel notifications` prints the account's open incidents (GET
 * /notifications, the MCP tool get_notifications): what is wrong, whether the
 * owner was emailed, and the next step. Each is emailed once, so an agent
 * relays it once too.
 */

import type { Notifications } from "@codepanel/client/apiTypes";

type Item = Notifications["items"][number];

const iso = (at: number) => new Date(at).toISOString();

function emailed(n: Item): string {
	if (n.emailStatus === "sent")
		return n.emailedAt === null ? "emailed" : `emailed ${iso(n.emailedAt)}`;
	if (n.emailStatus === "pending") return "email pending";
	return `not emailed (${n.emailNote ?? n.emailStatus})`;
}

function formatItem(n: Item): string {
	const seen = n.occurrences > 1 ? `, seen ${n.occurrences} times` : "";
	return [
		`${n.id}  ${n.kind}  since ${iso(n.since)}${seen}  ${emailed(n)}`,
		`  ${n.summary}`,
		`  fix: ${n.fixUrl}`,
		`  next: ${n.nextAction}`,
	].join("\n");
}

const SUPPRESSED: Record<string, string> = {
	bounce: "it bounced",
	complaint: "an email was reported as spam",
	unsubscribe_all: "it unsubscribed from everything",
};

/** A line saying no email reaches the owner, while that is so. */
function deliveryLine(result: Notifications): string[] {
	const { suppressed } = result.email;
	if (!suppressed) return [];
	const why = SUPPRESSED[suppressed.reason] ?? suppressed.reason;
	return [
		`No email reaches ${result.email.address ?? "the owner"}: ${why} (since ${iso(suppressed.since)}). The owner turns it back on in Settings → Notifications.`,
	];
}

export function formatNotifications(result: Notifications): string {
	const items =
		result.items.length === 0 ? ["No open notifications."] : result.items.map(formatItem);
	return [...deliveryLine(result), ...items].join("\n\n");
}
