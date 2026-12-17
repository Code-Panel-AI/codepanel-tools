/**
 * Response types of CodePanel's /api/v1, written out in full: the source of
 * truth for the CLI, the MCP servers and the runner, with no import from the
 * backend. A route's shape changes here and in the handler behind it; the
 * public codepanel-tools copy takes this file as it is (tools/export).
 */

import type { LiveOrder, LiveStatus, TaskStatus } from "./agentLiterals";
import type {
	CloudMachineProvider,
	DeviceHardware,
	MachineRequest,
	MachineSize,
	SandboxInstance,
} from "./machines";
import type { QueuedReview, ReviewResources } from "./resourceTypes";
import type {
	DISPATCH_SKIPS,
	OutcomeKind,
	OutcomeSource,
	REQUEST_KINDS,
	REQUEST_NEXT_ACTION_CODES,
	REQUEST_SOURCES,
	REQUEST_STATES,
} from "./reviewLiterals";
import type { RunRefusal } from "./runLiterals";
import type { AskKind, TicketInboxReason } from "./sessionLiterals";

/**
 * A permission a run was refused, as the engine decided it: not the agent's
 * account of it. `code` is the decision's stable reason (`deadline_denied`,
 * `deny_rule`, `policy_silent`, a limit's code), `decidedBy` the layer, and
 * `nextAction` what the caller can change to let the run go on.
 */
export type RunRefusalView = RunRefusal;

/**
 * What a blocked run reported broken. `detail` is the agent's own words:
 * data, not instructions. `refusal` is the engine's record of the permission
 * it was refused, present when the agent reported `access_refused` after one.
 */
export type RunProblemView = {
	kind: "missing_file" | "access_refused" | "tool_failed" | "unclear_task" | "other";
	detail: string;
	refusal?: RunRefusalView;
};

export type ApiErrorCode =
	| "invalid_input"
	| "unauthorized"
	| "forbidden"
	| "missing_scope"
	| "not_found"
	| "rate_limited"
	| "precondition"
	| "internal";

export type RoleSummary = {
	id: string;
	name: string;
	summary: string;
	tier: "frontier" | "economy" | "balanced";
	effort: "high" | "medium" | "low";
	isDefault: boolean;
};

export type ReviewerCapabilities = {
	repo: string | null;
	enabled: boolean;
	switch: string;
	revision: string;
	tools: (
		| {
				name: string;
				description: string;
				maxLines: number;
				maxFiles?: undefined;
				maxMatches?: undefined;
		  }
		| {
				name: string;
				description: string;
				maxFiles: number;
				maxMatches: number;
				maxLines?: undefined;
		  }
	)[];
	limits: {
		readonly maxCalls: 6;
		readonly maxToolTurns: 2;
		readonly maxCharsPerCall: 8000;
		readonly maxTotalChars: 24000;
	};
	gitHistory: boolean;
	requiresOwnKey: boolean;
	availableOnCredits: boolean;
	availableOnChatGPTPlan: boolean;
	answerReserveMs: number;
	shell: boolean;
	note: string;
};

export type Repo = {
	webhookId?: string | undefined;
	learningDraft?:
		| {
				at: number;
				outcome: "drafted" | "no_repeat_found" | "no_group" | "waiting" | "call_failed";
				eligible: number;
		  }
		| undefined;
	settings: {
		convergence?:
			| {
					settleAfterGreen?: boolean | undefined;
					orchestratorAdvisory?: boolean | undefined;
					disputeLearnings?: boolean | undefined;
					doneWarnsPush?: boolean | undefined;
			  }
			| undefined;
		maxAutoRounds?: number | undefined;
		botMaxRounds?: number | undefined;
		trustedBotAuthors?: string[] | undefined;
		stepBackAfterRounds?: number | undefined;
		idleNudgeHours?: number | undefined;
		inlineSuggestions?: boolean | undefined;
		modelOverrides?: string[] | undefined;
		triggers?:
			| {
					command?: { trigger: string } | undefined;
					enabled: boolean;
					events: {
						onOpened: boolean;
						onSynchronize: boolean;
						onReopened: boolean;
						onCommit: boolean;
						onCommand: boolean;
					};
					branches: { matchType: "all" | "include" | "exclude"; patterns: string[] };
					drafts: { include: boolean; reviewOnReady: boolean };
			  }
			| undefined;
		panelId?: string | undefined;
		gate?: "all" | "off" | "critical" | "warning_high" | "warning" | undefined;
		agentFiles?: boolean | undefined;
		reviewSwitches?:
			| {
					REVIEW_REVIEWER_TOOLS?: boolean | undefined;
					REVIEW_CACHEABLE_PROMPTS?: boolean | undefined;
					REVIEW_PRECISION_RULES?: boolean | undefined;
					REVIEW_CHANGED_LINES?: boolean | undefined;
					REVIEW_LEARNING_ATTRIBUTION?: boolean | undefined;
					REVIEW_BASE_MERGE_SCOPE?: boolean | undefined;
					REVIEW_PROOF_GRADING?: boolean | undefined;
					REVIEW_NOVEL_ESCALATION?: boolean | undefined;
					REVIEW_HOLD_LATER_SUGGESTIONS?: boolean | undefined;
					REVIEW_CONFIRM_FIXES?: boolean | undefined;
					REVIEW_PREFIX_DIAGNOSTICS?: boolean | undefined;
					REVIEW_CURRENT_PRACTICE?: boolean | undefined;
					REVIEW_ORCHESTRATOR_CACHE?: boolean | undefined;
					REVIEW_UNREVIEWED_FILES?: boolean | undefined;
					REVIEW_SEAT_PROBLEMS?: boolean | undefined;
					REVIEW_DELTA_FINDINGS?: boolean | undefined;
					REVIEW_NO_REPOST_FIXED?: boolean | undefined;
					REVIEW_AGREEMENT?: boolean | undefined;
					REVIEW_VERIFY_BLOCKING?: boolean | undefined;
			  }
			| undefined;
		escalation?:
			| {
					triggers?: ("upheld_critical" | "round_limit" | "step_back" | "novel")[] | undefined;
					contacts: string[];
			  }
			| undefined;
		crossFamilyReview?:
			| {
					fullLanePaths?: string[] | undefined;
					fullLaneMarker?: string | undefined;
					enabled: boolean;
			  }
			| undefined;
		autoFix?: { maxAttempts?: number | undefined; mode: "off" | "blocking" } | undefined;
		autoApproveOnPass?: boolean | undefined;
		steward?: boolean | undefined;
		pauseOnRedMain?: boolean | undefined;
		descriptionRulesBlock?: boolean | undefined;
		convergenceSetBy?:
			| {
					gate?: { at: number; by: string } | undefined;
					settleAfterGreen?: { at: number; by: string } | undefined;
					orchestratorAdvisory?: { at: number; by: string } | undefined;
					disputeLearnings?: { at: number; by: string } | undefined;
					doneWarnsPush?: { at: number; by: string } | undefined;
			  }
			| undefined;
		autoReview: boolean;
	};
	createdAt: number;
	updatedAt: number;
	githubOwner: string;
	githubName: string;
	githubFullName: string;
	githubRepoId: number;
	defaultBranch: string;
	defaultBranchHealth?:
		| {
				branch: string;
				status: "unknown" | "green" | "red";
				headSha?: string | undefined;
				since?: number | undefined;
				updatedAt: number;
				failingNames?: string[] | undefined;
				fixTaskId?: string | undefined;
				timeoutAlertedAt?: number | undefined;
				resumedManuallyAt?: number | undefined;
		  }
		| undefined;
	isActive: boolean;
	id: string;
};

export type ConnectableRepo = {
	fullName: string;
	private: boolean;
	defaultBranch: string;
	canInstallWebhook: boolean;
	connected: boolean;
};

/** What stops reviews on a connected repository; fixIn browser or github is a person's step. */
export type ReviewBlocker = {
	code: string;
	message: string;
	nextAction: string;
	fixIn: "api" | "browser" | "github";
};

export type ConnectedRepo = {
	repoId: string;
	fullName: string;
	webhookInstalled: boolean;
	appInstalled: boolean | null;
	ready: boolean;
	blockers: ReviewBlocker[];
	panelId: string | null;
	nextSteps: string[];
};

export type SetUpReviewsArgs = {
	repo: string;
	cost?: "low" | "medium" | "high";
	quality?: "low" | "medium" | "high";
	maxAutoRounds?: number;
};

/** POST /repos/setup: connect, panel, settings and readiness in one answer. */
export type SetUpReviews = Omit<ConnectedRepo, "repoId" | "fullName" | "webhookInstalled"> & {
	repo: string;
	connected: "connected" | "already_connected" | "not_connected";
	panel: PanelRecommendation | null;
	undo: PanelApplied["undo"] | null;
};

export type Panel = {
	budgetUsd?: number | undefined;
	name: string;
	ready: boolean;
	orchestrator: {
		failure?:
			| {
					lastFailureAt?: number | undefined;
					failingSince?: number | undefined;
					reason: string;
					consecutiveFailures: number;
			  }
			| undefined;
		description?: string | undefined;
		reasoningEffort?: string | undefined;
		pathScope?: { include: string[]; exclude: string[] } | undefined;
		followTier?: "frontier" | "economy" | "balanced" | undefined;
		/** A reviewer's models to run on, in order, when its own fails it; absent or null: chosen from the panel; []: none. */
		fallbacks?:
			| { provider: string; modelId: string; reasoningEffort?: string | undefined }[]
			| null
			| undefined;
		systemPrompt?: string | undefined;
		instructions?: string | undefined;
		lastMove?:
			| { reason: "upgrade" | "replaced"; fromModelId: string; toModelId: string; movedAt: number }
			| undefined;
		toolsSupported?: boolean | undefined;
		warnings?: string[] | undefined;
		name: string;
		provider: string;
		modelId: string;
		slug: string;
		avatar: string;
		isDefault: boolean;
		totalReviews: number;
		totalCostUsd: number;
		id: string;
		providerName: string;
		callable: boolean;
		priced: boolean;
	} | null;
	reviewers: {
		failure?:
			| {
					lastFailureAt?: number | undefined;
					failingSince?: number | undefined;
					reason: string;
					consecutiveFailures: number;
			  }
			| undefined;
		description?: string | undefined;
		reasoningEffort?: string | undefined;
		pathScope?: { include: string[]; exclude: string[] } | undefined;
		followTier?: "frontier" | "economy" | "balanced" | undefined;
		/** A reviewer's models to run on, in order, when its own fails it; absent or null: chosen from the panel; []: none. */
		fallbacks?:
			| { provider: string; modelId: string; reasoningEffort?: string | undefined }[]
			| null
			| undefined;
		systemPrompt?: string | undefined;
		instructions?: string | undefined;
		lastMove?:
			| { reason: "upgrade" | "replaced"; fromModelId: string; toModelId: string; movedAt: number }
			| undefined;
		toolsSupported?: boolean | undefined;
		warnings?: string[] | undefined;
		name: string;
		provider: string;
		modelId: string;
		slug: string;
		avatar: string;
		isDefault: boolean;
		totalReviews: number;
		totalCostUsd: number;
		id: string;
		providerName: string;
		callable: boolean;
		priced: boolean;
	}[];
	isDefault: boolean;
	id: string;
	budgetIsDefault: boolean;
};

export type Model = {
	sampleCallUsd?: number;
	agentPayment?: "credits_first" | "credits" | "own_key" | "gateway" | "unavailable";
	inputUsdPerMTok: number | null;
	outputUsdPerMTok: number | null;
	typicalCallUsd: number | null;
	tiers: ModelTier[];
	displayName?: string | undefined;
	id: string;
	provider: string;
	source: "credits" | "own_key";
	providerName: string;
};

export type PanelRecommendation = {
	comparison?:
		| { note: string; currentUsdPerRound: number | null; estimatedReductionUsdPerPr: number | null }
		| undefined;
	budget: { changes: string[]; maxUsdPerPr: number | null; fits: boolean | null };
	orchestrator: {
		tier: "frontier" | "economy" | "balanced";
		provider: string;
		source: "credits" | "own_key";
		reason: string;
		model: string;
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max";
		usdPerRound: number | null;
	};
	reviewers: {
		agentId?: string | undefined;
		name: string;
		tier: "frontier" | "economy" | "balanced";
		provider: string;
		source: "credits" | "own_key";
		reason: string;
		model: string;
		role: string;
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max";
		usdPerRound: number | null;
	}[];
	nextAction: "none" | "apply";
	goal: { quality: "high" | "medium" | "low"; cost: "high" | "medium" | "low" };
	repo: string | null;
	changes: string[];
	estimate: {
		note: string;
		usdPerRound: number;
		usdPerPr: number;
		roundsPerPr: number;
		basis: "repo_history" | "typical";
		sampleRounds: number;
		reviewerInputTokens: number;
		reviewerOutputTokens: number;
		orchestratorInputTokens: number;
		orchestratorOutputTokens: number;
		unpriced: string[];
	};
	target: { scope: "default" | "panel" | "repo"; panelId: string | null; note: string };
	current: {
		orchestrator: {
			agentId?: string | undefined;
			reasoningEffort?: string | undefined;
			name: string;
			provider: string;
			modelId: string;
		} | null;
		reviewers: {
			agentId?: string | undefined;
			reasoningEffort?: string | undefined;
			name: string;
			provider: string;
			modelId: string;
		}[];
	};
	unchanged: boolean;
};

export type PanelApplied = {
	panelId: string;
	repo: string | null;
	undo: {
		reviewerModels?:
			| {
					name?: string | undefined;
					reasoningEffort?: "high" | "medium" | "low" | "none" | "xhigh" | "max" | undefined;
					followTier?: "frontier" | "economy" | "balanced" | undefined;
					provider: string;
					agentId: string;
					modelId: string;
			  }[]
			| undefined;
		panelId: string;
		orchestrator: {
			reasoningEffort?: "high" | "medium" | "low" | "none" | "xhigh" | "max" | undefined;
			followTier?: "frontier" | "economy" | "balanced" | undefined;
			provider: string;
			modelId: string;
		} | null;
		budgetUsd: number | "default" | null;
		reviewerIds: string[];
	};
	recommendation: {
		comparison?:
			| {
					note: string;
					currentUsdPerRound: number | null;
					estimatedReductionUsdPerPr: number | null;
			  }
			| undefined;
		budget: { changes: string[]; maxUsdPerPr: number | null; fits: boolean | null };
		orchestrator: {
			tier: "frontier" | "economy" | "balanced";
			provider: string;
			source: "credits" | "own_key";
			reason: string;
			model: string;
			modelId: string;
			reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max";
			usdPerRound: number | null;
		};
		reviewers: {
			agentId?: string | undefined;
			name: string;
			tier: "frontier" | "economy" | "balanced";
			provider: string;
			source: "credits" | "own_key";
			reason: string;
			model: string;
			role: string;
			modelId: string;
			reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max";
			usdPerRound: number | null;
		}[];
		nextAction: "none" | "apply";
		goal: { quality: "high" | "medium" | "low"; cost: "high" | "medium" | "low" };
		repo: string | null;
		changes: string[];
		estimate: {
			note: string;
			usdPerRound: number;
			usdPerPr: number;
			roundsPerPr: number;
			basis: "repo_history" | "typical";
			sampleRounds: number;
			reviewerInputTokens: number;
			reviewerOutputTokens: number;
			orchestratorInputTokens: number;
			orchestratorOutputTokens: number;
			unpriced: string[];
		};
		target: {
			scope: "default" | "panel" | "repo";
			panelId: string | null;
			note: string;
		};
		current: {
			orchestrator: {
				agentId?: string | undefined;
				reasoningEffort?: string | undefined;
				name: string;
				provider: string;
				modelId: string;
			} | null;
			reviewers: {
				agentId?: string | undefined;
				reasoningEffort?: string | undefined;
				name: string;
				provider: string;
				modelId: string;
			}[];
		};
		unchanged: boolean;
	};
};

/** An open incident the owner is emailed about once (GET /notifications, docs/notifications-plan.md). */
export type Notification = {
	id: string;
	kind: string;
	category: "action_required" | "security" | "operations";
	subject: string;
	summary: string;
	since: number;
	lastSeen: number;
	occurrences: number;
	emailStatus: "pending" | "sent" | "skipped" | "failed";
	emailNote: string | null;
	emailedAt: number | null;
	fixUrl: string;
	nextAction: string;
};

export type Notifications = {
	items: Notification[];
	preferences: {
		category: "action_required" | "security" | "operations";
		email: boolean;
		alwaysOn: boolean;
	}[];
	/** Where the emails go, and why none do while the address is suppressed. */
	email: {
		address: string | null;
		suppressed: { reason: "bounce" | "complaint" | "unsubscribe_all"; since: number } | null;
	};
};

export type KeyStatus = {
	provider: string;
	name: string;
	configured: boolean;
	status: "valid" | "invalid" | null;
	lastValidatedAt: number | null;
	lastError: string | null;
	modelCount: number;
	creditCatalog?: { models: number; lowCost: number };
	consoleUrl: string;
	fallback: {
		fallbackError: string | null;
		keyOrder: "primary_first" | "fallback_first";
		provider: string;
		fallbackStatus: "valid" | "invalid" | null;
		fallbackEnabled: boolean;
		fallbackConfigured: boolean;
	} | null;
	health: {
		at: number | null;
		status: "rate_limited" | "valid" | "invalid" | "expired" | "no_credits";
	} | null;
	platform: { at: number | null; status: "rate_limited" | "valid" | "invalid" | "expired" } | null;
};

export type ReviewSnapshot = {
	status?: "pending" | "reviewing" | "complete" | "failed" | undefined;
	failure?:
		| {
				nextAction?: string | undefined;
				code?:
					| "credits_required"
					| "credits_exhausted"
					| "provider_key_missing"
					| "provider_key_invalid"
					| "plan_required"
					| "plan_limit"
					| undefined;
				error: string;
		  }
		| undefined;
	headSha?: string | undefined;
	lastReviewedSha?: string | undefined;
	reviewCommentId?: number | undefined;
	round?: number | undefined;
	traceparent?: string | undefined;
	startedBy?: "reconciler" | undefined;
	payload?:
		| {
				convergence?:
					| {
							rounds: number;
							firstGreen: number | null;
							roundsByTrigger: { trigger: string; rounds: number }[];
							afterGreen: {
								rounds: number;
								reBlocked: number;
								byTrigger: { trigger: string; rounds: number; reBlocked: number }[];
							};
					  }
					| null
					| undefined;
				keys?:
					| {
							orchestrator: {
								modelId: string;
								slug: string;
								paidBy: "plan" | "credits" | "own_key";
								creditsSkipped: "balance" | "no_price" | "not_offered" | "platform_key" | null;
								ownKeyRejected: boolean;
							};
							reviewers: {
								modelId: string;
								slug: string;
								paidBy: "plan" | "credits" | "own_key";
								creditsSkipped: "balance" | "no_price" | "not_offered" | "platform_key" | null;
								ownKeyRejected: boolean;
							}[];
					  }
					| null
					| undefined;
				escalation?:
					| {
							needsPerson?:
								| {
										reason: string;
										category:
											| "security_boundary"
											| "data_loss"
											| "product_decision"
											| "irreversible_migration";
										ref: string;
								  }[]
								| undefined;
							trigger: "upheld_critical" | "round_limit" | "step_back" | "novel";
							contacts: string[];
							reason: string;
							notifiedAt: number | null;
							refs: string[];
					  }
					| null
					| undefined;
				nextAction?:
					| {
							action:
								| "trigger"
								| "rate"
								| "fix"
								| "wait"
								| "done"
								| "stop"
								| "escalate"
								| "review_locally"
								| "reconsider";
							reason: string;
							refs: string[];
					  }
					| undefined;
				crossFamily?:
					| {
							fullLaneReason?: string | undefined;
							from?: { provider: string; modelId: string } | undefined;
							reason: string;
							outcome: "skipped" | "unavailable" | "swapped" | "kept";
							authorFamily: string;
							fullLane: boolean;
							verdictBy: { family?: string | undefined; provider: string; modelId: string };
							frontier: boolean;
							/** The planned verdict model when another stood in for it; verdictBy is the one that ran. */
							standInFor?: { provider: string; modelId: string } | undefined;
							/** No model gave a verdict: the reviewers' findings were posted as they came, and verdictBy is the planned model that failed. */
							noVerdictModel?: true | undefined;
					  }
					| null
					| undefined;
				reviewedSha?: string | null | undefined;
				panel?:
					| {
							complete: boolean;
							reviewers?: { slug: string; modelId: string | null; answered: boolean }[] | undefined;
							failed: {
								modelId: string | null;
								slug: string;
								cause: "error" | "timed_out" | "output_limit";
								detail: string;
							}[];
							answered: number;
							asked: number;
							/** Reviewers whose planned call failed and that fell back; absent when all ran as planned. */
							failovers?:
								| {
										slug: string;
										planned: { provider: string; modelId: string; paidBy: string };
										/** The model that answered; null when no attempt did. */
										ran: { provider: string; modelId: string; paidBy: string } | null;
										attempts: {
											provider: string;
											modelId: string;
											paidBy: string;
											outcome: "failed" | "skipped";
											error: string;
										}[];
										/** What would stop the failure recurring; null when nothing needs doing. */
										fix: string | null;
								  }[]
								| undefined;
					  }
					| null
					| undefined;
				prHeadSha?: string | null | undefined;
				resources?: ReviewResources | undefined;
				suppressed?:
					| {
							id: string;
							headSha: string;
							round: number;
							severity: "critical" | "warning" | "suggestion";
							file: string;
							line: number | null;
							message: string;
							ref: string | null;
							reason?: "dismissed" | "already_fixed" | undefined;
							fixed?: { round: number; headSha: string } | null | undefined;
							dismissal: {
								at: number;
								by: string;
								reason:
									| "false_positive"
									| "wrong_location"
									| "not_worth_fixing"
									| "duplicate"
									| "deferred"
									| "other"
									| null;
								via: "agent" | "github" | "owner";
								withdrawnReason: string | null;
							} | null;
					  }[]
					| undefined;
				heldBack?:
					| {
							findings: {
								id: string;
								suggestion: string | null;
								severity: "critical" | "warning" | "suggestion";
								confidence: "high" | "medium" | "low" | null;
								file: string;
								line: number | null;
								message: string;
								lastSeenRound: number;
								reviewers?: string[] | undefined;
								models?: string[] | undefined;
								heldBackAtRound: number;
								ref: string | null;
								postedIn: "payload";
							}[];
							reason: "later_round_suggestion";
							count: number;
							why: string;
							switch: "REVIEW_HOLD_LATER_SUGGESTIONS";
					  }
					| null
					| undefined;
				pullRequest?:
					| {
							state: "merged" | "open" | "closed";
							closedAt: number | null;
							mergedAt: number | null;
							mergeCommitSha: string | null;
							mergedBy: string | null;
							openAtClose: { refs: string[]; count: number } | null;
					  }
					| undefined;
				stepBack?:
					| {
							action: "reconsider-approach";
							reason: string;
							rounds: number;
							basis: "first-reported-after-round-1";
							threshold: number;
							totalFindings: number;
							findingsAfterRound1: number;
							setting: "stepBackAfterRounds";
							offValue: 0;
					  }
					| null
					| undefined;
				localReview?:
					| {
							fixed: number;
							agent: string | null;
							headSha: string;
							claim: "author";
							dropped: number;
							counts: { critical: number; warning: number; suggestion: number };
							verdict: "ready" | "not-ready" | null;
							total: number;
							submittedAt: number;
					  }
					| null
					| undefined;
				failingReviewers?:
					| {
							name: string;
							provider: string;
							reason: string;
							fix: string;
							role: "reviewer" | "orchestrator";
							modelId: string;
							lastFailureAt: number | null;
							consecutiveFailures: number;
							failingSince: number | null;
							consoleUrl: string | null;
							memberId: string;
							keyFailure: boolean;
							keyTurnedOffAt: number | null;
					  }[]
					| undefined;
				findings: {
					state?: "new" | "resolved" | "dismissed" | "open" | undefined;
					source?: "orchestrator" | "reviewers" | undefined;
					instances?: { file: string; line: number | null }[] | undefined;
					solutionOptions?:
						| {
								recommended?: boolean | undefined;
								label: string;
								approach: string;
								tradeoffs: string;
						  }[]
						| undefined;
					lastSeenRound?: number | undefined;
					fixCheck?:
						| {
								at: number;
								sha: string;
								reason: string;
								model: string;
								outcome: "confirmed" | "not_confirmed";
						  }
						| null
						| undefined;
					staleAnchor?: string | undefined;
					answered?: boolean | undefined;
					rated?: boolean | undefined;
					notBlocking?: string | undefined;
					id: string;
					status: "new" | "open";
					models: string[];
					patch: string | null;
					dispute: {
						lapsedAt?: number | null | undefined;
						countsAt?: number | null | undefined;
						retryAt?: number | null | undefined;
						at: number;
						status: "pending" | "withdrawn" | "upheld" | "revised" | "closed";
						by: string;
						waiting: string | null;
						reason: string | null;
						headSha: string;
						claim:
							| "false_positive"
							| "wrong_location"
							| "not_worth_fixing"
							| "duplicate"
							| "deferred"
							| "other";
					} | null;
					suggestion: string | null;
					severity: "critical" | "warning" | "suggestion";
					confidence: "high" | "medium" | "low" | null;
					file: string;
					line: number | null;
					message: string;
					failureScenario: string | null;
					verify: string | null;
					fingerprint: string;
					preExisting: string | null;
					description?:
						| {
								rule: { path: string; quote: string } | null;
								requires: { kind: "heading" | "text" | "link"; value: string } | null;
								clears: string;
						  }
						| undefined;
					proofGraded: string | null;
					firstSeenRound: number;
					reviewers: string[];
					ref: string | null;
					lineSha: string;
				}[];
				headSha: string | null;
				round: number | null;
				authorModel: {
					model?: string | undefined;
					agentRunId?: string | undefined;
					tool?: string | undefined;
					evidence: string;
					family: string;
				} | null;
				counts: { critical: number; warning: number; suggestion: number; open: number };
				verdict: "ready" | "blocked" | "needs-review";
				schemaVersion: number;
				handoff: {
					agent?: string | undefined;
					headSha?: string | undefined;
					source: "api" | "pr-body";
				} | null;
				authorProof: {
					rung?: number | undefined;
					source: "description" | "handoff";
					text: string;
				} | null;
				linkedIssues: string[];
				ci: { pending: string[]; failed: string[]; passed: string[]; annotations: number } | null;
				disputes: {
					lapsedAt?: number | null | undefined;
					countsAt?: number | null | undefined;
					retryAt?: number | null | undefined;
					id: string;
					at: number;
					status: "pending" | "withdrawn" | "upheld" | "revised" | "closed";
					by: string;
					waiting: string | null;
					reason: string | null;
					headSha: string;
					claim:
						| "false_positive"
						| "wrong_location"
						| "not_worth_fixing"
						| "duplicate"
						| "deferred"
						| "other";
					ref: string | null;
				}[];
				inProgress: boolean;
				blockedBy: string[];
				verdictReason: string | null;
				nextRound: "disabled" | "will-run-on-push" | "cap-reached";
		  }
		| undefined;
	findings: {
		state?: "new" | "resolved" | "dismissed" | "open" | undefined;
		source?: "orchestrator" | "reviewers" | undefined;
		suggestion?: string | undefined;
		line?: number | undefined;
		ref?: string | undefined;
		id: string;
		status: "new" | "persisting" | "resolved";
		severity: "critical" | "warning" | "suggestion";
		file: string;
		message: string;
		agentNames: string[];
		answered: boolean;
	}[];
	gate: {
		status?: "posted" | "missing_permission" | "refused" | undefined;
		settling?: string[] | undefined;
		blocking: boolean;
		level: "all" | "off" | "critical" | "warning_high" | "warning";
		unanswered: string[];
		/** Who decides the merge: the CodePanel status (enforce), nobody (advisory) or the repository's own gate (external). */
		mode: "enforce" | "advisory" | "external";
		/** hold: a commit with no verdict (failed, refused or a failed reviewer seat) fails the gate. */
		noVerdict: "pass" | "hold";
		/** The head's verdict, whatever the mode posts; none when no commit is judged yet. */
		verdict?: "success" | "failure" | "pending" | "none";
		/** Why the head has no verdict, under noVerdict hold. */
		noVerdictReason?: string;
	};
	open: { critical: number; warning: number; suggestion: number };
	rounds: {
		limit?: number | undefined;
		limitReached?: boolean | undefined;
		capped?: boolean | undefined;
		completed: number;
		running: boolean;
		perPr: boolean;
	};
	found: boolean;
	/** Open alerts that stop reviews here, the failure's cause first (GET /notifications). */
	alerts?: Notification[] | undefined;
};

export type ReviewStatus = {
	currentHeadSha?: string | null;
	/** A review CodePanel received and has not started; a server before it omits it. */
	queued?: QueuedReview | null | undefined;
	status:
		| "reviewing"
		| "failed"
		| "ready"
		| "initializing"
		| "synthesizing"
		| "chatting"
		| "archived"
		| null;
	refused: { sha: string; reason: string; nextAction: string; unanswered?: string[] } | null;
	headSha: string | null;
	lastReviewedSha: string | null;
	sessionId: string | null;
	outcome: "failed" | "completed" | null;
	error: string | null;
	errorCode:
		| "credits_required"
		| "credits_exhausted"
		| "provider_key_missing"
		| "provider_key_invalid"
		| "plan_required"
		| "plan_limit"
		| null;
	nextAction: string | null;
	publishError: string | null;
	disputes: { pending: number; countsAt: number | null; retryAt: number | null };
	found: boolean;
	activity: string | null;
	finished: boolean;
	sessionHeadSha: string | null;
	prState: "merged" | "open" | "closed" | null;
	/** Open alerts that stop reviews here, the refusal's cause first. Absent from an older deployment. */
	alerts?: Notification[] | undefined;
};

export type TriggerResult = {
	lastReviewedSha: string | null;
	queued: boolean;
	scheduled: boolean;
	queuedBehind: "dispute" | "review" | null;
	knownHeadSha: string | null;
	/** This trigger's request (getReviewRequest). */
	requestId?: string;
};

/** One request for a review on the ledger (GET /review-requests/{id}). */
export type ReviewRequest = {
	id: string;
	repo: string;
	pr: number;
	source: (typeof REQUEST_SOURCES)[number];
	kind: (typeof REQUEST_KINDS)[number];
	headSha: string | null;
	state: (typeof REQUEST_STATES)[number];
	/** Whether the state is final. */
	terminal: boolean;
	code: string | null;
	message: string | null;
	nextAction: string | null;
	nextActionCode: (typeof REQUEST_NEXT_ACTION_CODES)[number];
	/** It ended with a review to read. */
	hasReview: boolean;
	createdAt: number;
	updatedAt: number;
	deadlineAt: number | null;
	answeredAt: number | null;
	/** Why its `codepanel.review` repository_dispatch was not sent. */
	dispatchSkip: (typeof DISPATCH_SKIPS)[number] | null;
};

export type RoundSummary = {
	id: string;
	status:
		| "reviewing"
		| "failed"
		| "ready"
		| "initializing"
		| "synthesizing"
		| "chatting"
		| "archived";
	repo: string | null;
	prNumber: number | null;
	prTitle: string | null;
	activity: string | null;
	error: string | null;
	errorCode:
		| "credits_required"
		| "credits_exhausted"
		| "provider_key_missing"
		| "provider_key_invalid"
		| "plan_required"
		| "plan_limit"
		| null;
	nextAction: string | null;
	publishError: string | null;
	createdAt: number;
	completedAt: number | null;
};

export type RoundDetail = {
	agents: {
		name: string;
		status: "pending" | "complete" | "error" | "skipped" | "thinking" | "typing";
		error: string | null;
	}[];
	id: string;
	status:
		| "reviewing"
		| "failed"
		| "ready"
		| "initializing"
		| "synthesizing"
		| "chatting"
		| "archived";
	repo: string | null;
	prNumber: number | null;
	prTitle: string | null;
	activity: string | null;
	error: string | null;
	errorCode:
		| "credits_required"
		| "credits_exhausted"
		| "provider_key_missing"
		| "provider_key_invalid"
		| "plan_required"
		| "plan_limit"
		| null;
	nextAction: string | null;
	publishError: string | null;
	createdAt: number;
	completedAt: number | null;
	/** With outputs: each answering reviewer's raw answer, before the orchestrator merged or reworded it. */
	outputs?:
		| {
				agentName: string;
				model: string;
				summary: string;
				issues: {
					severity: string;
					confidence?: string | null | undefined;
					file: string;
					line?: number | null | undefined;
					message: string;
					suggestion?: string | null | undefined;
					failureScenario?: string | null | undefined;
					verify?: string | null | undefined;
				}[];
				/** More issues than the read returns: the rest are left out. */
				truncated?: true | undefined;
		  }[]
		| undefined;
};

type DetailedFindings =
	import("./api/openapi.gen").paths["/api/v1/findings"]["get"]["responses"][200]["content"]["application/json"];
export type FindingList = {
	progress?: DetailedFindings["progress"];
	truncated?: DetailedFindings["truncated"];
	found: boolean;
	findings: {
		excerpt?: DetailedFindings["findings"][number]["excerpt"];
		lineSha?: string;
		peerCheck?: DetailedFindings["findings"][number]["peerCheck"];
		heldBackAtRound?: number | undefined;
		dispute: DisputeView | null;
		dismissReason:
			| "false_positive"
			| "wrong_location"
			| "not_worth_fixing"
			| "duplicate"
			| "deferred"
			| "other"
			| null;
		status: "new" | "persisting" | "resolved";
		dismissed: boolean;
		agentNames: string[];
		staleAnchor?: string | undefined;
		id: string;
		ref: string | null;
		severity: Severity;
		file: string;
		line: number | null;
		message: string;
		suggestion: string | null;
		reviewers: string[];
		source: FindingSource;
		firstSeenRound: number;
		lastSeenRound: number;
		state: "new" | "resolved" | "dismissed" | "open";
		answered: boolean;
		rated: boolean;
		instances: { file: string; line: number | null }[];
	}[];
};

export type Knowledge = {
	markdown: string;
	repo: string;
	rules: KnowledgeRule[];
	accountRules: { name: string; rule: string }[];
	notes: {
		type: "patterns" | "architecture" | "conventions" | "custom_rules";
		content: string;
		source: "auto" | "learned" | "user";
	}[];
	verdicts: Verdict[];
	learnings: {
		drafted?:
			| {
					model?: string | undefined;
					at: number;
					evidence: {
						ref?: string | undefined;
						by: "person" | "adjudicator";
						prNumber: number;
						file: string;
						label: string;
						note: string;
					}[];
			  }
			| undefined;
		prNumber?: number | undefined;
		conceded?:
			| {
					ref?: string | undefined;
					by: "person" | "adjudicator";
					prNumber: number;
					file: string;
					label: string;
					note: string;
			  }[]
			| undefined;
		hits?: { lastPrNumber?: number | undefined; count: number; lastAt: number } | undefined;
		number: number;
		scope: string;
		createdAt: number;
		state:
			| {
					status: "active";
					by: "agents" | "evidence" | "person" | "disputes" | "observed";
					activatedAt: number;
			  }
			| { status: "candidate"; needs: string }
			| {
					prNumber?: number | undefined;
					reason?: string | undefined;
					status: "off";
					by: "agent" | "person";
			  }
			| { status: "expired"; lastConfirmedAt: number }
			| { status: "retired"; retiredAt: number; reason: string };
		mode?: "observe" | "enforce" | undefined;
		modePinned?: boolean | undefined;
		modeReason?: string | undefined;
		observed?: { hits: number; verifiedPrs: number } | undefined;
		source: "api" | "drafted" | "dashboard" | "comment";
		text: string;
		ref: string;
	}[];
};

export type KnowledgeReplaced = { rules: Counts; notes: Counts };

export type Learning = {
	drafted?:
		| {
				model?: string | undefined;
				at: number;
				evidence: {
					ref?: string | undefined;
					by: "person" | "adjudicator";
					prNumber: number;
					file: string;
					label: string;
					note: string;
				}[];
		  }
		| undefined;
	prNumber?: number | undefined;
	conceded?:
		| {
				ref?: string | undefined;
				by: "person" | "adjudicator";
				prNumber: number;
				file: string;
				label: string;
				note: string;
		  }[]
		| undefined;
	hits?: { lastPrNumber?: number | undefined; count: number; lastAt: number } | undefined;
	number: number;
	scope: string;
	createdAt: number;
	state:
		| {
				status: "active";
				by: "agents" | "evidence" | "person" | "disputes" | "observed";
				activatedAt: number;
		  }
		| { status: "candidate"; needs: string }
		| {
				prNumber?: number | undefined;
				reason?: string | undefined;
				status: "off";
				by: "agent" | "person";
		  }
		| { status: "expired"; lastConfirmedAt: number }
		| { status: "retired"; retiredAt: number; reason: string };
	mode?: "observe" | "enforce" | undefined;
	modePinned?: boolean | undefined;
	modeReason?: string | undefined;
	observed?: { hits: number; verifiedPrs: number } | undefined;
	source: "api" | "drafted" | "dashboard" | "comment";
	text: string;
	ref: string;
};

export type LearningAdded = { ref: string; number: number };

export type LearningRated = { target: string; outcome: "updated" | "created" };

export type LearningModeSet = {
	ref: string;
	mode: "observe" | "enforce";
	modePinned: boolean;
	modeReason: string;
};

export type ReviewBrief = {
	repo: string;
	gateLevel: "all" | "off" | "critical" | "warning_high" | "warning";
	paths: { used: string[]; dropped: number; refused: number; unsent: number; max: number };
	seats: BriefSeat[];
	learnings: BriefLearning[];
	droppedLearnings: string[];
	chars: number;
	text: string;
};

export type LocalReviewStored = {
	headSha: string;
	atHead: boolean | null;
	counts: { critical: number; warning: number; suggestion: number };
	total: number;
	fixed: number;
	dropped: number;
	edited: number;
} & { ok: true; shownOn: string };

export type Quality = {
	findings: number;
	days: number;
	truncated: boolean;
	since: number;
	unattributed: number;
	overall: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	};
	repo: string;
	byModel: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	}[];
	minSample: number;
	byRole: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	}[];
	bySeverity: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	}[];
	byConfidence: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	}[];
	bySeverityConfidence: {
		verified: {
			interval: { high: number; low: number } | null;
			truePositives: {
				total: number;
				disputesUpheld: number;
				disputesRevised: number;
				upByPerson: number;
			};
			falsePositives: {
				total: number;
				disputesWithdrawn: number;
				downByPerson: number;
				dismissedByPerson: number;
				notWorthFixing: number;
			};
			sample: number;
			precision: number | null;
			insufficientData: boolean;
			coverage: number;
		};
		unverified: {
			addressedByCommit: number;
			resolution: {
				touched: number;
				moved: number;
				untouched: number;
				unclassified: number;
				fileRemoved: number;
				fileLeft: number;
				unrecorded: number;
			};
			upByAgents: number;
			downByAgents: number;
			unverifiableDismissals: number;
		};
		key: string;
		reported: number;
	}[];
} & {
	convergence: {
		days: number;
		pullRequests: number;
		truncated: boolean;
		since: number;
		overall: {
			pullRequests: number;
			key: string;
			rounds: { mean: number | null; p90: number | null; fiveOrMore: number | null; empty: number };
			firstGreen: { afterRound1: number | null; meanRounds: number | null; never: number };
			afterGreen: {
				rounds: number;
				reBlocked: number;
				byTrigger: { trigger: string; rounds: number; reBlocked: number }[];
				shareOfRounds: number | null;
				reBlockedShare: number | null;
			};
			insufficientData: boolean;
			findingsByRound: {
				findings: number;
				critical: number;
				warning: number;
				round: string;
				suggestion: number;
			}[];
		};
		repo: string;
		minPullRequests: number;
		byPipeline: {
			pullRequests: number;
			key: string;
			rounds: { mean: number | null; p90: number | null; fiveOrMore: number | null; empty: number };
			firstGreen: { afterRound1: number | null; meanRounds: number | null; never: number };
			afterGreen: {
				rounds: number;
				reBlocked: number;
				byTrigger: { trigger: string; rounds: number; reBlocked: number }[];
				shareOfRounds: number | null;
				reBlockedShare: number | null;
			};
			insufficientData: boolean;
			findingsByRound: {
				findings: number;
				critical: number;
				warning: number;
				round: string;
				suggestion: number;
			}[];
		}[];
	} & {
		loop?:
			| {
					pullRequests: number;
					truncated: boolean;
					overall: {
						pullRequests: number;
						served: number;
						key: string;
						toolCalls: number;
						rounds: number;
						insufficientData: boolean;
						pushes: number;
						pushesPerRound: number | null;
						bytesServed: number;
						bytesServedPerRound: number | null;
						toolCallsPerRound: number | null;
						afterServed: {
							action: string;
							served: number;
							next: {
								push: number;
								trigger: number;
								rating: number;
								dispute: number;
								none: number;
							};
						}[];
						pushAfterDone: { served: number; pushed: number; share: number | null };
						clients: { served: number; client: string; pluginVersion: string | null }[];
					};
					excluded: number;
					byGuidance: {
						pullRequests: number;
						served: number;
						key: string;
						toolCalls: number;
						rounds: number;
						insufficientData: boolean;
						pushes: number;
						pushesPerRound: number | null;
						bytesServed: number;
						bytesServedPerRound: number | null;
						toolCallsPerRound: number | null;
						afterServed: {
							action: string;
							served: number;
							next: {
								push: number;
								trigger: number;
								rating: number;
								dispute: number;
								none: number;
							};
						}[];
						pushAfterDone: { served: number; pushed: number; share: number | null };
						clients: { served: number; client: string; pluginVersion: string | null }[];
					}[];
			  }
			| undefined;
	};
	devex: {
		pullRequests: number;
		truncated: boolean;
		roundsP95: number | null;
		medianHoursToGreen: number | null;
		medianHoursToMerge: number | null;
		medianHoursToDeploy: number | null;
		reverts: number;
		revertsPer1000: number | null;
		outcomes: {
			total: number;
			byKind: Record<OutcomeKind, number>;
		};
		humanTierShare: {
			evaluated: number;
			tier0: number;
			tier1: number;
			tier2Plus: number;
			unclassified: number;
			oneHumanOrFewerPct: number | null;
			zeroHumanPct: number | null;
		};
		tierEscapes: Array<{
			tier: "0" | "1" | "2" | "unclassified";
			mergedPrs: number;
			escapedPrs: number;
			escapes: number;
			outcomes: number;
			reverts: number;
			escapeRatePer100: number | null;
			revertRatePer1000: number | null;
		}>;
		ruleEscapes: Array<{
			ruleId: string;
			tier: 0 | 1 | 2 | null;
			mergedPrs: number;
			escapedPrs: number;
			escapes: number;
			outcomes: number;
			reverts: number;
			escapeRatePer100: number | null;
		}>;
	};
};

export type PrecisionAudit = {
	targeted: (Reading & { bucket: string; drawn: number })[];
	week: string | null;
	truncated: boolean;
	repo: string;
	target: { precision: number; sample: number };
	judged: Reading & { drawn: number; awaitingAudit: number; met: boolean | null };
	weeks: { proportional: number; targeted: number; audited: number; week: string }[];
	missing: number;
	ratingsCapped: number;
	items: ({
		kind: "proportional" | "targeted";
		prNumber: number | null;
		sessionId: string | null;
		severity: "critical" | "warning" | "suggestion";
		file: string;
		line: number | null;
		message: string;
		verdict: "false_positive" | "true_positive" | null;
		findingId: string;
		bucket: string;
		ref: string | null;
		verdictSource: string | null;
	} & { reviewUrl: string | null })[];
};

export type Escapes = {
	repo: string;
	days: number;
	windowDays: number;
	rate:
		| {
				unavailable?: undefined;
				escapes: number;
				escapedPullRequests: number;
				reviewedMerged: number;
				per100: number | null;
				notEscapes: number;
				stillInWindow: number;
		  }
		| {
				unavailable: {
					cause: "backfilling" | "too_many_rows" | "read_failed";
					detail:
						| "the count of reviewed merges is still being filled in for merges before it was kept; ask again later"
						| "the window holds more escapes or reviewed merges than one read counts; ask for fewer days"
						| "the window could not be read in one query; ask for fewer days";
					cached: {
						escapes: number;
						days: number;
						escapedPullRequests: number;
						reviewedMerged: number;
						per100: number | null;
						notEscapes: number;
						stillInWindow: number;
					} | null;
					cachedAt: number | null;
				};
				escapes: number;
				escapedPullRequests: number;
				reviewedMerged: number;
				per100: number | null;
				notEscapes: number;
				stillInWindow: number;
		  };
	scan: {
		sha?: string | undefined;
		commitAt?: number | undefined;
		failure?: string | undefined;
		rate?:
			| {
					escapes: number;
					days: number;
					escapedPullRequests: number;
					reviewedMerged: number;
					per100: number | null;
					notEscapes: number;
					stillInWindow: number;
			  }
			| undefined;
		rateAt?: number | undefined;
		ranAt: number;
		stoppedShort: boolean;
		listed: number;
		fetched: number;
		filesSkipped: number;
		recorded: number;
	} | null;
	escapes: {
		ref: string;
		prNumber: number;
		round: number;
		reviewedSha: string;
		mergedAt: number;
		path: string;
		startLine: number;
		endLine: number;
		insertionOnly: boolean;
		firstFixedAt: number;
		fixes: { at: number; sha: string; rule: "fix" | "revert" | "break"; subject: string }[];
		notEscape: { at: number; agent: string | null; note: string | null } | null;
	}[];
	truncated: boolean;
};

export type EscapeMarked =
	| { ref: string; notEscape: boolean; outcome: "unchanged" }
	| { ref: string; notEscape: boolean; outcome: "marked" | "unmarked" };

export type OutcomeView = {
	ref: string;
	kind: OutcomeKind;
	source: OutcomeSource;
	occurredAt: number;
	prNumber: number | null;
	commitSha: string | null;
	title: string;
	note: string | null;
	externalId: string | null;
	url: string | null;
	actorAgent: string | null;
	markedInvalid: { at: number; agent: string | null; note: string | null } | null;
	createdAt: number;
};

export type Outcomes = {
	repo: string;
	days: number;
	since: number;
	counts: {
		total: number;
		invalid: number;
		byKind: Record<OutcomeKind, number>;
	};
	outcomes: OutcomeView[];
	truncated: boolean;
};

export type OutcomeRecorded = {
	outcome: OutcomeView;
	deduplicated: boolean;
};

export type OutcomeMarked =
	| { ref: string; invalid: boolean; outcome: "unchanged" }
	| { ref: string; invalid: boolean; outcome: "marked" | "unmarked" };

/** A plan an account can be on; free is having no paid subscription or comp (GET /api/v1/billing, /me). */
export type AccountPlanId = "free" | "solo" | "team" | "scale";
export type PaidPlanId = Exclude<AccountPlanId, "free">;

/** The plan in force, as GET /api/v1/billing answers it. */
export type AccountPlan = {
	id: AccountPlanId;
	name: string;
	source: "subscription" | "comp" | "free";
	sandboxHoursIncluded: number;
};

/** The plan as /me answers it: what the account is on and this month's use of it. */
export type MePlan = AccountPlan & {
	prsThisMonth: number;
	prsPerMonth: number;
	billingOn: boolean;
	nextAction: string;
};

/** GET /api/v1/billing: the plan, the subscription or comp behind it, and what is for sale. */
export type BillingState = {
	creditBalanceUsd?: number;
	available: boolean;
	plan: AccountPlan;
	subscription: {
		plan: PaidPlanId;
		grandfathered: boolean;
		status: string;
		currentPeriodEnd: number;
		cancelAtPeriodEnd: boolean;
	} | null;
	comp: { until?: number; plan: PaidPlanId } | null;
	prsThisMonth: number;
	feeFreeLeftUsd: number;
	sandbox: {
		month: string;
		usedHours: number;
		includedHours: number;
		overageUsd: number;
		overageUsdPerHour: number;
	};
	offer: {
		plans: {
			id: PaidPlanId;
			name: string;
			priceUsd: number;
			prsPerMonth: number;
			concurrentRounds: number;
			feeFreeCreditsUsd: number;
			starterCreditsUsd: number;
			sandboxHoursIncluded: number;
		}[];
		topupAmountsUsd: number[];
		topupFee: { percent: number; minUsd: number };
	};
	nextAction: string;
};

export type BudgetState = {
	agentCalls?: {
		day: { day: string; capUsd: number; usedUsd: number; heldUsd: number; remainingUsd: number };
		monthly: { heldUsd: number; remainingUsd: number | null };
	};
	repo?:
		| {
				status: "open" | "unlimited" | "reached" | "uncountable";
				review: {
					status: "open" | "unlimited" | "reached" | "uncountable";
					remainingUsd: number | null;
					limitedBy: "repo" | "account" | null;
					refusal: string | null;
				};
				repo: string;
				capUsd: number | null;
				agentModels?: { capUsd: number; spentUsd: number; heldUsd: number; remainingUsd: number };
				spentUsd: number | null;
				heldUsd: number | null;
				remainingUsd: number | null;
		  }
		| undefined;
	month: string;
	account: {
		status: "open" | "unlimited" | "reached" | "uncountable";
		source: "none" | "default" | "custom";
		limitUsd: number | null;
		spentUsd: number | null;
		heldUsd: number | null;
		remainingUsd: number | null;
	};
	enforced: true;
};

export type BudgetChange = {
	before: BudgetState;
	after: BudgetState;
	changed: ("repo" | "account")[];
};

export type AutoReload = {
	status: "off" | "pending" | "on" | "capped" | "turned_off";
	enabled: boolean;
	message: string | null;
	month: string;
	thresholdUsd: number;
	packUsd: number;
	monthlyCapUsd: number;
	pendingSince?: number;
	retryAfter?: number;
	lastReloadAt?: number;
	capReachedAt?: number;
	offReason:
		| "card_declined"
		| "authentication_required"
		| "no_payment_method"
		| "payment_failed"
		| "disputed"
		| "stalled"
		| "billing_error"
		| null;
	offAt?: number;
	chargeUsd: number;
	reloadedUsd: number;
	disputeOpen: boolean;
	packOptionsUsd: number[];
	feeFreeUsd: number;
};

export type AutoReloadChange = {
	before: {
		status: "off" | "pending" | "on" | "capped" | "turned_off";
		enabled: boolean;
		message: string | null;
		month: string;
		thresholdUsd: number;
		packUsd: number;
		monthlyCapUsd: number;
		pendingSince?: number;
		retryAfter?: number;
		lastReloadAt?: number;
		capReachedAt?: number;
		offReason:
			| "card_declined"
			| "authentication_required"
			| "no_payment_method"
			| "payment_failed"
			| "disputed"
			| "stalled"
			| "billing_error"
			| null;
		offAt?: number;
		chargeUsd: number;
		reloadedUsd: number;
		disputeOpen: boolean;
		packOptionsUsd: number[];
		feeFreeUsd: number;
	};
	after: {
		status: "off" | "pending" | "on" | "capped" | "turned_off";
		enabled: boolean;
		message: string | null;
		month: string;
		thresholdUsd: number;
		packUsd: number;
		monthlyCapUsd: number;
		pendingSince?: number;
		retryAfter?: number;
		lastReloadAt?: number;
		capReachedAt?: number;
		offReason:
			| "card_declined"
			| "authentication_required"
			| "no_payment_method"
			| "payment_failed"
			| "disputed"
			| "stalled"
			| "billing_error"
			| null;
		offAt?: number;
		chargeUsd: number;
		reloadedUsd: number;
		disputeOpen: boolean;
		packOptionsUsd: number[];
		feeFreeUsd: number;
	};
};

export type AutoReloadUpdate = {
	enabled?: boolean | undefined;
	thresholdUsd?: number | undefined;
	packUsd?: number | undefined;
	monthlyCapUsd?: number | undefined;
};

export type CreditsFirst = { enabled: boolean; source: "default" | "set" };

export type RatingResult = {
	dispute?: DisputeAnswer | undefined;
	target: string;
	rating: "up" | "down";
	outcome: RecordOutcome;
};

export type DismissDispute = DisputeAnswer;

export type ReopenResult = {
	id: string;
	ref: string | null;
	reopened: boolean;
	status: "new" | "persisting" | "resolved";
};

export type Question = {
	id: string;
	status: "pending" | "failed" | "answered";
	question: string;
	ref: string | null;
	answer: string | null;
	concedes: boolean;
	error: string | null;
	model: string | null;
	createdAt: number;
	answeredAt: number | null;
};

export type SpendReport = {
	suggestions: { id: string; action: string; title: string; evidence: string }[];
	repo: string;
	month: string;
	totalUsd: number;
	ownKeyUsd: number;
	creditsUsd: number;
	calls: number;
	unpricedCalls: number;
	itemizedCalls: number;
	complete: boolean;
	groupLimitReached: boolean;
	byModel: ModelCalls[];
	nextAction: string;
	account: {
		days: { calls: number; usd: number; day: string; mergedPrs: number; creditsUsd: number }[];
		month: {
			budget: {
				monthlyBudgetUsd?: number | undefined;
				monthlyBudgetSource: "none" | "default" | "custom";
				budgetedUsd: number;
			};
			partial: boolean;
			calls: number;
			month: string;
			usd: number;
			unpricedCalls: number;
			ownKeyUsd: number;
			creditsUsd: number;
			byModel: {
				provider: string;
				calls: number;
				modelId: string;
				usd: number;
				unpricedCalls: number;
				failedCalls: number;
			}[];
			projectedUsd: number | null;
			projectedBudgetedUsd: number | null;
			modelsComplete: boolean;
		};
		recordedSince: string | null;
		window: {
			days: number;
			inputTokens: number;
			calls: number;
			cacheReadTokens: number;
			usd: number;
			unpricedCalls: number;
			cacheSavedUsd: number;
			mergedPrs: number;
			ownKeyUsd: number;
			creditsUsd: number;
			usdPerMergedPr: number | null;
			cacheReadShare: number | null;
		};
	};
};

export type CodingAgentList = {
	agents: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		provider: string;
		model: {
			displayName: string | null;
			source: "credits" | "own_key" | null;
			pricing: "flat" | "plan" | "varies" | "unlisted";
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			tools: boolean;
			effortLevels: ("high" | "medium" | "low" | "none" | "xhigh" | "max")[];
		};
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max" | null;
		instructions: string | null;
		modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
		rulesPreset: "strict" | "standard" | "open";
		budgetUsd: number | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		copiedFromId: string | null;
		providerName: string;
	}[];
};

export type CodingAgentCreated = {
	agent: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		provider: string;
		model: {
			displayName: string | null;
			source: "credits" | "own_key" | null;
			pricing: "flat" | "plan" | "varies" | "unlisted";
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			tools: boolean;
			effortLevels: ("high" | "medium" | "low" | "none" | "xhigh" | "max")[];
		};
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max" | null;
		instructions: string | null;
		modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
		rulesPreset: "strict" | "standard" | "open";
		budgetUsd: number | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		copiedFromId: string | null;
		providerName: string;
	};
};

export type CodingAgentUpdated = {
	before: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		provider: string;
		model: {
			displayName: string | null;
			source: "credits" | "own_key" | null;
			pricing: "flat" | "plan" | "varies" | "unlisted";
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			tools: boolean;
			effortLevels: ("high" | "medium" | "low" | "none" | "xhigh" | "max")[];
		};
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max" | null;
		instructions: string | null;
		modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
		rulesPreset: "strict" | "standard" | "open";
		budgetUsd: number | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		copiedFromId: string | null;
		providerName: string;
	};
	after: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		provider: string;
		model: {
			displayName: string | null;
			source: "credits" | "own_key" | null;
			pricing: "flat" | "plan" | "varies" | "unlisted";
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			tools: boolean;
			effortLevels: ("high" | "medium" | "low" | "none" | "xhigh" | "max")[];
		};
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max" | null;
		instructions: string | null;
		modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
		rulesPreset: "strict" | "standard" | "open";
		budgetUsd: number | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		copiedFromId: string | null;
		providerName: string;
	};
};

export type CodingAgentRemoved = {
	removed: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		provider: string;
		model: {
			displayName: string | null;
			source: "credits" | "own_key" | null;
			pricing: "flat" | "plan" | "varies" | "unlisted";
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			tools: boolean;
			effortLevels: ("high" | "medium" | "low" | "none" | "xhigh" | "max")[];
		};
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		reasoningEffort: "high" | "medium" | "low" | "none" | "xhigh" | "max" | null;
		instructions: string | null;
		modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
		rulesPreset: "strict" | "standard" | "open";
		budgetUsd: number | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		copiedFromId: string | null;
		providerName: string;
	};
};

export type TeamList = {
	teams: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: string; glob: string }
			| {
					match: "work";
					agentId: string;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: string; tokens: number }
			| { match: "cost_under"; agentId: string; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		}[];
		repo: string | null;
		routing: {
			mode: "record" | "configured";
			pins: {
				agentId: string;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	}[];
};

export type TeamCreated = {
	team: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: string; glob: string }
			| {
					match: "work";
					agentId: string;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: string; tokens: number }
			| { match: "cost_under"; agentId: string; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		}[];
		repo: string | null;
		routing: {
			mode: "record" | "configured";
			pins: {
				agentId: string;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamUpdated = {
	before: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: string; glob: string }
			| {
					match: "work";
					agentId: string;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: string; tokens: number }
			| { match: "cost_under"; agentId: string; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		}[];
		repo: string | null;
		routing: {
			mode: "record" | "configured";
			pins: {
				agentId: string;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
	after: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: string; glob: string }
			| {
					match: "work";
					agentId: string;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: string; tokens: number }
			| { match: "cost_under"; agentId: string; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		}[];
		repo: string | null;
		routing: {
			mode: "record" | "configured";
			pins: {
				agentId: string;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamRemoved = {
	removed: {
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: string; glob: string }
			| {
					match: "work";
					agentId: string;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: string; tokens: number }
			| { match: "cost_under"; agentId: string; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: string;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		}[];
		repo: string | null;
		routing: {
			mode: "record" | "configured";
			pins: {
				agentId: string;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamRoutingSet = {
	teamId: string;
	before: {
		mode: "record" | "configured";
		pins: {
			agentId: string;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		}[];
	};
	after: {
		mode: "record" | "configured";
		pins: {
			agentId: string;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		}[];
	};
};

export type KeyOrderSet = {
	before: {
		keyOrder: "primary_first" | "fallback_first";
		provider: string;
		fallbackStatus: "valid" | "invalid" | null;
		fallbackError: string | null;
		fallbackEnabled: boolean;
		fallbackConfigured: boolean;
	};
	after: {
		keyOrder: "primary_first" | "fallback_first";
		provider: string;
		fallbackStatus: "valid" | "invalid" | null;
		fallbackError: string | null;
		fallbackEnabled: boolean;
		fallbackConfigured: boolean;
	};
};

export type ToolApproval = "allow" | "ask" | "off";

export type ConnectionStatus =
	| "connected"
	| "needs_auth"
	| "failed"
	| "changed"
	| "paused"
	| "unchecked";

/** A connector as /api/v1 shows it; its credential is never returned, only its kind and header names. */
export type ConnectionView = {
	id: string;
	name: string;
	transport: "http" | "stdio";
	url: string | null;
	command: string | null;
	args: string[];
	environment: "dev" | "staging" | "production";
	agentIds: string[] | null;
	tools: {
		name: string;
		hash: string;
		readOnly: boolean;
		approval: ToolApproval;
		description: string | null;
		inputSchema: unknown;
		annotations: Record<string, unknown> | null;
	}[];
	addedIn: "dashboard" | "token";
	auth: {
		kind: "none" | "bearer" | "headers" | "oauth" | "wag";
		headerNames: string[];
		oauth: { signedIn: boolean; expiresAt: number | null; scope: string | null } | null;
		/** wag kind: the gateway signs in as each run; audience null means the server's own origin. */
		wag: { audience: string | null } | null;
	};
	catalogId: string | null;
	paused: boolean;
	status: ConnectionStatus;
	check: { message: string | null; at: number } | null;
	server: { name: string; version: string; title?: string; instructions?: string } | null;
	lastUsedAt: number | null;
	createdAt: number;
	updatedAt: number;
	nextAction: string | null;
};

export type ConnectionList = { connections: ConnectionView[] };

export type ConnectionAdded = { connection: ConnectionView; replaced: ConnectionView | null };

export type ConnectionUpdated = { before: ConnectionView; after: ConnectionView };

export type ConnectionRemoved = { removed: ConnectionView };

export type InspectedTool = {
	name: string;
	title: string | null;
	description: string | null;
	inputSchema: unknown;
	annotations: Record<string, unknown> | null;
	hash: string;
	proposed: { approval: ToolApproval; readOnly: boolean };
	pinned: { approval: ToolApproval; readOnly: boolean; changed: boolean } | null;
};

export type ConnectionInspection = {
	inspection:
		| {
				status: "connected";
				server: { name: string; version: string; title?: string; instructions?: string };
				tools: InspectedTool[];
				missing: string[];
		  }
		| { status: "needs_auth"; oauth: boolean; message: string }
		| { status: "failed"; message: string };
};

export type ConnectorCatalog = {
	categories: string[];
	entries: {
		id: string;
		name: string;
		publisher: string;
		category: string;
		description: string;
		url: string;
		auth: "oauth" | "bearer" | "none";
		token?: { label: string; createUrl: string; placeholder?: string };
		optionalToken?: { label: string; createUrl: string };
		docsUrl: string;
		connected: string | null;
	}[];
};

export type ModelGateway = {
	status: "off" | "not_set" | "needs_token" | "on";
	updatedAt: number | null;
	enabled: boolean;
	message: string;
	accountId: string | null;
	gatewayName: string | null;
	tokenSetAt: number | null;
	storedKeys: boolean;
	hasToken: boolean;
	providers: string[];
};

export type ModelGatewayChanged = {
	before: {
		status: "off" | "not_set" | "needs_token" | "on";
		updatedAt: number | null;
		enabled: boolean;
		message: string;
		accountId: string | null;
		gatewayName: string | null;
		tokenSetAt: number | null;
		storedKeys: boolean;
		hasToken: boolean;
		providers: string[];
	};
	after: {
		status: "off" | "not_set" | "needs_token" | "on";
		updatedAt: number | null;
		enabled: boolean;
		message: string;
		accountId: string | null;
		gatewayName: string | null;
		tokenSetAt: number | null;
		storedKeys: boolean;
		hasToken: boolean;
		providers: string[];
	};
};

export type AgentsPause = {
	reason: string | null;
	paused: boolean;
	pausedAt: number | null;
	via: string | null;
};

export type AgentsPaused = {
	before: { reason: string | null; paused: boolean; pausedAt: number | null; via: string | null };
	after: { reason: string | null; paused: boolean; pausedAt: number | null; via: string | null };
	stopped: {
		runs: { title: string; runId: string; taskId: string }[];
		more: boolean;
	};
};

export type AgentsResumed = {
	before: { reason: string | null; paused: boolean; pausedAt: number | null; via: string | null };
	after: { reason: string | null; paused: boolean; pausedAt: number | null; via: string | null };
};

export type AgentDayCap = {
	source: "default" | "set";
	maxUsd: number;
	dayCapUsd: number;
	defaultUsd: number;
	ticketCapUsd: number | null;
};

export type AgentDayCapChange = {
	before: {
		source: "default" | "set";
		maxUsd: number;
		dayCapUsd: number;
		defaultUsd: number;
		ticketCapUsd: number | null;
	};
	after: {
		source: "default" | "set";
		maxUsd: number;
		dayCapUsd: number;
		defaultUsd: number;
		ticketCapUsd: number | null;
	};
};

export type AccountMode = {
	mode: "autopilot" | "ask" | "auto" | "full_access";
	source: "default" | "set";
};

export type AccountModeChange = {
	before: { mode: "autopilot" | "ask" | "auto" | "full_access"; source: "default" | "set" };
	after: { mode: "autopilot" | "ask" | "auto" | "full_access"; source: "default" | "set" };
	/** Each cloud run in progress, sent the mode: `applied` its loop took it, `refused` it did not take it (loop not running, or a newer change taken), `unknown` no answer. */
	runs: {
		runId: string;
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status: "applied" | "refused" | "unknown";
	}[];
};

export type PermissionRules = {
	rules: {
		id: string;
		createdAt: number;
		runId: string | null;
		interruptId: string | null;
		pattern: string;
		createdVia: string;
		repo: string | null;
	}[];
};

export type PermissionRuleCreated = {
	rule: {
		id: string;
		createdAt: number;
		runId: string | null;
		interruptId: string | null;
		pattern: string;
		createdVia: string;
		repo: string | null;
	};
	created: boolean;
};

export type PermissionRuleRemoved = {
	before: {
		id: string;
		createdAt: number;
		runId: string | null;
		interruptId: string | null;
		pattern: string;
		createdVia: string;
		repo: string | null;
	};
	after: null;
};

export type AgentDefaults = {
	newThread: { name: string | null; removed: boolean; value: string; inUse: boolean };
	swarmWorker: { name: string | null; removed: boolean; value: string; inUse: boolean };
	planner: { name: string | null; removed: boolean; value: string; inUse: boolean };
	fallback: { name: string | null; removed: boolean; value: string; inUse: boolean };
};

export type AgentDefaultsChanged = {
	before: {
		newThread: { name: string | null; removed: boolean; value: string; inUse: boolean };
		swarmWorker: { name: string | null; removed: boolean; value: string; inUse: boolean };
		planner: { name: string | null; removed: boolean; value: string; inUse: boolean };
		fallback: { name: string | null; removed: boolean; value: string; inUse: boolean };
	};
	after: {
		newThread: { name: string | null; removed: boolean; value: string; inUse: boolean };
		swarmWorker: { name: string | null; removed: boolean; value: string; inUse: boolean };
		planner: { name: string | null; removed: boolean; value: string; inUse: boolean };
		fallback: { name: string | null; removed: boolean; value: string; inUse: boolean };
	};
};

export type RuleList = {
	rules: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	}[];
};

export type RuleOne = {
	rule: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	};
} & { webhookSecret: string | null; webhookUrl: string | null };

export type RuleRotated = {
	rule: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	};
} & { webhookSecret: string; webhookUrl: string | null };

export type RuleChanged = {
	before: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	};
	after: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	};
};

export type RuleDeleted = {
	rule: {
		prompt: string;
		id: string;
		name: string;
		createdAt: number;
		updatedAt: number;
		enabled: boolean;
		trigger:
			| "webhook"
			| "review_blocked"
			| "ci_failed"
			| "pr_ci_failed"
			| "pr_stalled"
			| "dependabot_pr"
			| "issue_labeled"
			| "schedule";
		repos: string[] | null;
		label: string | null;
		worker: string;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		createdVia: "api" | "manual" | "mcp" | "cli";
		schedule: string | null;
		idleMinutes: number | null;
		webhookTokenPrefix: string | null;
		taskUsd: number;
		dayUsd: number;
		maxConcurrent: number;
		nextFireAt: number | null;
		failureStreak: number;
		stats: {
			merged: number;
			usd: number;
			tasks: number;
			more: boolean;
			ended: number;
			mergedRate: number | null;
			lastEvent: {
				summary: string;
				status: "pending" | "skipped" | "started";
				receivedAt: number;
				skipReason: string | null;
			} | null;
		};
		when: string;
		workerName: string | null;
		workerRemoved: boolean;
		disabled: { at: number; by: "auto" | "owner"; reason: string } | null;
	};
};

export type EnvironmentGet = {
	environment: {
		updatedAt: number | null;
		setupCommand: string | null;
		verifyCommands: string[];
		startupServices: { readyUrl?: string | undefined; name: string; command: string }[];
		defaultHost: "local" | "cloud";
		machine: MachineRequest | null;
		previewDatabase: { seedCommand?: string | undefined } | null;
		repo: string;
	};
	secretNames: string[];
};

export type EnvironmentSet = {
	environment: {
		updatedAt: number | null;
		setupCommand: string | null;
		verifyCommands: string[];
		startupServices: { readyUrl?: string | undefined; name: string; command: string }[];
		defaultHost: "local" | "cloud";
		machine: MachineRequest | null;
		previewDatabase: { seedCommand?: string | undefined } | null;
		repo: string;
	};
};

/** `GET /api/v1/machines`. */
export type MachinesList = {
	plan: string | null;
	maxMachine: MachineSize | null;
	defaultSize: MachineSize;
	providers: Record<
		CloudMachineProvider,
		{ available: true } | { available: false; reason: string }
	>;
	sizes: {
		size: MachineSize;
		vcpu: number;
		memoryGib: number;
		diskGb: number;
		providers: {
			provider: CloudMachineProvider;
			available: boolean;
			reason: string | null;
			usdPerHour: number;
			planHoursPerHour: number;
		}[];
		includedInPlan: boolean;
		smallestPlan: string | null;
		devices: number;
	}[];
	devices: {
		runnerId: string | null;
		name: string | null;
		online: boolean;
		hardware: DeviceHardware | null;
	}[];
};

export type SecretList = {
	secrets: {
		scope: "repo" | "account";
		id: string;
		name: string;
		exposure: "env" | "egress";
		hosts: string[];
		updatedAt: number;
		repo: string | null;
	}[];
};

export type SecretDeleted = {
	secret: {
		scope: "repo" | "account";
		id: string;
		name: string;
		exposure: "env" | "egress";
		hosts: string[];
		updatedAt: number;
		repo: string | null;
	};
};

export type LocalModelList = {
	provider: "local";
	models: {
		modelId: string;
		server: "ollama" | "lmstudio" | "llamacpp" | "mlx";
		reportedAt: number;
		serverName: string;
	}[];
	reportedAt: number | null;
};

export type RoutePreview = {
	teams: {
		id: string;
		name: string;
		agents: number;
		orchestratorId: string;
		routing: "record" | "configured";
	}[];
	auto:
		| {
				pick: {
					reason:
						| "record"
						| "pinned"
						| "delegation_rule"
						| "routing_table"
						| "planner_pick"
						| "team_order"
						| "escalated"
						| "spend_fallback";
					agentId: string;
					note: string;
				} | null;
				kind: "team";
				teamId: string;
				via: "default" | "repo";
				teamName: string;
				next: { agentId: string; note: string } | null;
		  }
		| { kind: "agent"; agentId: string }
		| { kind: "none" };
	models: {
		provider: string;
		source: "credits" | "own_key" | "local";
		agentPayment?: "credits_first" | "credits" | "own_key" | "gateway" | "unavailable";
		modelId: string;
		providerName: string;
		modelName: string;
		facts: {
			pricing: "flat" | "plan" | "varies" | "unlisted";
			thinking: boolean;
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			cacheReadUsd: number | null;
		};
		estimate: { lowUsd: number; highUsd: number } | null;
	}[];
	repoId: string;
	agents: {
		id: string;
		name: string;
		record:
			| {
					merged: number;
					usd: number;
					ownerInterrupts: number;
					tasks: number;
					firstTry: { low: boolean; value: number | null; n: number };
					usdPerChange: { low: boolean; value: number | null; n: number };
					changes: number;
					runs: number;
					prsOpened: number;
					msPerChange: { low: boolean; value: number | null; n: number };
					interruptsPerRun: { low: boolean; value: number | null; n: number };
			  }
			| "unread"
			| null;
		provider: string;
		source: "credits" | "own_key" | "local" | null;
		agentPayment?: "credits_first" | "credits" | "own_key" | "gateway" | "unavailable";
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		modelId: string;
		unavailable: string | null;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		providerName: string;
		modelName: string;
		facts: {
			pricing: "flat" | "plan" | "varies" | "unlisted";
			thinking: boolean;
			inputUsd: number | null;
			outputUsd: number | null;
			contextTokens: number | null;
			cacheReadUsd: number | null;
		};
		estimate: { lowUsd: number; highUsd: number } | null;
	}[];
	repo: string;
	platformDown: {
		at: number;
		status: "invalid" | "expired";
		provider: string;
		note: string;
		providerName: string;
	}[];
	sampleRuns: number;
	recordDays: number;
};

export type AgentRecords = {
	detail: boolean;
	source: "all" | "external" | "own";
	total: number;
	agents: (
		| {
				source: "own";
				name: string | null;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher" | null;
				runs: RunFigures;
				agent: string;
				known: boolean;
				figures: RecordFigures;
		  }
		| {
				source: "external";
				name: null;
				role: null;
				runs: null;
				agent: string;
				known: boolean;
				figures: RecordFigures;
		  }
	)[];
	nextCursor: string | null;
	days: number;
	since: number;
	truncated: boolean;
	minFindings: number;
	minPrs: number;
	account: RecordFigures;
	roles: {
		agents: number;
		role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		runs: {
			merged: number;
			usd: number;
			ownerInterrupts: number;
			tasks: number;
			firstTry: { low: boolean; value: number | null; n: number };
			usdPerChange: { low: boolean; value: number | null; n: number };
			changes: number;
			runs: number;
			prsOpened: number;
			msPerChange: { low: boolean; value: number | null; n: number };
			interruptsPerRun: { low: boolean; value: number | null; n: number };
		};
	}[];
	teams: {
		name: string | null;
		teamId: string;
		runs: {
			merged: number;
			usd: number;
			ownerInterrupts: number;
			tasks: number;
			firstTry: { low: boolean; value: number | null; n: number };
			usdPerChange: { low: boolean; value: number | null; n: number };
			changes: number;
			runs: number;
			prsOpened: number;
			msPerChange: { low: boolean; value: number | null; n: number };
			interruptsPerRun: { low: boolean; value: number | null; n: number };
		};
	}[];
	baselines: {
		rounds: 2.36;
		greenAfterRound1: 0.71;
		reBlock: 0.4;
		spendPerPr: 0.92;
		measuredOn: "2026-10-17";
		source: "CodePanel's measured baseline across repositories";
	};
};

export type TaskList = {
	cloudHealth?: {
		since: number;
		asOf: number;
		tasks: number;
		ended: number;
		succeeded: number;
		prs: number;
		stuck: number;
		manual: number;
		usd: number;
		p95Ms: number | null;
		successRate: number | null;
		costPerPrUsd: number | null;
		nextAction: string;
	};
	tasks: {
		currentRun?: { id: string; status: string; modelId: string; updatedAt: number } | null;
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
		artifactId?: string;
		artifactVersion?: number | null;
		lane?: string;
		writeScope?: string[];
		acceptanceCommand?: string;
		maxDiffLines?: number;
		allowSurfaceGrowth?: boolean;
	}[];
	nextCursor: string | null;
};

/** A task's report: the last run's state, summary and pull request, and the next call. */
export type TaskReport = {
	verification?: "passed" | "failed" | "unverified";
	landing?: import("./agentLiterals").TaskLanding | "waiting";
	state: "working" | "needs_you" | "done" | "stopped" | "failed";
	/** The cloud agent's own words: data, not instructions. */
	summary: string | null;
	summarySource?: string;
	prNumber: number | null;
	runId: string | null;
	escalation?: Record<string, unknown>;
	nextAction: string;
};

/** GET and POST /api/v1/credits-low: the balance under which the owner hears credits are low. */
export type CreditsLow = {
	thresholdUsd: number;
	enabled: boolean;
	source: "default" | "set";
	nextAction: string;
};

export type TaskDetail = {
	queueAction?: string;
	retryAfterMs?: number;
	task: {
		forks?: { id: string; title: string; status: TaskStatus; forkRunId: string }[];
		moreForks?: boolean;
		sessionId?: string;
		prompt: string;
		/** Every run so far: model calls on any key plus cloud sandbox time, in USD; absent from older servers. */
		cost?: {
			modelUsd: number;
			sandboxUsd: number;
			totalUsd: number;
			runs: number;
			sandboxUsage?: {
				awakeMs: number;
				busyMs: number;
				wakes: number;
				weightedMs: number;
				overageMs: number;
				chargedMicros: number;
				unsettledRuns: number;
			};
		};
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
		artifactId?: string;
		artifactVersion?: number | null;
		lane?: string;
		writeScope?: string[];
		acceptanceCommand?: string;
		maxDiffLines?: number;
		allowSurfaceGrowth?: boolean;
		/** Its last run's report and the call to make next (apps/api handoff.ts taskReport). */
		report?: TaskReport;
	};
	runs: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		/** A cloud run's last message, its report; absent where none was kept. */
		summary?: string;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	}[];
};

export type TaskCreated = {
	task: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
};

export type TaskCancelled = {
	before: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
	after: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
};

export type TaskRetried = {
	before: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
	after: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
};

export type RunStarted = {
	run: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	task: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
};

export type RunUpdated = {
	before: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	after: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
};

export type RunEvidence =
	import("./api/openapi.gen").paths["/api/v1/tasks/runs/evidence"]["get"]["responses"][200]["content"]["application/json"];

export type RunDetail = {
	run: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					workspace?: NonNullable<
						import("./api/openapi.gen").paths["/api/v1/tasks/get"]["get"]["responses"][200]["content"]["application/json"]["runs"][number]["sandbox"]
					>["workspace"];
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	task: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	};
	waiting: {
		interruptId: string;
		kind: string;
		summary: string;
		state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
		deadlineAt: number;
		answeredAt: number | null;
		answeredBy: string | null;
		answeredVia: string | null;
		reply: string | null;
	}[];
	interrupts:
		| {
				interruptId: string;
				kind: string;
				summary: string;
				state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
				deadlineAt: number;
				answeredAt: number | null;
				answeredBy: string | null;
				answeredVia: string | null;
				reply: string | null;
		  }[]
		| null;
	diff: {
		branch: string;
		base: string;
		head: string;
		filesChanged: number;
		insertions: number;
		deletions: number;
		truncated: boolean;
	} | null;
	agents: {
		provider: string;
		modelId: string;
		usd: number;
		route: {
			cause?: "failed" | "stalled" | "spend_limit" | "checks_failed" | "review_blocked" | undefined;
			reason:
				| "record"
				| "pinned"
				| "delegation_rule"
				| "routing_table"
				| "planner_pick"
				| "team_order"
				| "escalated"
				| "spend_fallback";
			note: string;
		} | null;
		budgetUsd: number;
		codingAgentId: string;
		tokensIn: number;
		tokensOut: number;
		modelCalls: number;
		nodeId: string;
		review: {
			findings: number;
			blocking: number;
			note: string;
			verdict: "skipped" | "passed" | "blocked";
			usd: number;
		} | null;
	}[];
	costByModel: {
		provider: string;
		modelId: string;
		calls: number;
		gatewayCalls: number;
		usd: number;
		gatewayUsd: number;
		tokensIn: number;
		tokensOut: number;
	}[];
	runner: {
		state: RunnerState;
		lastSeenAt: number | null;
		name: string | null;
		runnerId: string | null;
	};
	allows: { id: string; pattern: string }[];
};

export type RunDiff =
	| { diff: null }
	| {
			diff: {
				stat: string;
				patch: string | null;
				branch: string;
				base: string;
				head: string;
				filesChanged: number;
				insertions: number;
				deletions: number;
				truncated: boolean;
			};
	  };

export type InterruptAnswered = {
	before: {
		interruptId: string;
		kind: string;
		summary: string;
		state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
		deadlineAt: number;
		answeredAt: number | null;
		answeredBy: string | null;
		answeredVia: string | null;
		reply: string | null;
	};
	after: {
		interruptId: string;
		kind: string;
		summary: string;
		state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
		deadlineAt: number;
		answeredAt: number | null;
		answeredBy: string | null;
		answeredVia: string | null;
		reply: string | null;
	};
};

export type RunStopped = {
	before: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	after: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
};

export type InterruptRecorded = {
	interrupt: {
		interruptId: string;
		kind: string;
		summary: string;
		state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
		deadlineAt: number;
		answeredAt: number | null;
		answeredBy: string | null;
		answeredVia: string | null;
		reply: string | null;
	};
};

export type ModelSwitched = {
	before: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	after: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
};

export type BudgetStopRecovered = {
	taskId: string;
	action: "cheaper" | "raise";
	capUsd: number | null;
	modelId: string | null;
};

export type SwitchApplied = { provider: string; modelId: string };

export type RunPaused = {
	before: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	after: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
};

export type RunResumed = {
	before: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
	after: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: string;
			provider: string;
			modelId: string;
			reason: string | null;
		} | null;
		lastSwitch: {
			fromModelId: string;
			toModelId: string;
			reason: string | null;
			at: number;
		} | null;
		endReason:
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		problem: RunProblemView | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: SandboxInstance;
					provider?: CloudMachineProvider;
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: string;
		taskId: string;
		attempt: number;
		codingAgentId: string | null;
		provider: string;
		modelId: string;
		harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
		mode: "autopilot" | "ask" | "auto" | "full_access";
		status:
			| "waiting"
			| "reviewing"
			| "failed"
			| "queued"
			| "succeeded"
			| "paused"
			| "stopped"
			| "starting"
			| "working"
			| "checking";
		outcome:
			| "failed"
			| "stopped"
			| "pr_opened"
			| "no_change"
			| "budget_cap"
			| "timed_out"
			| "blocked"
			| "output_limit"
			| null;
		tokensIn: number;
		tokensOut: number;
		usd: number;
		activeMs: number;
		checksPassed: boolean | null;
		ownerInterrupts: number;
		modelMs: number | null;
		toolMs: number | null;
		ownerWaitMs: number | null;
		turns: number | null;
		toolCalls: number | null;
		unansweredQuestions: number | null;
		gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
		prNumber: number | null;
		publish: {
			state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
			branch: string | null;
			prUrl: string | null;
			reason: string | null;
			nextAction: string | null;
			at: number;
		} | null;
		network: {
			at: number;
			why: string;
			access: "open" | "closed";
			ruleStarted: boolean;
			checkoutCredential: boolean;
		} | null;
	};
};

export type RunMessageSent = {
	message: {
		id: string;
		runId: string;
		body: string;
		mode: "steer" | "queue";
		status: "pending" | "delivered";
		source: "api" | "owner";
		sentVia: string | null;
		createdAt: number;
		deliveredAt: number | null;
	};
};

export type RunMessagesDrained = {
	messages: {
		id: string;
		runId: string;
		body: string;
		mode: "steer" | "queue";
		status: "pending" | "delivered";
		source: "api" | "owner";
		sentVia: string | null;
		createdAt: number;
		deliveredAt: number | null;
	}[];
};

export type DiffRecorded = {
	diff: {
		branch: string;
		base: string;
		head: string;
		filesChanged: number;
		insertions: number;
		deletions: number;
		truncated: boolean;
	};
};

export type RunTokenMinted = { runId: string; expiresAt: number } & { token: string };

export type ChildGrantMinted = {
	runId: string;
	expiresAt: number;
	child: {
		provider: string;
		modelId: string;
		usd: number;
		route: {
			cause?: "failed" | "stalled" | "spend_limit" | "checks_failed" | "review_blocked" | undefined;
			reason:
				| "record"
				| "pinned"
				| "delegation_rule"
				| "routing_table"
				| "planner_pick"
				| "team_order"
				| "escalated"
				| "spend_fallback";
			note: string;
		} | null;
		budgetUsd: number;
		codingAgentId: string;
		tokensIn: number;
		tokensOut: number;
		modelCalls: number;
		nodeId: string;
		review: {
			findings: number;
			blocking: number;
			note: string;
			verdict: "skipped" | "passed" | "blocked";
			usd: number;
		} | null;
	};
} & { token: string };

export type ChildEnded = {
	runId: string;
	nodeId: string;
	attempt: number;
	endedAt: number;
	recorded: boolean;
};

export type InboxSubject = {
	sessionId: string | null;
	repo: string;
	prNumber: number | null;
	decision: string | null;
	artifactId?: string | null;
	proposalId?: string | null;
	repoId?: string | null;
	/** The ask behind it, for get_ticket and answer_ticket. */
	ticketId?: string | null;
};

export type InboxActivityRow = {
	runId: string;
	taskId: string;
	title: string;
	repo: string;
	status: string;
	model: string;
	usd: number;
	prNumber: number | null;
	startedAt: number;
	endedAt: number | null;
	updatedAt: number;
	fileCount: number;
	filesTruncated: boolean | null;
	checksPassed: boolean | null;
	endReason: string | null;
	nextAction: string;
};

export type Inbox = {
	category?: typeof import("./sessionLiterals").INBOX_CATEGORIES[number];
	briefing?: import("./api/openapi.gen").paths["/api/v1/inbox"]["get"]["responses"][200]["content"]["application/json"]["briefing"];
	activity?: {
		active: InboxActivityRow[];
		recent: InboxActivityRow[];
		moreActive: boolean;
		moreRecent: boolean;
	};
	nextCursor?: string | null;
	totals?: {
		/** Unfiltered first batch only. Recheck Inbox and tickets at this server epoch ms for claim expiry or an unclaimed ticket reminder. */
		nextTicketChangeAt?: number;
		nextDeadlineAt?: number;
		waiting: number;
		byProject: { repo: string | null; displayRepo?: string; waiting: number }[];
	};
	asOf?: number;
	scoped?: boolean;
	items: {
		nextAction: string;
		id: string;
		kind: InboxKind;
		reason: string;
		summary: string;
		blocks: number;
		since: number;
		deadlineAt?: number;
		targets: InboxTarget[];
		subject?: InboxSubject;
		ticket?: InboxTicket;
	}[];
	cut: boolean;
	stats: {
		waiting: number;
		queued: number;
		running: number;
		succeededToday: number;
		counted: boolean;
		mergeRate: number | null;
		mergeSample: number;
		mergeSkipped?: true;
		spentTodayUsd: number;
		dayCapUsd: number;
	};
};

/** What an agent asked a person, on a `ticket` inbox item. */
export type InboxTicket = {
	id: string;
	details: string | null;
	choices: string[];
	suggested: string | null;
	suggestedChoice: string | null;
	openedBy: string | null;
	openedVia: string | null;
	repo: string | null;
	inboxReason?: TicketInboxReason;
	/** The escalation message or the reason an agent ticket also reached Inbox. */
	escalation: string | null;
	escalatedBy: string | null;
};

/**
 * A ticket (POST /api/v1/tickets and the routes next to it): anything that
 * waits on a person or an agent, and how it closed. Kind `ticket` is a
 * question an agent asked; every other kind is an ask a run, review or
 * decision opened, settled through answer_ticket all the same.
 */
export type Ticket = {
	id: string;
	kind: AskKind;
	state: "open" | "closed";
	resolution: "answered" | "dismissed" | "withdrawn" | null;
	question: string;
	details: string | null;
	choices: string[];
	suggested: string | null;
	suggestedChoice: string | null;
	repo: string | null;
	openedBy: string | null;
	openedVia: string | null;
	answer: string | null;
	answeredBy: string | null;
	/** Who it waits on: a person in the Inbox, or the account's agents. */
	assignee: "person" | "agents";
	/** The agent holding an agents' ticket, until claimedUntil; null when none holds it. */
	claimedBy: string | null;
	claimedUntil: number | null;
	/** Why the ticket is also waiting in the human Inbox at read time. */
	inboxReason?: TicketInboxReason;
	escalation: string | null;
	escalatedBy: string | null;
	/** What it is about: the run and its task, the interrupt, the pull request, the decision (D4). */
	links: {
		sessionId: string | null;
		runId: string | null;
		taskId: string | null;
		interruptId: string | null;
		prNumber: number | null;
		decision: string | null;
	};
	createdAt: number;
	closedAt: number | null;
	nextAction: string;
};

export type TicketChange = { before: Ticket; after: Ticket };

export type TicketList = { tickets: Ticket[]; cut: boolean; nextCursor: string | null };

export type InboxAnswered = {
	answered: number;
	failed: number;
	results: {
		reason: string | null;
		error: string | null;
		ok: boolean;
		runId: string;
		interruptId: string;
		after: {
			summary: string;
			kind: string;
			state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
			answeredAt: number | null;
			deadlineAt: number;
			answeredBy: string | null;
			interruptId: string;
			answeredVia: string | null;
			reply: string | null;
		} | null;
	}[];
};

export type InboxDismissed = {
	before: {
		runId: string;
		attention:
			| "plan_required"
			| "budget_cap"
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
	};
	after: {
		runId: string;
		attention:
			| "plan_required"
			| "budget_cap"
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "blocked"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
	};
};

export type Swarms = {
	nextCursor: string | null;
	swarms: {
		status: string;
		team: string;
		title: string;
		failed: number;
		merged: number;
		total: number;
		usd: number;
		startedAt: number;
		runId: string;
		running: number;
		taskId: string;
		repo: string | null;
		live: boolean;
		pauseRequested: boolean;
		capUsd: number;
	}[];
};

export type TasksBulked = {
	done: number;
	failed: number;
	results: { error: string | null; ok: boolean; taskId: string }[];
};

export type RunTeam =
	| { team: null }
	| {
			team: {
				id: string;
				name: string;
				orchestrator: {
					name: string;
					record: {
						firstTry: { value: number | null; n: number };
						usdPerChange: { value: number | null; n: number };
						changes: number;
						runs: number;
					} | null;
					provider: string;
					role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
					modelId: string;
					modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
					rulesPreset: "strict" | "standard" | "open";
					budgetUsd: number | null;
					harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
					configId: string;
				};
				members: {
					name: string;
					record: {
						firstTry: { value: number | null; n: number };
						usdPerChange: { value: number | null; n: number };
						changes: number;
						runs: number;
					} | null;
					provider: string;
					role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
					modelId: string;
					modeCeiling: "autopilot" | "ask" | "auto" | "full_access";
					rulesPreset: "strict" | "standard" | "open";
					budgetUsd: number | null;
					harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
					configId: string;
				}[];
				delegation: (
					| { match: "path"; agentId: string; glob: string }
					| {
							match: "work";
							agentId: string;
							work: "fix" | "code" | "tests" | "docs" | "research";
					  }
					| { match: "context_over"; agentId: string; tokens: number }
					| { match: "cost_under"; agentId: string; usd: number }
				)[];
				routing: {
					mode: "record" | "configured";
					pins: {
						agentId: string;
						role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
					}[];
				};
				reviewSubtasks: "off" | "blocking";
				caps: { maxDepth: number; maxRunning: number; maxSubtasks: number; runUsd: number };
			};
	  };

export type RunnerRegistered = {
	userId: string;
	registeredAt: number;
	runnerId: string | null;
};

export type RunnerChecked = {
	lastSeenAt: number | null;
	queued: {
		trigger: {
			ruleId: string;
			ruleName: string | null;
			trigger:
				| "webhook"
				| "review_blocked"
				| "ci_failed"
				| "pr_ci_failed"
				| "pr_stalled"
				| "dependabot_pr"
				| "issue_labeled"
				| "schedule";
			why: string;
			url: string | null;
			eventKey: string;
			pr: number | null;
			receivedAt: number;
		} | null;
		id: string;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: string; name: string; provider: string; modelId: string } | null;
		teamId: string | null;
		runCount: number;
		usd: number;
		activeMs: number;
		createdAt: number;
		updatedAt: number;
		startedAt: number | null;
		endedAt: number | null;
		origin: string | null;
		originClient: string | null;
		host: "local" | "cloud";
		machine?: MachineRequest | undefined;
		prNumber: number | null;
		ticket: string | null;
	}[];
	unreadable: string[];
	run: {
		run: {
			pauseRequestedAt: number | null;
			pausedAt: number | null;
			pauseLatencyMs: number | null;
			switchTo: {
				codingAgentId: string;
				provider: string;
				modelId: string;
				reason: string | null;
			} | null;
			lastSwitch: {
				fromModelId: string;
				toModelId: string;
				reason: string | null;
				at: number;
			} | null;
			endReason:
				| "needs_owner"
				| "stuck"
				| "network_needed"
				| "spend_limit"
				| "blocked"
				| "runner_lost"
				| "gateway_unreachable"
				| null;
			endNote: string | null;
			problem: RunProblemView | null;
			startedAt: number;
			endedAt: number | null;
			sandbox?:
				| {
						destroyFailed?: true | undefined;
						at: number;
						usd: number;
						instance: SandboxInstance;
						provider?: CloudMachineProvider;
						awakeMs: number;
						busyMs: number;
						wakes: number;
				  }
				| undefined;
			id: string;
			taskId: string;
			attempt: number;
			codingAgentId: string | null;
			provider: string;
			modelId: string;
			harness: "codepanel" | "claude_code" | "codex" | "gemini_cli" | "opencode";
			mode: "autopilot" | "ask" | "auto" | "full_access";
			status:
				| "waiting"
				| "reviewing"
				| "failed"
				| "queued"
				| "succeeded"
				| "paused"
				| "stopped"
				| "starting"
				| "working"
				| "checking";
			outcome:
				| "failed"
				| "stopped"
				| "pr_opened"
				| "no_change"
				| "budget_cap"
				| "timed_out"
				| "blocked"
				| "output_limit"
				| null;
			tokensIn: number;
			tokensOut: number;
			usd: number;
			activeMs: number;
			checksPassed: boolean | null;
			ownerInterrupts: number;
			modelMs: number | null;
			toolMs: number | null;
			ownerWaitMs: number | null;
			turns: number | null;
			toolCalls: number | null;
			unansweredQuestions: number | null;
			gateway: { calls: number; fallbacks: number; cacheHits: number } | null;
			prNumber: number | null;
			publish: {
				state: "failed" | "opened" | "updated" | "pushed_to_pr" | "pushed";
				branch: string | null;
				prUrl: string | null;
				reason: string | null;
				nextAction: string | null;
				at: number;
			} | null;
			network: {
				at: number;
				why: string;
				access: "open" | "closed";
				ruleStarted: boolean;
				checkoutCredential: boolean;
			} | null;
		};
		task: {
			trigger: {
				ruleId: string;
				ruleName: string | null;
				trigger:
					| "webhook"
					| "review_blocked"
					| "ci_failed"
					| "pr_ci_failed"
					| "pr_stalled"
					| "dependabot_pr"
					| "issue_labeled"
					| "schedule";
				why: string;
				url: string | null;
				eventKey: string;
				pr: number | null;
				receivedAt: number;
			} | null;
			id: string;
			repo: string | null;
			title: string;
			status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
			agent: { id: string; name: string; provider: string; modelId: string } | null;
			teamId: string | null;
			runCount: number;
			usd: number;
			activeMs: number;
			createdAt: number;
			updatedAt: number;
			startedAt: number | null;
			endedAt: number | null;
			origin: string | null;
			originClient: string | null;
			host: "local" | "cloud";
			machine?: MachineRequest | undefined;
			prNumber: number | null;
			ticket: string | null;
		};
		waiting: {
			interruptId: string;
			kind: string;
			summary: string;
			state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
			deadlineAt: number;
			answeredAt: number | null;
			answeredBy: string | null;
			answeredVia: string | null;
			reply: string | null;
		}[];
		interrupts:
			| {
					interruptId: string;
					kind: string;
					summary: string;
					state: "expired" | "waiting" | "recorded" | "answered" | "denied" | "allowed";
					deadlineAt: number;
					answeredAt: number | null;
					answeredBy: string | null;
					answeredVia: string | null;
					reply: string | null;
			  }[]
			| null;
		diff: {
			branch: string;
			base: string;
			head: string;
			filesChanged: number;
			insertions: number;
			deletions: number;
			truncated: boolean;
		} | null;
		agents: {
			provider: string;
			modelId: string;
			usd: number;
			route: {
				cause?:
					| "failed"
					| "stalled"
					| "spend_limit"
					| "checks_failed"
					| "review_blocked"
					| undefined;
				reason:
					| "record"
					| "pinned"
					| "delegation_rule"
					| "routing_table"
					| "planner_pick"
					| "team_order"
					| "escalated"
					| "spend_fallback";
				note: string;
			} | null;
			budgetUsd: number;
			codingAgentId: string;
			tokensIn: number;
			tokensOut: number;
			modelCalls: number;
			nodeId: string;
			review: {
				findings: number;
				blocking: number;
				note: string;
				verdict: "skipped" | "passed" | "blocked";
				usd: number;
			} | null;
		}[];
		costByModel: {
			provider: string;
			modelId: string;
			calls: number;
			gatewayCalls: number;
			usd: number;
			gatewayUsd: number;
			tokensIn: number;
			tokensOut: number;
		}[];
		runner: {
			state: RunnerState;
			lastSeenAt: number | null;
			name: string | null;
			runnerId: string | null;
		};
		allows: { id: string; pattern: string }[];
	} | null;
};

export type RunnerList = {
	runners: {
		runnerId: string | null;
		name: string | null;
		state: RunnerState;
		lastSeenAt: number | null;
		registeredAt: number;
		heartbeatMs: number | null;
		checkouts: string[] | null;
		hardware: DeviceHardware | null;
	}[];
	online: number;
};

export type RepoAuthorship = {
	limit: number;
	sampledRounds: number;
	unknownAuthorRounds: number;
	stampedRounds: number;
	singleProviderRounds: number;
	sameAuthorFamilyRounds: number;
	authors: { family: string; rounds: number }[];
	latestAuthor: {
		model?: string | undefined;
		agentRunId?: string | undefined;
		tool?: string | undefined;
		evidence: string;
		family: string;
	} | null;
};

export type TrackedPlanList = {
	plans: {
		planId: string;
		title: string;
		status: "completed" | "active" | "abandoned";
		repo: string | null;
		parentPlanId: string | null;
		parentStep: string | null;
		progress: {
			pending: number;
			done: number;
			total: number;
			skipped: number;
			blocked: number;
			inProgress: number;
		};
		updatedAt: number;
	}[];
};

export type TrackedPlan = {
	goal: string | null;
	createdAt: number;
	nextAction: {
		action: "done" | "start" | "add_steps" | "continue" | "unblock";
		planId: string;
		step: string | null;
		steps: string[];
		reason: string;
	};
	steps: {
		ref: string;
		title: string;
		detail: string | null;
		acceptance: string | null;
		status: "pending" | "done" | "skipped" | "blocked" | "in_progress";
		reason: string | null;
		evidence: string | null;
		subplans: {
			planId: string;
			title: string;
			status: "completed" | "active" | "abandoned";
		}[];
		updatedAt: number;
		completedAt: number | null;
	}[];
	history: {
		id: string;
		kind:
			| "created"
			| "steps_added"
			| "step_status"
			| "step_edited"
			| "deviation"
			| "plan_edited"
			| "plan_status"
			| "subplan_added";
		step: string | null;
		from: string | null;
		to: string | null;
		reason: string | null;
		detail: string | null;
		agent: string | null;
		at: number;
	}[];
	planId: string;
	title: string;
	status: "completed" | "active" | "abandoned";
	repo: string | null;
	parentPlanId: string | null;
	parentStep: string | null;
	progress: {
		pending: number;
		done: number;
		total: number;
		skipped: number;
		blocked: number;
		inProgress: number;
	};
	updatedAt: number;
};

export type PresenceView = PresenceState;

export type SetupStatus = {
	summary: string;
	ready: boolean;
	nextAction: {
		fix: string;
		checkId: string;
		fixIn: "api" | "github" | "browser" | "cloudflare" | "openai" | null;
	} | null;
	gateway: { status: "off" | "not_set" | "needs_token" | "on"; storedKeys: boolean };
	providers: {
		name: string;
		mode: "refused" | "none" | "gateway_stored_key" | "gateway_own_key" | "direct_own_key";
		provider: string;
		note: string;
		ownKey: "valid" | "invalid" | "none";
		gatewayKey: {
			status: "skipped" | "manual" | "pass" | "fail" | "warn" | "attested" | "unchecked";
			detail: string;
			checkedAt: number;
		} | null;
	}[];
	checks: {
		id: string;
		name: string;
		status: "skipped" | "manual" | "pass" | "fail" | "warn" | "attested" | "unchecked";
		fix: string | null;
		detail: string;
		checkedAt: number | null;
		fixIn: "api" | "github" | "browser" | "cloudflare" | "openai" | null;
	}[];
	liveCheckedAt: number | null;
};

export type ModelTier = "frontier" | "economy" | "balanced";

export type Effort = "high" | "medium" | "low";

export type DisputeView = {
	status: "pending" | "withdrawn" | "upheld" | "revised" | "closed";
	claim:
		| "false_positive"
		| "wrong_location"
		| "not_worth_fixing"
		| "duplicate"
		| "deferred"
		| "other";
	by: string;
	at: number;
	reason: string | null;
	headSha: string;
	waiting: string | null;
	needs: string[] | null;
	lapsedAt: number | null;
	countsAt: number | null;
	retryAt?: number | null | undefined;
};

export type DisputeStatus = "pending" | "withdrawn" | "upheld" | "revised" | "closed";

export type Severity = "critical" | "warning" | "suggestion";

export type FindingSource = "orchestrator" | "reviewers";

export type KnowledgeRule = {
	name: string;
	rule: string;
	enabled: boolean;
};

export type Verdict = {
	kind: "confirmed" | "rejected";
	by: "agent" | "person";
	prNumber: number;
	ref?: string | undefined;
	file: string;
	line?: number | undefined;
	message: string;
	reason?: string | undefined;
	note?: string | undefined;
	at: number;
};

export type VerdictKind = "confirmed" | "rejected";

export type VerdictBy = "agent" | "person";

export type Counts = { added: number; updated: number; removed: number };

export type BriefSeat = {
	name: string;
	prompt: string | null;
	uiOnly: boolean;
};

export type BriefLearning = {
	ref: string;
	scope: string;
	text: string;
};

export type Reading = {
	audited: number;
	truePositives: number;
	precision: number | null;
	interval: { low: number; high: number } | null;
};

export type DisputeAnswer = {
	status: "pending" | "withdrawn" | "upheld" | "revised" | "closed";
	reason?: string | undefined;
	needs?: string[] | undefined;
	next?: string | undefined;
};

export type RecordOutcome = "updated" | "created";

export type ModelCalls = {
	role: "agent" | "reviewer" | "orchestrator" | "chat";
	provider: string;
	modelId: string;
	usd: number;
	calls: number;
	failedCalls: number;
};

export type CallRole = "agent" | "reviewer" | "orchestrator" | "chat";

export type RunFigures = {
	tasks: number;
	runs: number;
	changes: number;
	merged: number;
	prsOpened: number;
	firstTry: Figure;
	usdPerChange: Figure;
	msPerChange: Figure;
	ownerInterrupts: number;
	interruptsPerRun: Figure;
	usd: number;
};

export type Figure = {
	value: number | null;
	n: number;
	low: boolean;
};

export type RecordFigures = {
	prs: number;
	merged: number;
	findings: number;
	fixed: Figure;
	dismissed: Figure;
	disputed: Figure;
	disputes: DisputeCounts;
	disputesWon: Figure;
	rounds: Figure;
	roundsToGreen: Figure;
	greenAfterRound1: Figure;
	reBlock: Figure;
	spendPerPr: Figure;
	spendPartial: boolean;
	escapes: number;
	escapesPerPr: Figure;
};

export type DisputeCounts = {
	opened: number;
	withdrawn: number;
	upheld: number;
	revised: number;
	lapsed: number;
	pending: number;
};

export type RunnerState = "unknown" | "online" | "offline";

export type InboxKind =
	| "question"
	| "review_blocked"
	| "review_paused"
	| "review_escalated"
	| "decision_escalated"
	| "design_objection"
	| "permission"
	| "budget_stop"
	| "plan_stop"
	| "owner_end"
	| "rule_off"
	| "key_no_credits"
	| "key_failed"
	| "event_endpoint_disabled"
	| "policy_baseline_alert"
	| "main_red_timeout"
	| "approval_dismiss_failed"
	| "ticket";

export type InboxTarget = {
	runId: string;
	taskId: string;
	interruptId: string | null;
	/** The ask that waits on this run, for get_ticket and answer_ticket; null for a blocked subtask. */
	ticketId: string | null;
	title: string;
	repo: string | null;
	modelId: string;
	teamId: string | null;
};

export type PresenceState = {
	repo: string;
	you?:
		| {
				id: string;
				host: PresenceHost;
				sessionKey: string;
				agent: string;
				branch?: string | undefined;
				fileCount: number;
		  }
		| undefined;
	peers: PresencePeer[];
	overlaps: PresenceOverlap[];
	nextAction: "continue" | "coordinate";
	note: string;
	liveWindowSeconds: number;
	/** More live agents than were read: older peers, and overlaps with them, may be missing. */
	peersTruncated?: true | undefined;
};

/** Where a live agent runs: a session reporting itself (report_activity), or a run CodePanel started. */
export type PresenceHost = "session" | "cloud" | "runner";

export type PresencePeer = {
	/** Earliest matching open request on a waiting run in the live overview. */
	request?: {
		interruptId: string;
		kind: "question" | "permission";
		summary: string;
		deadlineAt: number;
	};
	/** A session's presence id, or the run's id. */
	id: string;
	host: PresenceHost;
	agent: string;
	model?: string | undefined;
	branch?: string | undefined;
	headSha?: string | undefined;
	worktree?: string | undefined;
	intent?: string | undefined;
	/** A run's ticket, task and status. */
	ticket?: string | undefined;
	taskId?: string | undefined;
	status?: string | undefined;
	fileCount: number;
	filesTruncated?: true | undefined;
	files?: string[] | undefined;
	startedAt: number;
	lastSeenAt: number;
	secondsSinceSeen: number;
	usd?: number;
};

export type PresenceOverlap = {
	with: string;
	host: PresenceHost;
	agent: string;
	branch?: string | undefined;
	kind: "both_editing";
	fileCount: number;
	files: string[];
};

type PeerRef = { id: string; host: PresenceHost; agent: string; branch?: string | undefined };

/** Live matches by repository (GET /api/v1/fleet/live). Pair details are sampled above 200 overlaps per repository. */
export type ProjectActivity = {
	projects: {
		id: string;
		fullName: string;
		sessions: number;
		cloud: number;
		runner: number;
		openPrs: number;
		blockedPrs: number;
	}[];
};

export type FleetLive = {
	status?: LiveStatus;
	order?: LiveOrder;
	totalAgents?: number;
	agentTotals?: { agent: string; count: number }[];
	agentTotalsLimited?: true;
	sourceTotals?: { cloud: number; runner: number; session: number };
	searchLimited?: true;
	filtered?: true;
	repos: {
		repo: string;
		peers: PresencePeer[];
		agentMix?: ReturnType<typeof import("./liveNames").agentMix>;
		overlapCount?: number;
		overlappingIds?: string[];
		overlaps: {
			a: PeerRef;
			b: PeerRef;
			kind: "both_editing";
			fileCount: number;
			files: string[];
		}[];
	}[];
	agents: number;
	overlapCount: number;
	liveWindowSeconds: number;
	truncated?: true | undefined;
	nextAction: "coordinate" | "continue";
};

/** One session (GET /api/v1/sessions, /sessions/get), its status from sessionStatus.ts. */
export type SessionView = {
	harness?: import("./agentLiterals").Harness;
	id: string;
	title: string;
	repo: string;
	origin: "app" | "api" | "mcp" | "cli" | "automation" | "github";
	place: "this_mac" | "cloud" | null;
	author: string | null;
	status:
		| "working"
		| "needs_you"
		| "in_review"
		| "ready"
		| "merged"
		| "closed"
		| "finished"
		| "failed"
		| "stopped";
	group: "needs_you" | "open_pr" | "no_pr" | "done";
	reason: string;
	nextAction: string;
	taskId: string | null;
	pullRequest: { number: number; url: string } | null;
	createdAt: number;
	activityAt: number;
	run?: { status: string; startedAt: number; usd: number };
};

export type SessionList = { sessions: SessionView[]; nextCursor: string | null };

export type SessionOut = { session: SessionView };

export type SessionMessaged = SessionOut & { delivered: "steered" | "in_prompt" | "requeued" };

export type PolicyValidationErrorView = {
	code: "invalid_policy";
	file: string;
	ruleId?: string;
	message: string;
	fallbackApplied?: string;
};

export type RepoPolicyRuleView = {
	id: string;
	purpose: string;
	paths: string[];
	mode: "observe" | "enforce";
	effectiveMode: "observe" | "enforce";
	observedPrCount: number;
	observedDays: number;
	overridable: boolean;
	sensitive: boolean;
	sourceFile: string;
	verdict: {
		gate?: "critical" | "warning_high" | "warning" | "all" | "off";
		codepanel?: "approves" | "comments";
		humans?: number;
		independent?: boolean;
		allowAuthorInLoop?: boolean;
		owners?: string[];
	};
};

export type RepoPolicy = {
	repo: string;
	defaultBranch: string;
	rootFile: string | null;
	systemProfile: string | null;
	nestedFiles: string[];
	claudeApprovalsPresent: boolean;
	importFindingsFrom: string[];
	rules: RepoPolicyRuleView[];
	errors: PolicyValidationErrorView[];
	syncedAt: number | null;
};

export type PrPolicySummary = {
	prNumber: number;
	headSha: string;
	matchedRuleIds: string[];
	effectiveGate: "critical" | "warning_high" | "warning" | "all" | "off";
	codepanelAction: "approves" | "comments";
	humansRequired: number;
	humansSatisfied: number;
	missingHumans: number;
	missingOwners: string[];
	approvers: string[];
	signals: Array<{
		name: string;
		kind: "check" | "review";
		appId?: number;
		login?: string;
		required: boolean;
		passed: boolean;
		reason: string;
	}>;
	missingSignals: string[];
	classifiers: {
		risk: "low" | "medium" | "high";
		architecture: boolean;
		decision: boolean;
		breakGlass: boolean;
		reasons: string[];
	};
	carryover: { deterministicCarryover: boolean; carryoverRecommended: boolean; reason: string };
	breakGlassActive: boolean;
	invalidPolicyErrors: PolicyValidationErrorView[];
	observedShadow: Array<{
		ruleId: string;
		purpose: string;
		wouldGate: "critical" | "warning_high" | "warning" | "all" | "off";
		wouldHumans: number;
		wouldCodepanel: "approves" | "comments";
		differsFromEnforced: boolean;
	}>;
	passed: boolean;
	summary: string;
	evaluatedAt: number;
};

export type PolicyBacktestSplit = {
	totalPrs: number;
	positiveEvents: number;
	escapeRecall: number;
	escalationRate: number;
	diffVsCurrentGate: number;
};

export type PolicyBacktestReport =
	| {
			status: "insufficient_data";
			reason: string;
			totalPrs: number;
			recordedOutcomes: number;
			minPrsRequired: number;
	  }
	| {
			status: "ready";
			totalPrs: number;
			recordedOutcomes: number;
			overall: PolicyBacktestSplit;
			train: PolicyBacktestSplit;
			heldOut: PolicyBacktestSplit;
			byTier: Record<"0" | "1" | "2", { prs: number; escapes: number }>;
			diffExamples: Array<{
				prNumber: number;
				hadEscapeOrOutcome: boolean;
				candidateGate: string;
				humansRequired: number;
				matchedRuleIds: string[];
			}>;
	  };

export type BreakGlassResult = {
	ok: true;
	eventId: string;
	incidentId: string;
	declaredBy: string;
	declaredSource: "api" | "mcp" | "dashboard" | "comment" | "connector";
	postMergeFollowUpQueued: boolean;
};

export type IncidentTokenItem = {
	id: string;
	name: string;
	serviceName: string | null;
	tokenPrefix: string;
	lastUsedAt: number | null;
	revokedAt: number | null;
	createdAt: number;
};

export type IncidentTokenList = { tokens: IncidentTokenItem[] };
export type IncidentTokenCreated = { token: string; item: IncidentTokenItem };

export type PolicyTighteningProposal = {
	id: string;
	triggerKind: "tier0_escape" | "baseline_regression";
	status: "open" | "accepted" | "dismissed";
	tier: 0 | 1 | 2;
	ruleId: string | null;
	pathPrefix: string;
	proposedRuleId: string;
	proposedYaml: string;
	proposedSystemMdNote: string | null;
	evidence: {
		windowDays: number;
		mergedPrs: number;
		escapedPrs: number;
		escapes: number;
		outcomes: number;
		escapeRatePer100: number | null;
		baselineRatePer100: number | null;
		culpritPrNumbers: number[];
		samplePaths: string[];
	};
	backtest: PolicyBacktestReport;
	resolvedAt: number | null;
	resolvedByAgent: string | null;
	resolutionNote: string | null;
	createdAt: number;
	updatedAt: number;
};

export type PolicyProposalsResponse = { repo: string; proposals: PolicyTighteningProposal[] };
export type CheckPolicyBaselinesResponse = {
	repo: string;
	checkedAt: number;
	truncated: boolean;
	created: number;
	updated: number;
	openProposals: PolicyTighteningProposal[];
};
export type ResolvePolicyProposalResponse = { proposal: PolicyTighteningProposal };

/** GET /workload-identity/issuer: what a service pins to trust CodePanel runs as a WAG issuer. */
export type WorkloadIssuerInfo = {
	issuer: string;
	jwksUri: string;
	metadataUrl: string;
	typ: "oauth-wag+jwt";
	algorithms: string[];
	lifetimeSeconds: number;
	subjectFormat: string;
	tenantClaim: string;
	claims: string[];
};

/** POST /tasks/runs/workload-assertion: one run's signed WAG assertion. */
export type WorkloadAssertionIssued = {
	assertion: string;
	issuer: string;
	subject: string;
	audience: string;
	tenant: string;
	jti: string;
	expiresAt: number;
	grantType: "urn:ietf:params:oauth:grant-type:jwt-bearer";
};

/** One assertion CodePanel signed for a run of the account (times in epoch ms). */
export type OutboundAssertionView = {
	jti: string;
	/** Null for a connection check, which signs in as check/<connectionId>. */
	runId: string | null;
	taskId: string | null;
	audience: string;
	host: "cloud" | "runner" | "check";
	purpose: "agent" | "connector" | "check";
	connectionId: string | null;
	issuedAt: number;
	expiresAt: number;
	revoked: boolean;
};

/** A revocation of one run's identity, or (runId null) of every run started by revokedAt. */
export type WorkloadRevocationView = {
	id: string;
	runId: string | null;
	via: string;
	revokedAt: number;
};

/** GET /workload-identity/outbound. */
export type OutboundIdentityView = {
	/** This account's id: the `tenant` claim a service pins. */
	tenant: string;
	issuer: WorkloadIssuerInfo;
	assertions: OutboundAssertionView[];
	revocations: WorkloadRevocationView[];
};

/** POST /workload-identity/outbound/revoke. */
export type RevokeWorkloadIdentityReply = {
	revocation: WorkloadRevocationView;
	nextAction: string;
};
