/**
 * Connected workstations, Home Lab machines, and live `NodeDO` control tools
 * (`GET /api/v1/devices`, `POST /api/v1/devices/:deviceKey/register`,
 * `POST /api/v1/devices/:deviceKey/uplink-lease`,
 * `GET /api/v1/devices/:deviceKey/status`,
 * `POST /api/v1/devices/:deviceKey/commands`,
 * `POST /api/v1/devices/:deviceKey/commands/:commandId/cancel`), combined with
 * `DEVICE_KEY_TOOLS`.
 */
import { z } from "zod";
import { RUN_MODES } from "../../client/src/agentLiterals";
import type {
	CancelNodeCommandReply,
	DeviceList,
	DeviceView,
	NodeCommandEnqueueReply,
	NodeLiveStatus,
	NodeUplinkLeaseReply,
} from "../../client/src/deviceTypes";
import { READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";
import { DEVICE_KEY_TOOLS } from "./deviceKeyTools";

const deviceSchema = z.object({
	deviceKey: z.string().describe("Stable machine identifier"),
	name: z.string().describe("Machine host name"),
	platform: z.string(),
	arch: z.string(),
	online: z.boolean(),
	health: z.enum(["healthy", "elevated", "overloaded"]),
	healthReason: z.string().nullable(),
	heartbeatMs: z.number(),
	lastSeenAt: z.number(),
	workload: z.object({
		cpuLoadPct: z.number(),
		memUsedPct: z.number(),
		memUsedGb: z.number(),
		memTotalGb: z.number(),
		cpuCores: z.number(),
		activeSessions: z.number(),
		waitingSessions: z.number(),
		trackedSessions: z.number().optional(),
	}),
	sessionsTruncated: z.boolean().optional(),
	sessionVersion: z.string().optional(),
	sessions: z.array(
		z.object({
			id: z.string(),
			source: z.string(),
			project: z.string(),
			title: z.string(),
			status: z.string(),
			pendingQuestion: z.string().optional(),
		}),
	),
	maintenance: z.object({
		autoHeal: z.boolean(),
		throttled: z.boolean(),
		lastRunAt: z.number().optional(),
		lastSummary: z.string().optional(),
		archivedSessions: z.number().optional(),
		prunedWorktrees: z.number().optional(),
		reclaimedMb: z.number().optional(),
	}),
	barPrefs: z.object({
		visible: z.boolean(),
		showCpu: z.boolean(),
		showMem: z.boolean(),
		showLabel: z.boolean(),
	}),
	maintenanceRequested: z.boolean(),
	trustTier: z
		.enum(["ephemeral_sandbox", "personal_device", "remote_vm", "saas_connector"])
		.nullable()
		.optional(),
	modeCeiling: z.enum(RUN_MODES).nullable().optional(),
	publicKeyB64u: z.string().nullable().optional(),
});

const NODE_DEVICE_TOOLS = [
	tool({
		name: "list_devices",
		title: "List devices",
		description:
			"Use it to inspect the account's connected workstations and Home Lab machines: online status, CPU and active memory load, tracked multi-agent sessions across CodePanel/Claude/Antigravity/Codex, self-healing maintenance history, and Floating Flight Deck visibility. Returns devices (most recently seen first) and online count.",
		input: {
			deviceKey: z
				.string()
				.min(1)
				.max(64)
				.optional()
				.describe(
					"Read one device for its full report when sessionsTruncated is true. Otherwise up to 24 matches per device.",
				),
			source: z
				.string()
				.optional()
				.describe("Filter session summaries by tool, e.g. codex or claude-code"),
			project: z.string().optional().describe("Local folder name"),
			status: z
				.string()
				.optional()
				.describe("Session state, e.g. permission_needed. Device totals stay unfiltered."),
		},
		output: { devices: z.array(deviceSchema), online: z.number() },
		writes: false,
		recover: READ_RECOVERY,
		run: (c, args) => c.request<DeviceList>("GET", "/devices", args),
	}),
	tool({
		name: "register_device",
		title: "Enroll device node identity",
		description:
			"Registers or updates a universal node's Ed25519 public key and policy ceiling. Enrolling a new node, binding or rotating publicKeyB64u, changing trustTier, or raising modeCeiling above auto requires a signed-in session; API tokens may only refresh metadata on an already-enrolled node with a matching key.",
		input: {
			deviceKey: z.string().min(1).max(64).describe("Stable node identifier"),
			name: z.string().min(1).max(80).describe("Display name for the node"),
			platform: z
				.string()
				.min(1)
				.max(32)
				.describe("Operating system platform (e.g. darwin, linux)"),
			arch: z.string().min(1).max(32).describe("CPU architecture (e.g. arm64, x64)"),
			publicKeyB64u: z
				.string()
				.min(1)
				.max(128)
				.describe("Base64url 32-byte Ed25519 node public key"),
			trustTier: z
				.enum(["personal_device", "remote_vm", "saas_connector"])
				.optional()
				.describe("Node trust tier"),
			modeCeiling: z
				.enum(RUN_MODES)
				.optional()
				.describe("Maximum agent run mode allowed on this node"),
		},
		output: { device: deviceSchema },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, { deviceKey, ...body }) =>
			c.request<{ device: DeviceView }>(
				"POST",
				`/devices/${encodeURIComponent(deviceKey)}/register`,
				body,
			),
	}),
	tool({
		name: "mint_device_uplink_lease",
		title: "Mint node uplink WebSocket lease",
		description:
			"Mints a short-lived signed node-uplink WebSocket lease and target URL for an enrolled deviceKey.",
		input: {
			deviceKey: z.string().min(1).max(64).describe("Enrolled node identifier"),
		},
		output: {
			lease: z.string(),
			uplinkUrl: z.string(),
			expiresAt: z.number(),
		},
		writes: true,
		recover: READ_RECOVERY,
		run: (c, { deviceKey }) =>
			c.request<NodeUplinkLeaseReply>(
				"POST",
				`/devices/${encodeURIComponent(deviceKey)}/uplink-lease`,
				{},
			),
	}),
	tool({
		name: "get_device_status",
		title: "Get device NodeDO status",
		description:
			"Queries the live NodeDO status snapshot for an enrolled deviceKey: uplink online state, node metadata (including meta.lastSyncSeq when connected), tracked node sessions, pending outbox commands, and recent command results.",
		input: {
			deviceKey: z.string().min(1).max(64).describe("Stable device identifier"),
		},
		output: {
			ok: z.literal(true),
			deviceKey: z.string(),
			userId: z.string(),
			online: z.boolean(),
			meta: z.record(z.string(), z.unknown()).nullable(),
			sessions: z.array(z.record(z.string(), z.unknown())),
			pendingCommands: z.array(z.record(z.string(), z.unknown())),
			recentResults: z.array(z.record(z.string(), z.unknown())),
		},
		writes: false,
		recover: READ_RECOVERY,
		run: (c, { deviceKey }) =>
			c.request<NodeLiveStatus>("GET", `/devices/${encodeURIComponent(deviceKey)}/status`),
	}),
	tool({
		name: "send_device_command",
		title: "Send signed node command",
		description:
			"Queues and delivers a client-signed Ed25519 command envelope to an enrolled device's NodeDO outbox.",
		input: {
			v: z.literal(1).describe("Signed command envelope version (1)"),
			commandId: z.string().min(1).max(128).describe("Unique command identifier"),
			targetDeviceKey: z.string().min(1).max(64).describe("Target deviceKey"),
			signerKeyId: z.string().min(1).max(128).describe("Registered active signer keyId"),
			issuedAt: z.number().int().nonnegative().describe("Command issue timestamp (epoch ms)"),
			expiresAt: z.number().int().positive().describe("Command expiry timestamp (epoch ms)"),
			nonce: z.string().min(8).max(128).describe("Single-use anti-replay nonce"),
			payload: z.record(z.string(), z.unknown()).describe("Signed node command payload object"),
			signature: z
				.string()
				.min(1)
				.max(256)
				.describe("Base64url Ed25519 signature over canonical envelope"),
		},
		output: {
			ok: z.literal(true),
			commandId: z.string(),
			delivered: z.boolean(),
			duplicate: z.boolean(),
		},
		writes: true,
		recover: READ_RECOVERY,
		run: (c, command) =>
			c.request<NodeCommandEnqueueReply>(
				"POST",
				`/devices/${encodeURIComponent(command.targetDeviceKey)}/commands`,
				command,
			),
	}),
	tool({
		name: "cancel_device_command",
		title: "Cancel queued node command",
		description:
			"Cancels a queued signed command in a device's NodeDO outbox and notifies the active node uplink if connected.",
		input: {
			deviceKey: z.string().min(1).max(64).describe("Target deviceKey"),
			commandId: z.string().min(1).max(128).describe("Queued commandId to cancel"),
			reason: z.string().max(500).optional().describe("Optional cancellation reason"),
		},
		output: { ok: z.literal(true), cancelled: z.boolean() },
		writes: true,
		recover: READ_RECOVERY,
		run: (c, { deviceKey, commandId, reason }) =>
			c.request<CancelNodeCommandReply>(
				"POST",
				`/devices/${encodeURIComponent(deviceKey)}/commands/${encodeURIComponent(commandId)}/cancel`,
				reason !== undefined ? { reason } : {},
			),
	}),
];

export const DEVICE_TOOLS = [...NODE_DEVICE_TOOLS, ...DEVICE_KEY_TOOLS];
