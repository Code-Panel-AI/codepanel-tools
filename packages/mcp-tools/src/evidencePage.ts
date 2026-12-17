import { EVIDENCE_FRAGMENT_CHARS } from "../../client/src/agentLimits";
import type { RunEvidence } from "../../client/src/apiTypes";

// Older servers may ignore fragment. Never forward unbounded or incomplete media.
export function evidencePage(read: RunEvidence, requested: boolean) {
	if (!read.evidence) return read;
	const { screenshot, video, ...metadata } = read.evidence;
	if (!requested) return { evidence: metadata, nextAction: "Request detail for media fragments." };
	if (
		read.nextCursor !== undefined &&
		typeof screenshot === "string" &&
		screenshot.length <= EVIDENCE_FRAGMENT_CHARS &&
		typeof video === "string" &&
		video.length <= EVIDENCE_FRAGMENT_CHARS
	)
		return read;
	return {
		evidence: metadata,
		nextAction:
			"Discard fragments and use codepanel run evidence <runId> --detail --json for full files.",
	};
}
