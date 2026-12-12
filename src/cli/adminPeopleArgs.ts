/** `codepanel admin people` and `codepanel admin person` (adminPeopleFormat.ts prints them). */
import { ADMIN_PEOPLE_WINDOWS, type AdminPeopleWindow } from "@codepanel/client/adminPeopleClient";
import { noExtra } from "./tokens";
import { UsageError } from "./usageError";

export type PeopleCommand =
	| { kind: "admin.people"; since?: AdminPeopleWindow; cursor?: string }
	| { kind: "admin.person"; who: string };

interface FlagReader {
	flag(name: string): string | undefined;
}

function sinceFlag(r: FlagReader): AdminPeopleWindow | undefined {
	const value = r.flag("since");
	if (value === undefined) return undefined;
	const window = ADMIN_PEOPLE_WINDOWS.find((w) => w === value);
	if (!window) throw new UsageError(`--since must be one of ${ADMIN_PEOPLE_WINDOWS.join(", ")}`);
	return window;
}

/** `sub` is `people` or `person`. */
export function parsePeople(
	sub: "people" | "person",
	args: string[],
	r: FlagReader,
): PeopleCommand {
	if (sub === "people") {
		noExtra(args);
		return { kind: "admin.people", since: sinceFlag(r), cursor: r.flag("cursor") };
	}
	const [who, ...extra] = args;
	if (!who)
		throw new UsageError(
			"expected an account id or GitHub login (codepanel admin people lists them)",
		);
	noExtra(extra);
	return { kind: "admin.person", who };
}
