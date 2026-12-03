import { expect, test } from "bun:test";
import type { Repo } from "@codepanel/client/client";
import { formatRepos } from "./setupFormat";

function repo(settings: Partial<Repo["settings"]>): Repo {
	return {
		githubFullName: "acme/app",
		isActive: true,
		webhookId: "1",
		settings: { autoReview: true, ...settings },
	} as Repo;
}

test("a repository's line names auto-approve only while it is on", () => {
	expect(formatRepos([repo({ autoApproveOnPass: true })])).toBe(
		"acme/app  auto-review  auto-approve",
	);
	expect(formatRepos([repo({ autoApproveOnPass: false })])).toBe("acme/app  auto-review");
	expect(formatRepos([repo({})])).toBe("acme/app  auto-review");
});
