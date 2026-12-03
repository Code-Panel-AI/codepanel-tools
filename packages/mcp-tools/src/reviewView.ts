/**
 * The compact review get_review and wait_for_review return unless `detail`
 * is set. An agent reads the review every round, and the whole response ran
 * to about 20 KB a round on this repository's pull requests: every finding
 * twice (the deprecated top-level copy and payload.findings), each with its
 * fingerprint, models and reviewers, the held-back suggestions in full, and
 * which key paid for each reviewer. Most of that answers nothing the agent
 * acts on, and it fills the agent's context round after round.
 *
 * The compact view keeps everything nextAction and the gate refer to: the
 * gate, nextAction, every open finding's text, suggestion, options and
 * dispute. It drops the top-level findings copy, the keys unless one was
 * skipped or rejected, the disputes list (each finding carries its own),
 * per-finding bookkeeping (fingerprint, models, reviewers, agentNames,
 * lineSha) and a finding's null and empty fields, the text of findings
 * answered and rated that nextAction and the gate no longer name, and the
 * held-back suggestions' text (their refs and why stay). Payload-level fields
 * keep their nulls and empty arrays. `detail: true` returns the review as the
 * API does.
 */

type Json = Record<string, unknown>;

const FINDING_BOOKKEEPING = ["fingerprint", "models", "reviewers", "agentNames", "lineSha"];
// What a settled finding keeps: enough to name it and see that it is settled.
const SETTLED_FIELDS = [
	"id",
	"ref",
	"severity",
	"file",
	"line",
	"state",
	"answered",
	"rated",
	"dispute",
];

function isRecord(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
	return value === null || (Array.isArray(value) && value.length === 0);
}

function withoutEmpty(record: Json): Json {
	return Object.fromEntries(Object.entries(record).filter(([, value]) => !isEmpty(value)));
}

function pick(record: Json, keys: readonly string[]): Json {
	return Object.fromEntries(keys.filter((key) => key in record).map((key) => [key, record[key]]));
}

/** Refs whose full text the agent still needs: named by nextAction or the gate, or disputed and pending. */
function stillNeeded(review: Json, payload: Json): Set<unknown> {
	const named = new Set<unknown>();
	const nextAction = payload.nextAction;
	if (isRecord(nextAction) && Array.isArray(nextAction.refs))
		for (const ref of nextAction.refs) named.add(ref);
	const gate = review.gate;
	if (isRecord(gate) && Array.isArray(gate.unanswered))
		for (const ref of gate.unanswered) named.add(ref);
	return named;
}

function disputePending(finding: Json): boolean {
	return isRecord(finding.dispute) && finding.dispute.status === "pending";
}

function compactFinding(finding: unknown, needed: Set<unknown>): unknown {
	if (!isRecord(finding)) return finding;
	const settled = finding.answered === true && finding.rated === true;
	if (settled && !needed.has(finding.ref) && !disputePending(finding)) {
		return withoutEmpty(pick(finding, SETTLED_FIELDS));
	}
	const kept = { ...finding };
	for (const key of FINDING_BOOKKEEPING) delete kept[key];
	return withoutEmpty(kept);
}

function compactHeldBack(heldBack: unknown): unknown {
	if (!isRecord(heldBack) || !Array.isArray(heldBack.findings)) return heldBack;
	const refs = heldBack.findings.map((f) => (isRecord(f) ? f.ref : undefined));
	return { count: heldBack.count, reason: heldBack.reason, why: heldBack.why, refs };
}

/** A key that was skipped or rejected is news (get_key_status points here); one that just paid is not. */
function keyTrouble(member: unknown): boolean {
	return isRecord(member) && (member.creditsSkipped != null || member.ownKeyRejected === true);
}

function keysWorthKeeping(keys: unknown): boolean {
	if (!isRecord(keys)) return false;
	const reviewers = Array.isArray(keys.reviewers) ? keys.reviewers : [];
	return keyTrouble(keys.orchestrator) || reviewers.some(keyTrouble);
}

function compactPayload(review: Json, payload: Json): Json {
	const kept = { ...payload };
	delete kept.disputes;
	if (!keysWorthKeeping(kept.keys)) delete kept.keys;
	const needed = stillNeeded(review, payload);
	if (Array.isArray(kept.findings))
		kept.findings = kept.findings.map((f) => compactFinding(f, needed));
	if (kept.heldBack != null) kept.heldBack = compactHeldBack(kept.heldBack);
	return kept;
}

/** One review as get_review returns it, compacted. */
export function compactReview(review: unknown): unknown {
	if (!isRecord(review)) return review;
	const { findings: _deprecatedCopy, ...rest } = review;
	if (!isRecord(review.payload)) return rest;
	return { ...rest, payload: compactPayload(review, review.payload), detail: DETAIL_NOTE };
}

/** A wait result, whose review (when it has one) is compacted. */
export function compactWaitResult(result: unknown): unknown {
	if (!isRecord(result) || !isRecord(result.review)) return result;
	return { ...result, review: compactReview(result.review) };
}

export const DETAIL_NOTE =
	"compact: a finding answered and rated that nextAction and the gate no longer name shows only id, ref, severity, file, line, state, answered, rated and dispute; held-back suggestions show only their refs; payload.keys appears only when a key was skipped or rejected; pass detail: true for the full review";

export const DETAIL_DESCRIPTION =
	"Return the full review: the deprecated top-level findings copy, each finding's fingerprint, models and reviewers, the text of answered findings and held-back suggestions, payload.keys when every key worked, and payload.disputes. Leave it out to act on the review";
