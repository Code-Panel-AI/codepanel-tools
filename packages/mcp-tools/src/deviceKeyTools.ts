/**
 * Device signing keys, sealed push tokens, and cursor sync MCP tools
 * (`GET|POST /api/v1/device-keys`, `POST /api/v1/device-keys/:keyId/revoke`,
 * `GET|POST /api/v1/push-tokens`, `POST /api/v1/push-tokens/:id/delete`,
 * `GET /api/v1/sync`).
 */
import { z } from "zod";
import type {
	DeletePushTokenReply,
	DeviceKeyList,
	DeviceKeyView,
	PushTestReply,
	PushTokenList,
	PushTokenView,
	SyncFeedReply,
} from "../../client/src/deviceTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

export const deviceKeySchema = z.object({
	id: z.string(),
	keyId: z.string(),
	deviceName: z.string(),
	publicKeyB64u: z.string(),
	encryptionPublicKeyB64u: z.string().nullable(),
	trustLevel: z.enum(["standard", "biometric"]),
	createdAt: z.number(),
	revokedAt: z.number().nullable(),
});

const pushTokenSchema = z.object({
	id: z.string(),
	deviceKeyId: z.string(),
	keyId: z.string(),
	platform: z.enum(["apns", "fcm", "webpush"]),
	sandbox: z.boolean(),
	createdAt: z.number(),
	updatedAt: z.number(),
});

const syncDeltaSchema = z.object({
	syncSeq: z.number(),
	topic: z.string(),
	entityType: z.enum(["project", "ticket", "session", "ask", "device", "notification"]),
	entityId: z.string(),
	op: z.enum(["upsert", "delete"]),
	payload: z.record(z.string(), z.unknown()).nullable(),
	at: z.number(),
});

export const DEVICE_KEY_TOOLS = [
	tool({
		name: "list_device_keys",
		title: "List device keys",
		description:
			"Lists registered Ed25519 signing keys and X25519 wrapping keys on the account with trust level (standard or biometric) and revocation timestamp.",
		input: {},
		output: { keys: z.array(deviceKeySchema) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<DeviceKeyList>("GET", "/device-keys"),
	}),
	tool({
		name: "register_device_key",
		title: "Register device signing key",
		description:
			"Registers a client Ed25519 signing key (and optional X25519 wrapping key) on the account. Enrolling signing keys requires a signed-in browser or app session (personal API tokens are refused with 403).",
		input: {
			keyId: z.string().min(1).max(128).describe("Client signing key identifier"),
			deviceName: z.string().min(1).max(120).describe("Human label for the client device"),
			publicKeyB64u: z
				.string()
				.min(1)
				.max(128)
				.describe("Base64url-encoded 32-byte Ed25519 public key"),
			encryptionPublicKeyB64u: z
				.string()
				.max(128)
				.nullable()
				.optional()
				.describe("Optional base64url-encoded 32-byte X25519 wrapping public key"),
			trustLevel: z
				.enum(["standard", "biometric"])
				.optional()
				.describe("Key trust level: standard or biometric (default standard)"),
		},
		output: { key: deviceKeySchema },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, args) => c.request<{ key: DeviceKeyView }>("POST", "/device-keys", args),
	}),
	tool({
		name: "revoke_device_key",
		title: "Revoke device key",
		description:
			"Revokes a registered client device key by keyId so NodeDO immediately rejects future commands signed by it and removes push tokens bound to that key. Requires a signed-in browser or app session (personal API tokens are refused with 403).",
		input: {
			keyId: z.string().min(1).max(128).describe("Client signing key identifier"),
		},
		output: { key: deviceKeySchema },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, { keyId }) =>
			c.request<{ key: DeviceKeyView }>("POST", `/device-keys/${encodeURIComponent(keyId)}/revoke`),
	}),
	tool({
		name: "list_push_tokens",
		title: "List native push tokens",
		description:
			"Lists registered APNs, FCM, and WebPush notification registrations on the account without returning any sealed plaintext token.",
		input: {},
		output: { tokens: z.array(pushTokenSchema) },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<PushTokenList>("GET", "/push-tokens"),
	}),
	tool({
		name: "register_push_token",
		title: "Register native push token",
		description:
			"Seals and stores a native APNs, FCM, or WebPush token bound to an active registered device signing key.",
		input: {
			keyId: z.string().min(1).max(128).describe("Active device key identifier"),
			platform: z.enum(["apns", "fcm", "webpush"]).describe("Push delivery platform"),
			token: z
				.string()
				.min(1)
				.max(4096)
				.describe("Native push registration token (sealed at rest)"),
			sandbox: z.boolean().optional().describe("Whether to target APNs sandbox"),
		},
		output: { token: pushTokenSchema },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, args) => c.request<{ token: PushTokenView }>("POST", "/push-tokens", args),
	}),
	tool({
		name: "delete_push_token",
		title: "Delete native push token",
		description: "Deletes a stored native push token registration by id.",
		input: {
			id: z.string().min(1).describe("Push token record UUID"),
		},
		output: { deleted: z.literal(true) },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, { id }) =>
			c.request<DeletePushTokenReply>("POST", `/push-tokens/${encodeURIComponent(id)}/delete`),
	}),
	tool({
		name: "test_push_notifications",
		title: "Send test native push notifications",
		description:
			"Dispatches a test native push notification to all active push tokens on the account and reports configured platforms, delivered count, and pruned unregistered tokens.",
		input: {
			title: z.string().min(1).max(120).optional().describe("Optional push title (for tls mode)"),
			body: z.string().min(1).max(500).optional().describe("Optional push body (for tls mode)"),
			encryption: z
				.enum(["tls", "e2ee_v1"])
				.optional()
				.describe("Payload mode: tls (default) or e2ee_v1 (redacts plaintext alert content)"),
		},
		output: {
			configuredPlatforms: z.array(z.enum(["apns", "fcm", "webpush"])),
			sent: z.number(),
			unregisteredRemoved: z.number(),
			skipped: z.number(),
			failed: z.number(),
			nextAction: z.string().optional(),
		},
		writes: true,
		recover: READ_RECOVERY,
		run: (c, args) => c.request<PushTestReply>("POST", "/push-tokens/test", args),
	}),
	tool({
		name: "get_sync_feed",
		title: "Read sync delta feed",
		description:
			"Reads monotonic cursor-ordered entity change deltas (user_sync_log) after afterSeq, optionally filtered by comma-separated topic names.",
		input: {
			afterSeq: z
				.number()
				.int()
				.nonnegative()
				.optional()
				.describe("Cursor sequence to read after (default 0)"),
			limit: z
				.number()
				.int()
				.min(1)
				.max(200)
				.optional()
				.describe("Maximum deltas to return (1-200)"),
			topics: z
				.string()
				.optional()
				.describe("Optional comma-separated topics filter (e.g. devices)"),
		},
		output: {
			deltas: z.array(syncDeltaSchema),
			nextSeq: z.number(),
			hasMore: z.boolean(),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, { afterSeq, limit, topics }) =>
			c.request<SyncFeedReply>("GET", "/sync", {
				...(afterSeq !== undefined ? { afterSeq: String(afterSeq) } : {}),
				...(limit !== undefined ? { limit: String(limit) } : {}),
				...(topics !== undefined ? { topics } : {}),
			}),
	}),
];
