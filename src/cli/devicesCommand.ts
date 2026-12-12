/**
 * `codepanel devices`: connected workstations, Home Lab machines, device signing
 * keys, native push tokens, cursor sync, and live `NodeDO` control.
 */
import { RUN_MODES, type RunMode } from "@codepanel/client/agentLiterals";
import type { CodePanelClient } from "@codepanel/client/client";
import type {
	CancelNodeCommandReply,
	DeletePushTokenReply,
	DeviceKeyList,
	DeviceKeyTrustLevelView,
	DeviceKeyView,
	DeviceList,
	DeviceView,
	NodeCommandEnqueueReply,
	NodeLiveStatus,
	NodeUplinkLeaseReply,
	PushPlatformView,
	PushTestReply,
	PushTokenList,
	PushTokenView,
	SyncFeedReply,
} from "@codepanel/client/deviceTypes";
import { formatDevices } from "./devicesFormat";
import { readSource } from "./input";
import { noExtra, type Reader } from "./tokens";
import { UsageError } from "./usageError";

export { formatDevices };

const ENROLL_TIERS = ["personal_device", "remote_vm", "saas_connector"] as const;
type EnrollTier = (typeof ENROLL_TIERS)[number];
const TRUST_LEVELS: readonly DeviceKeyTrustLevelView[] = ["standard", "biometric"];
const PUSH_PLATFORMS: readonly PushPlatformView[] = ["apns", "fcm", "webpush"];

function enumFlag<T extends string>(
	flagName: string,
	raw: string | undefined,
	allowed: readonly T[],
): T | undefined {
	if (raw === undefined) return undefined;
	if (!(allowed as readonly string[]).includes(raw)) {
		throw new UsageError(`--${flagName} must be one of: ${allowed.join(", ")}`);
	}
	return raw as T;
}

export type DevicesCommand =
	| { kind: "devices"; deviceKey?: string; source?: string; project?: string; status?: string }
	| { kind: "devices.keys" }
	| {
			kind: "devices.registerKey";
			keyId: string;
			deviceName: string;
			publicKeyB64u: string;
			encryptionPublicKeyB64u?: string;
			trustLevel?: DeviceKeyTrustLevelView;
	  }
	| { kind: "devices.revokeKey"; keyId: string }
	| { kind: "devices.pushTokens" }
	| {
			kind: "devices.registerPushToken";
			keyId: string;
			platform: PushPlatformView;
			token: string;
			sandbox: boolean;
	  }
	| { kind: "devices.deletePushToken"; id: string }
	| { kind: "devices.testPush"; title?: string; body?: string }
	| {
			kind: "devices.register";
			deviceKey: string;
			name: string;
			platform: string;
			arch: string;
			publicKeyB64u: string;
			trustTier?: EnrollTier;
			modeCeiling?: RunMode;
	  }
	| { kind: "devices.uplinkLease"; deviceKey: string }
	| { kind: "devices.status"; deviceKey: string }
	| { kind: "devices.sendCommand"; deviceKey: string; commandJson?: string; file?: string }
	| { kind: "devices.cancel"; deviceKey: string; commandId: string; reason?: string }
	| { kind: "devices.sync"; afterSeq?: string; limit?: string; topics?: string };

function needReader(r: Reader | undefined, msg: string): Reader {
	if (!r) throw new UsageError(msg);
	return r;
}

function needArg(value: string | undefined, msg: string): string {
	if (!value) throw new UsageError(msg);
	return value;
}

function parseRegisterNode(rest: string[], r: Reader | undefined): DevicesCommand {
	const [deviceKey, ...extra] = rest;
	noExtra(extra);
	const key = needArg(deviceKey, "codepanel devices register <deviceKey> needs a deviceKey");
	const reader = needReader(r, "codepanel devices register requires flags");
	const trustTier = enumFlag("trust-tier", reader.flag("trust-tier"), ENROLL_TIERS);
	const modeCeiling = enumFlag("mode-ceiling", reader.flag("mode-ceiling"), RUN_MODES);
	return {
		kind: "devices.register",
		deviceKey: key,
		name: reader.required("name"),
		platform: reader.required("platform"),
		arch: reader.required("arch"),
		publicKeyB64u: reader.required("public-key"),
		...(trustTier ? { trustTier } : {}),
		...(modeCeiling ? { modeCeiling } : {}),
	};
}

function parseKeySub(sub: string, rest: string[], r: Reader | undefined): DevicesCommand | null {
	if (sub === "keys") {
		noExtra(rest);
		return { kind: "devices.keys" };
	}
	if (sub === "register-key") {
		const [keyId, ...extra] = rest;
		noExtra(extra);
		const key = needArg(keyId, "codepanel devices register-key <keyId> needs a keyId");
		const reader = needReader(r, "codepanel devices register-key requires flags");
		const encKey = reader.flag("enc-key");
		const trustLevel = enumFlag("trust-level", reader.flag("trust-level"), TRUST_LEVELS);
		return {
			kind: "devices.registerKey",
			keyId: key,
			deviceName: reader.required("name"),
			publicKeyB64u: reader.required("public-key"),
			...(encKey ? { encryptionPublicKeyB64u: encKey } : {}),
			...(trustLevel ? { trustLevel } : {}),
		};
	}
	if (sub === "revoke-key") {
		const [keyId, ...extra] = rest;
		noExtra(extra);
		return {
			kind: "devices.revokeKey",
			keyId: needArg(keyId, "codepanel devices revoke-key <keyId> needs a keyId"),
		};
	}
	return null;
}

function parsePushAndSyncSub(
	sub: string,
	rest: string[],
	r: Reader | undefined,
): DevicesCommand | null {
	if (sub === "push-tokens") {
		noExtra(rest);
		return { kind: "devices.pushTokens" };
	}
	if (sub === "register-push-token") {
		noExtra(rest);
		const reader = needReader(r, "codepanel devices register-push-token requires flags");
		const platform = enumFlag("platform", reader.required("platform"), PUSH_PLATFORMS);
		return {
			kind: "devices.registerPushToken",
			keyId: reader.required("key-id"),
			platform: platform ?? "apns",
			token: reader.required("token"),
			sandbox: reader.bool("sandbox"),
		};
	}
	if (sub === "delete-push-token") {
		const [id, ...extra] = rest;
		noExtra(extra);
		return {
			kind: "devices.deletePushToken",
			id: needArg(id, "codepanel devices delete-push-token <id> needs an id"),
		};
	}
	if (sub === "sync") {
		noExtra(rest);
		const afterSeq = r?.flag("after");
		const limit = r?.flag("limit");
		const topics = r?.flag("topics");
		return {
			kind: "devices.sync",
			...(afterSeq ? { afterSeq } : {}),
			...(limit ? { limit } : {}),
			...(topics ? { topics } : {}),
		};
	}
	return null;
}

function parseNodeCommandSub(
	sub: string,
	rest: string[],
	r: Reader | undefined,
): DevicesCommand | null {
	if (sub === "send-command") {
		const [deviceKey, ...extra] = rest;
		noExtra(extra);
		const key = needArg(
			deviceKey,
			"codepanel devices send-command <deviceKey> --command <json> | --file <path|->",
		);
		const commandJson = r?.flag("command");
		const file = r?.flag("file");
		if (!commandJson && !file) {
			throw new UsageError("give the signed command via --command <json> or --file <path|->");
		}
		return {
			kind: "devices.sendCommand",
			deviceKey: key,
			...(commandJson ? { commandJson } : {}),
			...(file ? { file } : {}),
		};
	}
	if (sub === "cancel") {
		const [deviceKey, commandId, ...extra] = rest;
		noExtra(extra);
		if (!deviceKey || !commandId) {
			throw new UsageError("codepanel devices cancel <deviceKey> <commandId> [--reason <text>]");
		}
		const reason = r?.flag("reason");
		return {
			kind: "devices.cancel",
			deviceKey,
			commandId,
			...(reason !== undefined ? { reason } : {}),
		};
	}
	return null;
}

export function parseDevices(positionals: string[], r?: Reader): DevicesCommand {
	const [sub, ...rest] = positionals;
	if (!sub)
		return {
			kind: "devices",
			deviceKey: r?.flag("device-key"),
			source: r?.flag("source"),
			project: r?.flag("project"),
			status: r?.flag("status"),
		};
	if (sub === "register") return parseRegisterNode(rest, r);
	if (sub === "test-push") {
		noExtra(rest);
		const title = r?.flag("title");
		const body = r?.flag("body");
		return { kind: "devices.testPush", ...(title ? { title } : {}), ...(body ? { body } : {}) };
	}
	if (sub === "uplink-lease" || sub === "status") {
		const [deviceKey, ...extra] = rest;
		noExtra(extra);
		const key = needArg(deviceKey, `codepanel devices ${sub} <deviceKey> needs a deviceKey`);
		return sub === "uplink-lease"
			? { kind: "devices.uplinkLease", deviceKey: key }
			: { kind: "devices.status", deviceKey: key };
	}
	const matched =
		parseKeySub(sub, rest, r) ??
		parsePushAndSyncSub(sub, rest, r) ??
		parseNodeCommandSub(sub, rest, r);
	if (matched) return matched;
	throw new UsageError(`unknown devices subcommand: ${sub}`);
}

function parseCommandJson(raw: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			throw new UsageError("signed command JSON must be a JSON object");
		}
		return parsed as Record<string, unknown>;
	} catch (err) {
		if (err instanceof UsageError) throw err;
		throw new UsageError("signed command JSON is not valid JSON");
	}
}

async function executeNodeControl(
	command: DevicesCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "devices.register") {
		return client.request<{ device: DeviceView }>(
			"POST",
			`/devices/${encodeURIComponent(command.deviceKey)}/register`,
			{
				name: command.name,
				platform: command.platform,
				arch: command.arch,
				publicKeyB64u: command.publicKeyB64u,
				...(command.trustTier ? { trustTier: command.trustTier } : {}),
				...(command.modeCeiling ? { modeCeiling: command.modeCeiling } : {}),
			},
		);
	}
	if (command.kind === "devices.uplinkLease") {
		return client.request<NodeUplinkLeaseReply>(
			"POST",
			`/devices/${encodeURIComponent(command.deviceKey)}/uplink-lease`,
			{},
		);
	}
	if (command.kind === "devices.status") {
		return client.request<NodeLiveStatus>(
			"GET",
			`/devices/${encodeURIComponent(command.deviceKey)}/status`,
		);
	}
	if (command.kind === "devices.sendCommand") {
		const raw = command.commandJson ?? (await readSource(command.file ?? "-"));
		return client.request<NodeCommandEnqueueReply>(
			"POST",
			`/devices/${encodeURIComponent(command.deviceKey)}/commands`,
			parseCommandJson(raw),
		);
	}
	if (command.kind === "devices.cancel") {
		return client.request<CancelNodeCommandReply>(
			"POST",
			`/devices/${encodeURIComponent(command.deviceKey)}/commands/${encodeURIComponent(command.commandId)}/cancel`,
			command.reason !== undefined ? { reason: command.reason } : {},
		);
	}
	return null;
}

function executePushAndSync(
	command: DevicesCommand,
	client: CodePanelClient,
): Promise<unknown> | null {
	if (command.kind === "devices.pushTokens")
		return client.request<PushTokenList>("GET", "/push-tokens");
	if (command.kind === "devices.registerPushToken") {
		return client.request<{ token: PushTokenView }>("POST", "/push-tokens", {
			keyId: command.keyId,
			platform: command.platform,
			token: command.token,
			sandbox: command.sandbox,
		});
	}
	if (command.kind === "devices.deletePushToken") {
		return client.request<DeletePushTokenReply>(
			"POST",
			`/push-tokens/${encodeURIComponent(command.id)}/delete`,
		);
	}
	if (command.kind === "devices.testPush") {
		return client.request<PushTestReply>("POST", "/push-tokens/test", {
			...(command.title ? { title: command.title } : {}),
			...(command.body ? { body: command.body } : {}),
		});
	}
	if (command.kind === "devices.sync") {
		return client.request<SyncFeedReply>("GET", "/sync", {
			...(command.afterSeq ? { afterSeq: command.afterSeq } : {}),
			...(command.limit ? { limit: command.limit } : {}),
			...(command.topics ? { topics: command.topics } : {}),
		});
	}
	return null;
}

export async function executeDevices(
	command: DevicesCommand,
	client: CodePanelClient,
): Promise<unknown> {
	if (command.kind === "devices")
		return client.request<DeviceList>("GET", "/devices", {
			deviceKey: command.deviceKey,
			source: command.source,
			project: command.project,
			status: command.status,
		});
	if (command.kind === "devices.keys") return client.request<DeviceKeyList>("GET", "/device-keys");
	if (command.kind === "devices.registerKey") {
		return client.request<{ key: DeviceKeyView }>("POST", "/device-keys", {
			keyId: command.keyId,
			deviceName: command.deviceName,
			publicKeyB64u: command.publicKeyB64u,
			...(command.encryptionPublicKeyB64u
				? { encryptionPublicKeyB64u: command.encryptionPublicKeyB64u }
				: {}),
			...(command.trustLevel ? { trustLevel: command.trustLevel } : {}),
		});
	}
	if (command.kind === "devices.revokeKey") {
		return client.request<{ key: DeviceKeyView }>(
			"POST",
			`/device-keys/${encodeURIComponent(command.keyId)}/revoke`,
		);
	}
	return executePushAndSync(command, client) ?? executeNodeControl(command, client);
}
