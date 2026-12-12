import type {
	CodePanelClient,
	ConnectableRepo,
	KeyStatus,
	Model,
	Panel,
	Repo,
	ReviewBlocker,
	RoleSummary,
} from "@codepanel/client/client";
/** Panel subcommands default to the user's default panel. */
export async function panelIdOrDefault(client: CodePanelClient, panelId?: string): Promise<string> {
	if (panelId) return panelId;
	const panels = await client.listPanels();
	const chosen = panels.find((p) => p.isDefault) ?? panels[0];
	if (!chosen)
		throw new Error("No review panel yet. Add a provider key in Settings → Provider keys first.");
	return chosen.id;
}

/** Whether reviews will run, then each blocker with where it is cleared. */
function readinessLines(r: { ready: boolean; blockers: ReviewBlocker[] }): string[] {
	if (r.ready) return ["Ready for eligible pull requests."];
	const who = {
		api: "agent",
		browser: "person, in the browser",
		github: "person, on GitHub",
	} as const;
	return [
		"Not ready yet:",
		...r.blockers.map((b) => `- ${b.message} Next (${who[b.fixIn]}): ${b.nextAction}`),
	];
}

/** A read reports only what CodePanel can verify before a pull request opens. */
export function readinessText(
	r: Awaited<ReturnType<CodePanelClient["getReviewReadiness"]>>,
): string {
	const webhook = r.webhookInstalled ? "webhook recorded" : "no webhook recorded";
	const next = r.ready ? [r.nextAction] : [];
	return [`${r.repo} · ${webhook}`, ...readinessLines(r), ...next].join("\n");
}

/** The connect result, then what the repository still needs for agents, if anything. */
export function connectedText(c: Awaited<ReturnType<CodePanelClient["connectRepo"]>>): string {
	const next = c.nextSteps.map((step) => `Next: ${step}`);
	const hook = c.webhookInstalled ? "webhook installed" : "no webhook recorded";
	return [`Connected ${c.fullName}; ${hook}.`, ...readinessLines(c), ...next].join("\n");
}

/** `repos setup`: what this call did, whether reviews will run, and how to undo the panel. */
export function setUpText(s: Awaited<ReturnType<CodePanelClient["setUpReviews"]>>): string {
	const connected = {
		connected: "Connected",
		already_connected: "Already connected:",
		not_connected: "Not connected:",
	}[s.connected];
	const panel = s.panel
		? [`Panel: ${s.panel.unchanged ? "unchanged" : s.panel.changes.join("; ") || "applied"}.`]
		: [];
	// The undo is of the panel as this call found it, printed only when this call changed it: a repeat's would undo nothing.
	const undo =
		s.undo && s.panel && !s.panel.unchanged
			? [`Undo (save to a file for codepanel panel restore --file): ${JSON.stringify(s.undo)}`]
			: [];
	return [
		`${connected} ${s.repo}.`,
		...panel,
		...readinessLines(s),
		...s.nextSteps.map((x) => `Next: ${x}`),
		...undo,
	].join("\n");
}

export function formatRepos(repos: Repo[]): string {
	if (repos.length === 0) return "No repositories connected. Try: codepanel repos --connectable";
	return repos
		.map((r) => {
			const state = r.isActive
				? r.settings.autoReview
					? "auto-review"
					: "manual"
				: "disconnected";
			const hook = r.webhookId ? "" : "  (no webhook: reconnect it)";
			const cap = r.settings.maxAutoRounds;
			const rounds = cap === undefined ? "" : `  max ${cap} auto rounds`;
			const bots = r.settings.botMaxRounds;
			const botCap = bots === undefined ? "" : `  bots up to ${bots}`;
			const back = r.settings.stepBackAfterRounds;
			const stepBack =
				back === undefined ? "" : back === 0 ? "  step back off" : `  step back from round ${back}`;
			const gate = r.settings.gate ? `  gate ${r.settings.gate}` : "";
			const inline = r.settings.inlineSuggestions ? "  inline suggestions" : "";
			const approve = r.settings.autoApproveOnPass ? "  auto-approve" : "";
			const steward = r.settings.steward ? "  steward" : "";
			const redPause = r.settings.pauseOnRedMain === false ? "  red-main-pause off" : "";
			const branchHealth =
				r.defaultBranchHealth?.status === "red" ? `  ${r.defaultBranch} RED` : "";
			const rules =
				r.settings.descriptionRulesBlock === false ? "  description rules advisory" : "";
			const trusted = r.settings.trustedBotAuthors?.length
				? `  trusts ${r.settings.trustedBotAuthors.join(", ")}`
				: "";
			return `${r.githubFullName}  ${state}${rounds}${botCap}${trusted}${stepBack}${gate}${inline}${approve}${steward}${redPause}${branchHealth}${rules}${r.settings.panelId ? `  panel ${r.settings.panelId}` : ""}${hook}`;
		})
		.join("\n");
}

export function formatConnectable(repos: ConnectableRepo[]): string {
	return repos
		.map(
			(r) =>
				`${r.fullName}${r.private ? "  private" : ""}${r.canInstallWebhook ? "" : "  (needs admin)"}`,
		)
		.join("\n");
}

const FAILURE_REASON_MAX_CHARS = 120;

/** A provider error is often long JSON; the listing keeps one line per member. */
function oneLine(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > FAILURE_REASON_MAX_CHARS
		? `${flat.slice(0, FAILURE_REASON_MAX_CHARS - 3)}...`
		: flat;
}

export function formatPanels(panels: Panel[]): string {
	if (panels.length === 0) return "No panel yet. Add a provider key in Settings → Provider keys.";
	return panels
		.map((p) => {
			const member = (m: Panel["reviewers"][number]) =>
				`    ${m.name}  ${m.provider}/${m.modelId}  effort ${m.reasoningEffort ?? "default"}  ` +
				`${m.callable ? "" : "(key missing or broken)  "}` +
				`${m.failure ? `(failed last ${m.failure.consecutiveFailures} rounds: ${oneLine(m.failure.reason)})  ` : ""}id ${m.id}${m.toolsSupported === false ? "  (model takes no repository tools)" : ""}`;
			return [
				`${p.name}${p.isDefault ? " (default)" : ""}  ${p.ready ? "ready" : "NOT READY"}  id ${p.id}`,
				"  Reviewers:",
				...p.reviewers.map(member),
				`  Orchestrator:${p.orchestrator ? `\n${member(p.orchestrator)}` : " none"}`,
			].join("\n");
		})
		.join("\n\n");
}

export function formatModels(models: Model[], lowCost = false): string {
	if (lowCost) {
		const priced = models.filter((m) => m.sampleCallUsd !== undefined);
		if (!priced.length)
			return "No low-cost options confirmed. Check provider keys and credits or run codepanel models.";
		return [
			"USD per 10k input + 1k output tokens. A task can make many calls. Cloud time is separate.",
			...priced.map(
				(m) =>
					`${m.provider}/${m.id}  $${m.sampleCallUsd?.toFixed(6)}  ${m.agentPayment ?? m.source}`,
			),
			"Pass --model provider/id to codepanel task delegate for a focused test, docs edit or investigation.",
		].join("\n");
	}
	if (models.length === 0)
		return "No models reachable. Add a working key in Settings → Provider keys.";
	return models
		.map(
			(m) =>
				`${m.provider}  ${m.id}${m.displayName ? `  (${m.displayName})` : ""}${m.inputUsdPerMTok !== null ? "" : "  WARNING: cost unknown; spending limits block this model"}${m.agentPayment ? `  agent: ${m.agentPayment}` : ""}`,
		)
		.join("\n");
}

export function formatRoles(roles: RoleSummary[]): string {
	return roles
		.map(
			(r) =>
				`${r.id}  ${r.name}${r.isDefault ? "  (default)" : ""}\n  ${r.summary}. ${r.tier} tier, ${r.effort} effort.`,
		)
		.join("\n");
}

/** A key's health in a word: what real calls found as well as its last test. */
const HEALTH_WORD: Record<NonNullable<KeyStatus["health"]>["status"], string> = {
	no_credits: "OUT OF CREDITS",
	valid: "ok",
	invalid: "INVALID",
	expired: "EXPIRED",
	rate_limited: "RATE-LIMITED",
};

function keyState(k: KeyStatus): string {
	if (!k.configured || !k.health) return "not configured";
	const word = HEALTH_WORD[k.health.status];
	const since = k.health.at === null ? "" : ` since ${new Date(k.health.at).toISOString()}`;
	return k.health.status === "valid" ? `${word}, ${k.modelCount} models` : `${word}${since}`;
}

export function formatKeys(keys: KeyStatus[]): string {
	return keys
		.map((k) => {
			const platform = k.platform ? `  · CodePanel's key ${HEALTH_WORD[k.platform.status]}` : "";
			const credit = k.creditCatalog;
			const catalog = credit?.models
				? `  · Credit catalog: ${credit.models} models (${credit.lowCost} low cost)`
				: "";
			const error = k.lastError ? `  — ${k.lastError}` : "";
			return `${k.name.padEnd(14)} ${keyState(k)}${platform}${catalog}${error}`;
		})
		.join("\n");
}
