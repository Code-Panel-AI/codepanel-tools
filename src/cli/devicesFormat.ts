/**
 * Human-readable output formatters for `codepanel devices` subcommands.
 */
import type {
	CancelNodeCommandReply,
	DeletePushTokenReply,
	DeviceKeyList,
	DeviceKeyView,
	DeviceList,
	DeviceView,
	NodeCommandEnqueueReply,
	NodeLiveStatus,
	NodeUplinkLeaseReply,
	PushTestReply,
	PushTokenList,
	PushTokenView,
	SyncFeedReply,
} from "@codepanel/client/deviceTypes";

function formatKeyResult(rec: Record<string, unknown>, raw: unknown): string | undefined {
	if ("keys" in rec) {
		const { keys } = raw as DeviceKeyList;
		if (keys.length === 0) return "No device keys registered.";
		return keys
			.map(
				(k) =>
					`${k.keyId} (${k.deviceName}) · ${k.trustLevel}${k.revokedAt ? " · revoked" : " · active"}`,
			)
			.join("\n");
	}
	if ("key" in rec) {
		const { key } = raw as { key: DeviceKeyView };
		const state = key.revokedAt ? "Revoked" : "Registered";
		return `${state} device key ${key.keyId} (${key.deviceName}) · ${key.trustLevel}.`;
	}
	return undefined;
}

function formatPushAndSyncResult(rec: Record<string, unknown>, raw: unknown): string | undefined {
	if ("tokens" in rec) {
		const { tokens } = raw as PushTokenList;
		if (tokens.length === 0) return "No push tokens registered.";
		return tokens
			.map((t) => `${t.id} · ${t.platform}${t.sandbox ? " (sandbox)" : ""} · key ${t.keyId}`)
			.join("\n");
	}
	if ("token" in rec) {
		const { token } = raw as { token: PushTokenView };
		return `Registered ${token.platform} push token ${token.id} for key ${token.keyId}.`;
	}
	if ("deleted" in rec) {
		const r = raw as DeletePushTokenReply;
		return r.deleted ? "Push token deleted." : "Push token not found.";
	}
	if ("configuredPlatforms" in rec) {
		const r = raw as PushTestReply;
		const platforms = r.configuredPlatforms.length > 0 ? r.configuredPlatforms.join(", ") : "none";
		const base = `Push test (${platforms}): sent=${r.sent}, removed=${r.unregisteredRemoved}, skipped=${r.skipped}, failed=${r.failed}`;
		return r.nextAction ? `${base}\nNext: ${r.nextAction}` : base;
	}
	if ("deltas" in rec) {
		const feed = raw as SyncFeedReply;
		if (feed.deltas.length === 0) return `No sync deltas after seq ${feed.nextSeq}.`;
		return [
			...feed.deltas.map((d) => `#${d.syncSeq} [${d.topic}] ${d.op} ${d.entityType}:${d.entityId}`),
			`nextSeq=${feed.nextSeq} hasMore=${feed.hasMore}`,
		].join("\n");
	}
	return undefined;
}

function formatNodeResult(rec: Record<string, unknown>, raw: unknown): string | undefined {
	if ("device" in rec) {
		const { device } = raw as { device: DeviceView };
		return `Enrolled ${device.name} (${device.deviceKey}) · tier=${device.trustTier ?? "personal_device"} · ceiling=${device.modeCeiling ?? "auto"}`;
	}
	if ("uplinkUrl" in rec) {
		const lease = raw as NodeUplinkLeaseReply;
		return `Uplink URL: ${lease.uplinkUrl}\nExpires: ${new Date(lease.expiresAt).toISOString()}`;
	}
	if ("pendingCommands" in rec) {
		const s = raw as NodeLiveStatus;
		return `${s.deviceKey} · ${s.online ? "online" : "offline"} · ${s.sessions.length} sessions · ${s.pendingCommands.length} pending`;
	}
	if ("commandId" in rec) {
		const c = raw as NodeCommandEnqueueReply;
		return `Command ${c.commandId} · delivered=${c.delivered} · duplicate=${c.duplicate}`;
	}
	if ("cancelled" in rec) {
		const c = raw as CancelNodeCommandReply;
		return c.cancelled ? "Command cancelled." : "Command was no longer pending.";
	}
	return undefined;
}

export function formatDevices(result: unknown, filtered = false): string {
	if (result && typeof result === "object") {
		const rec = result as Record<string, unknown>;
		const matched =
			formatKeyResult(rec, result) ??
			formatPushAndSyncResult(rec, result) ??
			formatNodeResult(rec, result);
		if (matched !== undefined) return matched;
	}
	const { devices } = result as DeviceList;
	if (devices.length === 0) {
		return "No devices have checked in for this account yet. Open the CodePanel desktop app to connect this machine.";
	}
	return devices
		.map((d) => {
			const state = d.online ? "online" : "offline";
			const wait = d.workload.waitingSessions > 0 ? `, ${d.workload.waitingSessions} waiting` : "";
			const deck = d.barPrefs.visible ? "deck on" : "deck hidden";
			const heal = d.maintenance.autoHeal ? "auto-heal on" : "auto-heal off";
			if (filtered) {
				return [
					`${d.name} · ${state} · ${d.sessions.length} matching summaries${d.sessionsTruncated ? ` · more with --device-key ${d.deviceKey}` : ""}`,
					...d.sessions.map((s) => `${s.source} · ${s.project} · ${s.status} · ${s.id}`),
				].join("\n");
			}
			return `${d.name} (${d.deviceKey}) ${state} · ${d.platform}/${d.arch} · CPU ${d.workload.cpuLoadPct}% · RAM ${d.workload.memUsedPct}% · ${d.workload.activeSessions} active${wait} · ${deck}, ${heal}`;
		})
		.join("\n");
}
