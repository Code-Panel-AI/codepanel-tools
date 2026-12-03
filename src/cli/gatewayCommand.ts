/**
 * `codepanel gateway`, `gateway set --account-id <id> --name <gateway>
 * [--stored-keys on|off]`,
 * `gateway on` and `gateway off`: the account's Cloudflare AI Gateway, the
 * model proxy's upstream (GET and POST /api/v1/autopilot/gateway), as the
 * MCP get_model_gateway and set_model_gateway tools. The gateway token is
 * entered in the browser only, so no command takes it.
 */
import type { ModelGateway, ModelGatewayChanged } from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type GatewayCommand =
	| { kind: "gateway" }
	| {
			kind: "gateway.set";
			accountId?: string;
			gatewayName?: string;
			enabled?: boolean;
			storedKeys?: boolean;
	  };

interface FlagReader {
	flag(name: string): string | undefined;
}

function onOff(value: string | undefined): boolean | undefined {
	if (value === undefined) return undefined;
	if (value === "on" || value === "off") return value === "on";
	throw new UsageError("--stored-keys takes on or off");
}

/** `positionals` are what follows `gateway`. */
export function parseGateway(positionals: string[], r: FlagReader): GatewayCommand {
	const [verb, ...rest] = positionals;
	noExtra(rest);
	switch (verb) {
		case undefined:
			return { kind: "gateway" };
		case "on":
		case "off":
			return { kind: "gateway.set", enabled: verb === "on" };
		case "set": {
			const accountId = r.flag("account-id");
			const gatewayName = r.flag("name");
			const storedKeys = onOff(r.flag("stored-keys"));
			if (accountId === undefined && gatewayName === undefined && storedKeys === undefined) {
				throw new UsageError("gateway set needs --account-id, --name and/or --stored-keys");
			}
			return { kind: "gateway.set", accountId, gatewayName, storedKeys };
		}
		default:
			throw new UsageError("expected gateway, or gateway set, on or off");
	}
}

export function executeGateway(command: GatewayCommand, client: CodePanelClient): Promise<unknown> {
	if (command.kind === "gateway") return client.request<ModelGateway>("GET", "/autopilot/gateway");
	const { kind: _kind, ...change } = command;
	return client.request<ModelGatewayChanged>("POST", "/autopilot/gateway", change);
}

function describe(view: ModelGateway): string {
	const where = view.accountId ? ` ${view.accountId}/${view.gatewayName}` : "";
	const keys = view.storedKeys ? " (stored keys)" : "";
	return `AI Gateway${where}${keys}: ${view.status}. ${view.message}`;
}

export function formatGateway(command: GatewayCommand, result: unknown): string {
	if (command.kind === "gateway") return describe(result as ModelGateway);
	return describe((result as ModelGatewayChanged).after);
}
