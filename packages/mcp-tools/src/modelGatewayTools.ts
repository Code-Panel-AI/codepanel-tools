/**
 * The account's Cloudflare AI Gateway, the model proxy's upstream (GET and
 * POST /api/v1/autopilot/gateway). The gateway token is a secret the owner
 * enters in the browser; no tool takes or returns it.
 */
import { z } from "zod";
import type { ModelGateway, ModelGatewayChanged } from "../../client/src/apiTypes";
import { GATEWAY_RECOVERY, READ_RECOVERY } from "./agentAppRecovery";
import { tool } from "./define";

const gatewayView = z.object({
	status: z
		.enum(["not_set", "off", "needs_token", "on"])
		.describe(
			"on: calls go through the gateway; needs_token: on, but direct until the owner enters its token",
		),
	accountId: z.string().nullable(),
	gatewayName: z.string().nullable(),
	enabled: z.boolean(),
	storedKeys: z
		.boolean()
		.describe("The gateway holds the provider keys: calls send none and never go direct"),
	hasToken: z
		.boolean()
		.describe("Whether the owner saved the gateway token; the token itself is never returned"),
	tokenSetAt: z.number().nullable(),
	updatedAt: z.number().nullable(),
	providers: z.array(z.string()).describe("Providers whose own-key calls take the gateway"),
	message: z.string(),
});

export const MODEL_GATEWAY_TOOLS = [
	tool({
		name: "get_model_gateway",
		title: "Get AI Gateway",
		description:
			"Use it to see whether agent app model calls go through the account's Cloudflare AI Gateway or straight to each provider. Returns status (not_set|off|needs_token|on), accountId, gatewayName, enabled, hasToken (never the token), the providers routed through it, and message. A run's own counts are get_run's run.gateway: calls, fallbacks (gateway unreachable, sent direct) and cacheHits (answered from the gateway's cache, charged $0).",
		input: {},
		output: { ...gatewayView.shape },
		writes: false,
		recover: READ_RECOVERY,
		run: (c) => c.request<ModelGateway>("GET", "/autopilot/gateway"),
	}),
	tool({
		name: "set_model_gateway",
		title: "Set AI Gateway",
		description:
			"Use it to route agent app model calls through a Cloudflare AI Gateway, or to turn it off. Sets accountId (32 hex), gatewayName (the gateway's id in Cloudflare), enabled and/or storedKeys (true when the gateway holds the provider keys itself: calls then send no key, need none saved in CodePanel, never go direct and never run on credits). Only calls on the owner's own keys to the providers the model_gateway setting lists take it; CodePanel credits always go direct. The gateway is used only once its token is saved, which the owner does in the browser (Settings → Provider keys); a new accountId or gatewayName drops the saved token for that reason. Needs agents:write. Returns { before, after }, so one more call with before's values undoes it.",
		input: {
			accountId: z
				.string()
				.optional()
				.describe("The Cloudflare account id: 32 characters, 0-9 and a-f"),
			gatewayName: z.string().optional().describe("The gateway's id as Cloudflare shows it"),
			enabled: z
				.boolean()
				.optional()
				.describe("false sends every call direct; the settings are kept"),
			storedKeys: z
				.boolean()
				.optional()
				.describe("true when the gateway holds the provider keys (Cloudflare BYOK)"),
		},
		output: { before: gatewayView, after: gatewayView },
		writes: true,
		idempotent: true,
		recover: GATEWAY_RECOVERY,
		run: (c, a) => c.request<ModelGatewayChanged>("POST", "/autopilot/gateway", a),
	}),
];
