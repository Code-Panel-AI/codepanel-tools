import type { AdmissionRecord, SupervisionReport } from "@codepanel/client/designArtifactsClient";

export function formatAdmission(item: AdmissionRecord): string {
	const publication = item.published ? "status published" : "status not published";
	return [
		`#${item.prNumber} · ${item.baseSha.slice(0, 8)}…${item.headSha.slice(0, 8)} · ${item.author} · ${item.createdAt} · ${publication}`,
		`${item.decision.toUpperCase()} [${item.code}] ${item.reason}`,
		...(item.paths.length ? [`  Paths: ${item.paths.join(", ")}`] : []),
		...item.checks.map((c) => `  ${c.role} · ${c.decision} [${c.code}] ${c.reason}`),
		`  Next: ${item.nextAction}`,
	].join("\n");
}

export function formatSupervision({
	repo,
	policy,
	records,
	recurring,
	version,
	githubBranch,
}: SupervisionReport): string {
	const summary = policy
		? `${policy.baseBranch} · design ${policy.artifactId} v${policy.artifactVersion} · ${policy.checkName} (app ${policy.checkAppId})`
		: githubBranch
			? `GitHub rules · ${githubBranch} · repository writers · CI enforced at merge`
			: version
				? "Assignment revoked."
				: "No standing assignment. Configure admission in Designs.";
	const lines = [`${repo} · assignment v${version} · ${summary}`];
	if (policy) {
		lines.push(
			`  Authors: ${policy.authors.join(", ")}`,
			`  Scope: ${policy.writeScope.join(", ")}`,
		);
		if (policy.protectedPaths.length)
			lines.push(`  Protected: ${policy.protectedPaths.join(", ")}`);
	}
	for (const issue of recurring) lines.push(`  Repeated: ${issue.code} × ${issue.count}`);
	if (!records.length)
		lines.push("No decisions yet. Run codepanel governance refresh owner/name#pr.");
	return [...lines, ...records.map(formatAdmission)].join("\n");
}
