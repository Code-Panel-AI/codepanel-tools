/**
 * Shared client types for connected workstations & Home Lab devices
 * (`GET /api/v1/devices`, `PATCH /api/v1/devices/:deviceKey`,
 * `POST /api/v1/devices/:deviceKey/maintenance`, plus Slice 2B node
 * enrollment, device signing keys, push tokens, and cursor sync).
 */

import type { RunMode } from "./agentLiterals";

export type DeviceHealth = "healthy" | "elevated" | "overloaded";
export type NodeTrustTierView =
	| "ephemeral_sandbox"
	| "personal_device"
	| "remote_vm"
	| "saas_connector";
/** Notification-only rows must never authorize a signed command. */
export const ALERT_KEY_PREFIX = "cp_alert_v1_";
const ALERT_UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export function isAlertKey(id: string, deviceName: string) {
	if (id.startsWith(ALERT_KEY_PREFIX)) return ALERT_UUID.test(id.slice(ALERT_KEY_PREFIX.length));
	// Only recognize preview clients by their complete registration. People choose arbitrary signing key IDs.
	return (
		(deviceName === "iPhone alerts" || deviceName === "Browser alerts") &&
		id.startsWith("phone-") &&
		ALERT_UUID.test(id.slice("phone-".length))
	);
}
export type DeviceKeyTrustLevelView = "standard" | "biometric";
export type PushPlatformView = "apns" | "fcm" | "webpush";
export type SyncEntityTypeView =
	| "project"
	| "ticket"
	| "session"
	| "ask"
	| "device"
	| "notification";
export type SyncOpView = "upsert" | "delete";

export interface DeviceWorkload {
	cpuLoadPct: number;
	memUsedPct: number;
	memUsedGb: number;
	memTotalGb: number;
	cpuCores: number;
	activeSessions: number;
	waitingSessions: number;
	trackedSessions?: number;
}

export const DEVICE_SESSION_LIMIT = 500;

export interface DeviceSessionSummary {
	id: string;
	source: string;
	project: string;
	title: string;
	status: string;
	pendingQuestion?: string;
}

export interface DeviceMaintenanceState {
	autoHeal: boolean;
	throttled: boolean;
	lastRunAt?: number;
	lastSummary?: string;
	archivedSessions?: number;
	prunedWorktrees?: number;
	reclaimedMb?: number;
}

export interface DeviceBarPrefs {
	visible: boolean;
	showCpu: boolean;
	showMem: boolean;
	showLabel: boolean;
}

export interface DeviceView {
	deviceKey: string;
	name: string;
	platform: string;
	arch: string;
	online: boolean;
	health: DeviceHealth;
	healthReason: string | null;
	heartbeatMs: number;
	lastSeenAt: number;
	workload: DeviceWorkload;
	sessions: DeviceSessionSummary[];
	sessionsTruncated?: boolean;
	sessionVersion?: string;
	maintenance: DeviceMaintenanceState;
	barPrefs: DeviceBarPrefs;
	maintenanceRequested: boolean;
	trustTier?: NodeTrustTierView | null;
	modeCeiling?: RunMode | null;
	publicKeyB64u?: string | null;
}

export interface DeviceList {
	devices: DeviceView[];
	online: number;
}

export interface DeviceKeyView {
	purpose?: "alerts" | "signing";
	id: string;
	keyId: string;
	deviceName: string;
	publicKeyB64u: string;
	encryptionPublicKeyB64u: string | null;
	trustLevel: DeviceKeyTrustLevelView;
	createdAt: number;
	revokedAt: number | null;
}

export interface DeviceKeyList {
	keys: DeviceKeyView[];
}

export interface PushTokenView {
	id: string;
	deviceKeyId: string;
	keyId: string;
	platform: PushPlatformView;
	sandbox: boolean;
	createdAt: number;
	updatedAt: number;
}

export interface PushTokenList {
	configuredPlatforms?: PushPlatformView[];
	webPushPublicKey?: string;
	tokens: PushTokenView[];
}

export interface NodeUplinkLeaseReply {
	lease: string;
	uplinkUrl: string;
	expiresAt: number;
}

export interface NodeLiveStatus {
	ok: true;
	deviceKey: string;
	userId: string;
	online: boolean;
	meta: Record<string, unknown> | null;
	sessions: Record<string, unknown>[];
	pendingCommands: Record<string, unknown>[];
	recentResults: Record<string, unknown>[];
}

export interface SyncDeltaEntry {
	syncSeq: number;
	topic: string;
	entityType: SyncEntityTypeView;
	entityId: string;
	op: SyncOpView;
	payload: Record<string, unknown> | null;
	at: number;
}

export interface SyncFeedReply {
	deltas: SyncDeltaEntry[];
	nextSeq: number;
	hasMore: boolean;
}

export interface NodeCommandEnqueueReply {
	ok: true;
	commandId: string;
	delivered: boolean;
	duplicate: boolean;
}

export interface CancelNodeCommandReply {
	ok: true;
	cancelled: boolean;
}

export interface DeletePushTokenReply {
	deleted: true;
}

export interface PushTestReply {
	configuredPlatforms: PushPlatformView[];
	sent: number;
	unregisteredRemoved: number;
	skipped: number;
	failed: number;
	nextAction?: string;
}
