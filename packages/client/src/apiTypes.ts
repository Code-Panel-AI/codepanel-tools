/**
 * Response types of CodePanel's /api/v1, written out in full: the source of
 * truth for the CLI, the MCP servers and the runner, with no import from the
 * backend. A route's shape changes here and in the handler behind it; the
 * public codepanel-tools copy takes this file as it is (tools/export).
 */

import type { AskKind } from "./sessionLiterals";

/** A document id. The table name only documents what the id refers to. */
export type Id<_Table extends string> = string;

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
		panelId?: Id<"reviewPanels"> | undefined;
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
	isActive: boolean;
	_id: Id<"repos">;
};

export type ConnectableRepo = {
	fullName: string;
	private: boolean;
	defaultBranch: string;
	canInstallWebhook: boolean;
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
		_id: Id<"agents">;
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
		_id: Id<"agents">;
		providerName: string;
		callable: boolean;
		priced: boolean;
	}[];
	isDefault: boolean;
	_id: Id<"reviewPanels">;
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
		agentId?: Id<"agents"> | undefined;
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
	target: { scope: "default" | "panel" | "repo"; panelId: Id<"reviewPanels"> | null; note: string };
	current: {
		orchestrator: {
			agentId?: Id<"agents"> | undefined;
			reasoningEffort?: string | undefined;
			name: string;
			provider: string;
			modelId: string;
		} | null;
		reviewers: {
			agentId?: Id<"agents"> | undefined;
			reasoningEffort?: string | undefined;
			name: string;
			provider: string;
			modelId: string;
		}[];
	};
	unchanged: boolean;
};

export type PanelApplied = {
	panelId: Id<"reviewPanels">;
	repo: string | null;
	undo: {
		reviewerModels?:
			| {
					name?: string | undefined;
					reasoningEffort?: "high" | "medium" | "low" | "none" | "xhigh" | "max" | undefined;
					followTier?: "frontier" | "economy" | "balanced" | undefined;
					provider: string;
					agentId: Id<"agents">;
					modelId: string;
			  }[]
			| undefined;
		panelId: Id<"reviewPanels">;
		orchestrator: {
			reasoningEffort?: "high" | "medium" | "low" | "none" | "xhigh" | "max" | undefined;
			followTier?: "frontier" | "economy" | "balanced" | undefined;
			provider: string;
			modelId: string;
		} | null;
		budgetUsd: number | "default" | null;
		reviewerIds: Id<"agents">[];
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
			agentId?: Id<"agents"> | undefined;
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
			panelId: Id<"reviewPanels"> | null;
			note: string;
		};
		current: {
			orchestrator: {
				agentId?: Id<"agents"> | undefined;
				reasoningEffort?: string | undefined;
				name: string;
				provider: string;
				modelId: string;
			} | null;
			reviewers: {
				agentId?: Id<"agents"> | undefined;
				reasoningEffort?: string | undefined;
				name: string;
				provider: string;
				modelId: string;
			}[];
		};
		unchanged: boolean;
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
								| "review_locally";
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
					  }
					| null
					| undefined;
				reviewedSha?: string | null | undefined;
				panel?:
					| {
							complete: boolean;
							failed: {
								modelId: string | null;
								slug: string;
								cause: "error" | "timed_out" | "output_limit";
								detail: string;
							}[];
							answered: number;
							asked: number;
					  }
					| null
					| undefined;
				prHeadSha?: string | null | undefined;
				suppressed?:
					| {
							id: Id<"findings">;
							headSha: string;
							round: number;
							severity: "critical" | "warning" | "suggestion";
							file: string;
							line: number | null;
							message: string;
							ref: string | null;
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
							};
					  }[]
					| undefined;
				heldBack?:
					| {
							findings: {
								id: Id<"findings">;
								suggestion: string | null;
								severity: "critical" | "warning" | "suggestion";
								confidence: "high" | "medium" | "low" | null;
								file: string;
								line: number | null;
								message: string;
								lastSeenRound: number;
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
							memberId: Id<"agents">;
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
					id: Id<"findings">;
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
					id: Id<"findings">;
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
		id: Id<"findings">;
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
};

export type ReviewStatus = {
	status:
		| "reviewing"
		| "failed"
		| "ready"
		| "initializing"
		| "synthesizing"
		| "chatting"
		| "archived"
		| null;
	refused: { sha: string; reason: string; nextAction: string } | null;
	headSha: string | null;
	lastReviewedSha: string | null;
	sessionId: Id<"sessions"> | null;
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
};

export type TriggerResult = {
	lastReviewedSha: string | null;
	queued: boolean;
	scheduled: boolean;
	queuedBehind: "dispute" | "review" | null;
	knownHeadSha: string | null;
};

export type SessionSummary = {
	id: Id<"sessions">;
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

export type SessionDetail = {
	agents: {
		name: string;
		status: "pending" | "complete" | "error" | "skipped" | "thinking" | "typing";
		error: string | null;
	}[];
	id: Id<"sessions">;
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

export type FindingList = {
	found: boolean;
	findings: {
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
		id: Id<"findings">;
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
			| { status: "active"; by: "agents" | "evidence" | "person" | "disputes"; activatedAt: number }
			| { status: "candidate"; needs: string }
			| {
					prNumber?: number | undefined;
					reason?: string | undefined;
					status: "off";
					by: "agent" | "person";
			  }
			| { status: "expired"; lastConfirmedAt: number };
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
		| { status: "active"; by: "agents" | "evidence" | "person" | "disputes"; activatedAt: number }
		| { status: "candidate"; needs: string }
		| {
				prNumber?: number | undefined;
				reason?: string | undefined;
				status: "off";
				by: "agent" | "person";
		  }
		| { status: "expired"; lastConfirmedAt: number };
	source: "api" | "drafted" | "dashboard" | "comment";
	text: string;
	ref: string;
};

export type LearningAdded = { ref: string; number: number };

export type LearningRated = { target: string; outcome: "updated" | "created" };

export type ReviewBrief = {
	repo: string;
	gateLevel: "all" | "off" | "critical" | "warning_high" | "warning";
	paths: { used: string[]; dropped: number; refused: number; max: number };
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
		sessionId: Id<"sessions"> | null;
		severity: "critical" | "warning" | "suggestion";
		file: string;
		line: number | null;
		message: string;
		verdict: "false_positive" | "true_positive" | null;
		findingId: Id<"findings">;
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

export type BudgetState = {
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
	before: {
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
	after: {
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
	pendingSince: number | null;
	retryAfter: number | null;
	lastReloadAt: number | null;
	capReachedAt: number | null;
	offReason:
		| "card_declined"
		| "authentication_required"
		| "no_payment_method"
		| "payment_failed"
		| "disputed"
		| "stalled"
		| "billing_error"
		| null;
	offAt: number | null;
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
		pendingSince: number | null;
		retryAfter: number | null;
		lastReloadAt: number | null;
		capReachedAt: number | null;
		offReason:
			| "card_declined"
			| "authentication_required"
			| "no_payment_method"
			| "payment_failed"
			| "disputed"
			| "stalled"
			| "billing_error"
			| null;
		offAt: number | null;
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
		pendingSince: number | null;
		retryAfter: number | null;
		lastReloadAt: number | null;
		capReachedAt: number | null;
		offReason:
			| "card_declined"
			| "authentication_required"
			| "no_payment_method"
			| "payment_failed"
			| "disputed"
			| "stalled"
			| "billing_error"
			| null;
		offAt: number | null;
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

export type CreditsFirst = { creditsFirst: boolean; source: "default" | "set" };

export type CreditsFirstChange = {
	before: { creditsFirst: boolean; source: "default" | "set" };
	after: { creditsFirst: boolean; source: "default" | "set" };
};

export type RatingResult = {
	dispute?: DisputeAnswer | undefined;
	target: string;
	rating: "up" | "down";
	outcome: RecordOutcome;
};

export type DismissDispute = DisputeAnswer;

export type ReopenResult = {
	id: Id<"findings">;
	ref: string | null;
	reopened: boolean;
	status: "new" | "persisting" | "resolved";
};

export type Question = {
	id: Id<"prQuestions">;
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
		id: Id<"codingAgents">;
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
		copiedFromId: Id<"codingAgents"> | null;
		providerName: string;
	}[];
};

export type CodingAgentCreated = {
	agent: {
		id: Id<"codingAgents">;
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
		copiedFromId: Id<"codingAgents"> | null;
		providerName: string;
	};
};

export type CodingAgentUpdated = {
	before: {
		id: Id<"codingAgents">;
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
		copiedFromId: Id<"codingAgents"> | null;
		providerName: string;
	};
	after: {
		id: Id<"codingAgents">;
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
		copiedFromId: Id<"codingAgents"> | null;
		providerName: string;
	};
};

export type CodingAgentRemoved = {
	removed: {
		id: Id<"codingAgents">;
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
		copiedFromId: Id<"codingAgents"> | null;
		providerName: string;
	};
};

export type TeamList = {
	teams: {
		id: Id<"teams">;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: Id<"codingAgents">;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: Id<"codingAgents">; glob: string }
			| {
					match: "work";
					agentId: Id<"codingAgents">;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
			| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: Id<"codingAgents">;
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
				agentId: Id<"codingAgents">;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	}[];
};

export type TeamCreated = {
	team: {
		id: Id<"teams">;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: Id<"codingAgents">;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: Id<"codingAgents">; glob: string }
			| {
					match: "work";
					agentId: Id<"codingAgents">;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
			| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: Id<"codingAgents">;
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
				agentId: Id<"codingAgents">;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamUpdated = {
	before: {
		id: Id<"teams">;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: Id<"codingAgents">;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: Id<"codingAgents">; glob: string }
			| {
					match: "work";
					agentId: Id<"codingAgents">;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
			| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: Id<"codingAgents">;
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
				agentId: Id<"codingAgents">;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
	after: {
		id: Id<"teams">;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: Id<"codingAgents">;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: Id<"codingAgents">; glob: string }
			| {
					match: "work";
					agentId: Id<"codingAgents">;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
			| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: Id<"codingAgents">;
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
				agentId: Id<"codingAgents">;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamRemoved = {
	removed: {
		id: Id<"teams">;
		name: string;
		createdAt: number;
		updatedAt: number;
		orchestrator: {
			id: Id<"codingAgents">;
			name: string;
			provider: string;
			source: "credits" | "own_key" | null;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			modelId: string;
			budgetUsd: number | null;
		};
		isDefault: boolean;
		delegation: (
			| { match: "path"; agentId: Id<"codingAgents">; glob: string }
			| {
					match: "work";
					agentId: Id<"codingAgents">;
					work: "fix" | "code" | "tests" | "docs" | "research";
			  }
			| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
			| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
		)[];
		maxDepth: number;
		maxRunning: number;
		maxSubtasks: number;
		runUsd: number;
		reviewSubtasks: "off" | "blocking";
		problems: string[];
		members: {
			id: Id<"codingAgents">;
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
				agentId: Id<"codingAgents">;
				role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
			}[];
		};
	};
};

export type TeamRoutingSet = {
	teamId: Id<"teams">;
	before: {
		mode: "record" | "configured";
		pins: {
			agentId: Id<"codingAgents">;
			role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
		}[];
	};
	after: {
		mode: "record" | "configured";
		pins: {
			agentId: Id<"codingAgents">;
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

export type ConnectionList = {
	connections: {
		id: Id<"agentConnections">;
		name: string;
		transport: "http" | "stdio";
		url: string | null;
		command: string | null;
		args: string[];
		environment: "dev" | "staging" | "production";
		agentIds: Id<"codingAgents">[] | null;
		tools: { name: string; hash: string; readOnly: boolean }[];
		addedIn: "dashboard" | "token";
		createdAt: number;
		updatedAt: number;
	}[];
};

export type ConnectionAdded = {
	connection: {
		id: Id<"agentConnections">;
		name: string;
		transport: "http" | "stdio";
		url: string | null;
		command: string | null;
		args: string[];
		environment: "dev" | "staging" | "production";
		agentIds: Id<"codingAgents">[] | null;
		tools: { name: string; hash: string; readOnly: boolean }[];
		addedIn: "dashboard" | "token";
		createdAt: number;
		updatedAt: number;
	};
	replaced: {
		id: Id<"agentConnections">;
		name: string;
		transport: "http" | "stdio";
		url: string | null;
		command: string | null;
		args: string[];
		environment: "dev" | "staging" | "production";
		agentIds: Id<"codingAgents">[] | null;
		tools: { name: string; hash: string; readOnly: boolean }[];
		addedIn: "dashboard" | "token";
		createdAt: number;
		updatedAt: number;
	} | null;
};

export type ConnectionRemoved = {
	removed: {
		id: Id<"agentConnections">;
		name: string;
		transport: "http" | "stdio";
		url: string | null;
		command: string | null;
		args: string[];
		environment: "dev" | "staging" | "production";
		agentIds: Id<"codingAgents">[] | null;
		tools: { name: string; hash: string; readOnly: boolean }[];
		addedIn: "dashboard" | "token";
		createdAt: number;
		updatedAt: number;
	};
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
		runs: { title: string; runId: Id<"agentRuns">; taskId: Id<"agentTasks"> }[];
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
};

export type PermissionRules = {
	rules: {
		id: Id<"permissionRules">;
		createdAt: number;
		runId: Id<"agentRuns"> | null;
		interruptId: string | null;
		pattern: string;
		createdVia: string;
		repo: string | null;
	}[];
};

export type PermissionRuleCreated = {
	rule: {
		id: Id<"permissionRules">;
		createdAt: number;
		runId: Id<"agentRuns"> | null;
		interruptId: string | null;
		pattern: string;
		createdVia: string;
		repo: string | null;
	};
	created: boolean;
};

export type PermissionRuleRemoved = {
	before: {
		id: Id<"permissionRules">;
		createdAt: number;
		runId: Id<"agentRuns"> | null;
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
		id: Id<"autopilotRules">;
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
		id: Id<"autopilotRules">;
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
		id: Id<"autopilotRules">;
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
		id: Id<"autopilotRules">;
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
		id: Id<"autopilotRules">;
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
		id: Id<"autopilotRules">;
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
		repo: string;
	};
};

export type SecretList = {
	secrets: {
		scope: "repo" | "account";
		id: Id<"repoSecrets">;
		name: string;
		updatedAt: number;
		repo: string | null;
	}[];
};

export type SecretDeleted = {
	secret: {
		scope: "repo" | "account";
		id: Id<"repoSecrets">;
		name: string;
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
		id: Id<"teams">;
		name: string;
		agents: number;
		orchestratorId: Id<"codingAgents">;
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
					agentId: Id<"codingAgents">;
					note: string;
				} | null;
				kind: "team";
				teamId: Id<"teams">;
				via: "default" | "repo";
				teamName: string;
				next: { agentId: Id<"codingAgents">; note: string } | null;
		  }
		| { kind: "agent"; agentId: Id<"codingAgents"> }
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
	repoId: Id<"repos">;
	agents: {
		id: Id<"codingAgents">;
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
		teamId: Id<"teams">;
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
	tasks: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	}[];
	nextCursor: string | null;
};

export type TaskDetail = {
	task: {
		report?: {
			state: string;
			summary: string | null;
			prNumber: number | null;
			runId: string | null;
			nextAction: string;
			verification?: string;
			landing?: string | null;
		};
		prompt: string;
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	};
	runs: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	};
};

export type TaskCancelled = {
	before: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	};
	after: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	};
};

export type TaskRetried = {
	before: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		prNumber: number | null;
		ticket: string | null;
	};
	after: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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

export type RunDetail = {
	run: {
		pauseRequestedAt: number | null;
		pausedAt: number | null;
		pauseLatencyMs: number | null;
		switchTo: {
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
		codingAgentId: Id<"codingAgents">;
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
	allows: { id: Id<"permissionRules">; pattern: string }[];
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
	taskId: Id<"agentTasks">;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
			codingAgentId: Id<"codingAgents">;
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
			| "runner_lost"
			| "gateway_unreachable"
			| null;
		endNote: string | null;
		startedAt: number;
		endedAt: number | null;
		sandbox?:
			| {
					destroyFailed?: true | undefined;
					at: number;
					usd: number;
					instance: "standard-1" | "standard-2" | "standard-3";
					awakeMs: number;
					busyMs: number;
					wakes: number;
			  }
			| undefined;
		id: Id<"agentRuns">;
		taskId: Id<"agentTasks">;
		attempt: number;
		codingAgentId: Id<"codingAgents"> | null;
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
		outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
		id: Id<"agentRunMessages">;
		runId: Id<"agentRuns">;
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
		id: Id<"agentRunMessages">;
		runId: Id<"agentRuns">;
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

export type RunTokenMinted = { runId: Id<"agentRuns">; expiresAt: number } & { token: string };

export type ChildGrantMinted = {
	runId: Id<"agentRuns">;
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
		codingAgentId: Id<"codingAgents">;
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
	runId: Id<"agentRuns">;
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

export type Inbox = {
	nextCursor?: string | null;
	totals?: {
		nextDeadlineAt?: number;
		waiting: number;
		byProject: { repo: string | null; waiting: number }[];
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
	/** Why an agent passed it to a person; null when it was asked of a person directly. */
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
		runId: Id<"agentRuns">;
		attention:
			| "plan_required"
			| "budget_cap"
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
	};
	after: {
		runId: Id<"agentRuns">;
		attention:
			| "plan_required"
			| "budget_cap"
			| "needs_owner"
			| "stuck"
			| "network_needed"
			| "spend_limit"
			| "runner_lost"
			| "gateway_unreachable"
			| null;
	};
};

export type Swarms = {
	swarms: {
		status: string;
		team: string;
		title: string;
		failed: number;
		merged: number;
		total: number;
		usd: number;
		startedAt: number;
		runId: Id<"agentRuns">;
		running: number;
		taskId: Id<"agentTasks">;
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
				id: Id<"teams">;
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
					configId: Id<"codingAgents">;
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
					configId: Id<"codingAgents">;
				}[];
				delegation: (
					| { match: "path"; agentId: Id<"codingAgents">; glob: string }
					| {
							match: "work";
							agentId: Id<"codingAgents">;
							work: "fix" | "code" | "tests" | "docs" | "research";
					  }
					| { match: "context_over"; agentId: Id<"codingAgents">; tokens: number }
					| { match: "cost_under"; agentId: Id<"codingAgents">; usd: number }
				)[];
				routing: {
					mode: "record" | "configured";
					pins: {
						agentId: Id<"codingAgents">;
						role: "orchestrator" | "worker" | "tester" | "fixer" | "researcher";
					}[];
				};
				reviewSubtasks: "off" | "blocking";
				caps: { maxDepth: number; maxRunning: number; maxSubtasks: number; runUsd: number };
			};
	  };

export type RunnerRegistered = {
	userId: Id<"users">;
	registeredAt: number;
	runnerId: string | null;
};

export type RunnerChecked = {
	lastSeenAt: number | null;
	queued: {
		trigger: {
			ruleId: Id<"autopilotRules">;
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
		id: Id<"agentTasks">;
		repo: string | null;
		title: string;
		status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
		agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
		teamId: Id<"teams"> | null;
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
				codingAgentId: Id<"codingAgents">;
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
				| "runner_lost"
				| "gateway_unreachable"
				| null;
			endNote: string | null;
			startedAt: number;
			endedAt: number | null;
			sandbox?:
				| {
						destroyFailed?: true | undefined;
						at: number;
						usd: number;
						instance: "standard-1" | "standard-2" | "standard-3";
						awakeMs: number;
						busyMs: number;
						wakes: number;
				  }
				| undefined;
			id: Id<"agentRuns">;
			taskId: Id<"agentTasks">;
			attempt: number;
			codingAgentId: Id<"codingAgents"> | null;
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
			outcome: "failed" | "stopped" | "pr_opened" | "no_change" | "budget_cap" | "timed_out" | null;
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
				ruleId: Id<"autopilotRules">;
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
			id: Id<"agentTasks">;
			repo: string | null;
			title: string;
			status: "failed" | "queued" | "running" | "succeeded" | "paused" | "needs_you" | "stopped";
			agent: { id: Id<"codingAgents">; name: string; provider: string; modelId: string } | null;
			teamId: Id<"teams"> | null;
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
			codingAgentId: Id<"codingAgents">;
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
		allows: { id: Id<"permissionRules">; pattern: string }[];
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
		planId: Id<"trackedPlans">;
		title: string;
		status: "completed" | "active" | "abandoned";
		repo: string | null;
		parentPlanId: Id<"trackedPlans"> | null;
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
		planId: Id<"trackedPlans">;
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
			planId: Id<"trackedPlans">;
			title: string;
			status: "completed" | "active" | "abandoned";
		}[];
		updatedAt: number;
		completedAt: number | null;
	}[];
	history: {
		id: Id<"trackedPlanEvents">;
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
	planId: Id<"trackedPlans">;
	title: string;
	status: "completed" | "active" | "abandoned";
	repo: string | null;
	parentPlanId: Id<"trackedPlans"> | null;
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
	ticketId?: string | null;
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
};

export type PresencePeer = {
	id: string;
	agent: string;
	model?: string | undefined;
	branch?: string | undefined;
	headSha?: string | undefined;
	worktree?: string | undefined;
	intent?: string | undefined;
	fileCount: number;
	filesTruncated?: true | undefined;
	files?: string[] | undefined;
	startedAt: number;
	lastSeenAt: number;
	secondsSinceSeen: number;
};

export type PresenceOverlap = {
	with: string;
	agent: string;
	branch?: string | undefined;
	kind: "both_editing";
	fileCount: number;
	files: string[];
};
