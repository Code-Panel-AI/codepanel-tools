import { describe, expect, test } from "bun:test";
import { parseGateway } from "./gatewayCommand";
import { UsageError } from "./usageError";

const flags = (values: Record<string, string>) => ({ flag: (name: string) => values[name] });

describe("codepanel gateway", () => {
	test("set takes --stored-keys on or off, alone or with the gateway's names", () => {
		expect(parseGateway(["set"], flags({ "stored-keys": "on" }))).toEqual({
			kind: "gateway.set",
			accountId: undefined,
			gatewayName: undefined,
			storedKeys: true,
		});
		const both = parseGateway(["set"], flags({ name: "agents", "stored-keys": "off" }));
		expect(both).toMatchObject({ gatewayName: "agents", storedKeys: false });
	});

	test("set refuses another --stored-keys value, and nothing to set", () => {
		expect(() => parseGateway(["set"], flags({ "stored-keys": "yes" }))).toThrow(UsageError);
		expect(() => parseGateway(["set"], flags({}))).toThrow(UsageError);
	});
});
