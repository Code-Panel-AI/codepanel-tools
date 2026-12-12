import { expect, test } from "bun:test";
import { scopesNotGranted } from "./deviceLogin";

test("names the requested scopes an approval left out, in the order asked", () => {
	expect(scopesNotGranted("read tasks:write agents:write", ["read"])).toEqual([
		"tasks:write",
		"agents:write",
	]);
	expect(scopesNotGranted("read,tasks:write", ["tasks:write", "read", "budget:write"])).toEqual([]);
	expect(scopesNotGranted("read read tasks:write", ["read"])).toEqual(["tasks:write"]);
});

test("a login that asked for the server's default has nothing to compare", () => {
	expect(scopesNotGranted(undefined, ["read"])).toEqual([]);
});
