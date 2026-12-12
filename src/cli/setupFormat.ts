import type {
	CodePanelClient,
	ConnectableRepo,
	KeyStatus,
	Model,
	Panel,
	Repo,
	RoleSummary,
} from "@codepanel/client/client";
/** Panel subcommands default to the user's default panel. */
export async function panelIdOrDefault(client: CodePanelClient, panelId?: string): Promise<string> {
	if (panelId) return panelId;
	const panels = await client.listPanels();
	const chosen = panels.find((p) => p.isDefault) ?? panels[0];
	if (!chosen)
		throw new Error("No review panel yet. Add a provider key in Settings → Provider keys first.");
	return chosen._id;
}

/** The connect result, then what the repository still needs for agents, if anything. */
export function connectedText(c: Awaited<ReturnType<CodePanelClient["connectRepo"]>>): string {
	const next = c.nextSteps.map((step) => `Next: ${step}`);
	return [`Connected ${c.fullName}; webhook installed.`, ...next].join("\n");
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
			const trusted = r.settings.trustedBotAuthors?.length
				? `  trusts ${r.settings.trustedBotAuthors.join(", ")}`
				: "";
			return `${r.githubFullName}  ${state}${rounds}${botCap}${trusted}${stepBack}${gate}${inline}${approve}${r.settings.panelId ? `  panel ${r.settings.panelId}` : ""}${hook}`;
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
				`${m.failure ? `(failed last ${m.failure.consecutiveFailures} rounds: ${oneLine(m.failure.reason)})  ` : ""}id ${m._id}${m.toolsSupported === false ? "  (model takes no repository tools)" : ""}`;
			return [
				`${p.name}${p.isDefault ? " (default)" : ""}  ${p.ready ? "ready" : "NOT READY"}  id ${p._id}`,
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
