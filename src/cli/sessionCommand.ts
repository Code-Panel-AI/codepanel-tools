/**
 * Sessions (/api/v1/sessions, docs/one-product-plan.md): `codepanel
 * sessions [--repo owner/name] [--group needs_you|open_pr|no_pr|done]
 * [--cursor c]`
 * lists them with their status; `codepanel session <id>` shows one;
 * `codepanel session start <owner/name> [--place this_mac|cloud] [--title t]
 * [--coding-agent id] [--pr n] <prompt...>` hands work to an agent;
 * `codepanel session message <id> <text...>` tells its agent something; and
 * `codepanel session stop <id>` stops it.
 */

import type {
	SessionList,
	SessionMessaged,
	SessionOut,
	SessionView,
} from "@codepanel/client/apiTypes";
import type { CodePanelClient } from "@codepanel/client/client";
import { wakeLocalRunner } from "@codepanel/client/localRunner";
import { REVIEW_VIEWS, type ReviewFeed, reviewList } from "@codepanel/client/reviewList";
import { SESSION_PLACES, type SessionPlace } from "@codepanel/client/sessionLiterals";
import { SESSION_GROUPS, type SessionGroup } from "@codepanel/client/sessionStatus";
import { noExtra, prNumber, repoArg } from "./tokens";
import { UsageError } from "./usageError";

interface FlagReader {
	flag(name: string): string | undefined;
}

export function parseReviews(positionals: string[], r: FlagReader): SessionCommand {
	noExtra(positionals);
	const repo = r.flag("repo");
	const input = r.flag("view") ?? "latest";
	const view = REVIEW_VIEWS.find((v) => v === input);
	if (!view) throw new UsageError("Use --view latest, open or blocked.");
	return {
		kind: "reviews",
		view,
		repo: repo ? repoArg(repo) : undefined,
		search: r.flag("search"),
		cursor: r.flag("cursor"),
	};
}
export type SessionCommand =
	| {
			kind: "reviews";
			view: (typeof REVIEW_VIEWS)[number];
			repo?: string;
			search?: string;
			cursor?: string;
	  }
	| {
			kind: "sessions";
			repo?: string;
			group?: SessionGroup;
			view?: "chats";
			search?: string;
			place?: SessionPlace;
			cursor?: string;
	  }
	| { kind: "session.get"; sessionId: string }
	| {
			kind: "session.start";
			repo: string;
			idempotencyKey?: string;
			prompt: string;
			title?: string;
			place?: SessionPlace;
			codingAgentId?: string;
			prNumber?: number;
	  }
	| { kind: "session.message"; sessionId: string; text: string }
	| { kind: "session.stop"; sessionId: string };

function oneOf<T extends string>(r: FlagReader, name: string, values: readonly T[]): T | undefined {
	const raw = r.flag(name)?.trim();
	if (raw === undefined) return undefined;
	if (!(values as readonly string[]).includes(raw))
		throw new UsageError(`--${name} must be one of: ${values.join(", ")}`);
	return raw as T;
}

function required(value: string | undefined, what: string): string {
	if (!value?.trim()) throw new UsageError(`expected ${what}`);
	return value;
}

/** `positionals` are what follows `sessions`. */
export function parseSessions(positionals: string[], r: FlagReader): SessionCommand {
	noExtra(positionals);
	const repo = r.flag("repo");
	return {
		kind: "sessions",
		...(repo ? { repo: repoArg(repo) } : {}),
		...defined({
			search: r.flag("search"),
			place: oneOf(r, "place", SESSION_PLACES),
			view: oneOf(r, "view", ["chats"] as const),
			group: oneOf(r, "group", SESSION_GROUPS),
			cursor: r.flag("cursor"),
		}),
	};
}

/** `positionals` are what follows `session`. */
export function parseSession(positionals: string[], r: FlagReader): SessionCommand {
	const [verb, first, ...rest] = positionals;
	if (verb === "stop") {
		noExtra(rest);
		return { kind: "session.stop", sessionId: required(first, "a session id") };
	}
	if (verb === "message") {
		return {
			kind: "session.message",
			sessionId: required(first, "a session id"),
			text: required(rest.join(" "), "a message"),
		};
	}
	if (verb === "start") {
		const pr = r.flag("pr");
		return {
			kind: "session.start",
			repo: repoArg(first),
			idempotencyKey: r.flag("idempotency-key"),
			prompt: required(rest.join(" "), "a prompt saying what to do"),
			...defined({
				title: r.flag("title"),
				place: oneOf(r, "place", SESSION_PLACES),
				codingAgentId: r.flag("coding-agent"),
				prNumber: pr === undefined ? undefined : prNumber(pr),
			}),
		};
	}
	noExtra(first === undefined ? [] : [first, ...rest]);
	return {
		kind: "session.get",
		sessionId: required(verb, "a session id, or start, message or stop"),
	};
}

function defined<T extends Record<string, unknown>>(value: T): Partial<T> {
	return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export async function executeSession(
	command: SessionCommand,
	client: CodePanelClient,
	wake: () => Promise<boolean> = () => wakeLocalRunner(),
): Promise<unknown> {
	switch (command.kind) {
		case "reviews": {
			const { kind: _, ...filters } = command;
			return reviewList(await client.request<ReviewFeed>("GET", "/reviews/feed", filters));
		}
		case "sessions":
			return client.request<SessionList>("GET", "/sessions", {
				repo: command.repo,
				view: command.view,
				group: command.group,
				search: command.search,
				place: command.place,
				cursor: command.cursor,
			});
		case "session.get":
			return client.request<SessionOut>("GET", "/sessions/get", { sessionId: command.sessionId });
		case "session.start": {
			const { kind: _, ...input } = command;
			const started = await client.request<SessionOut>("POST", "/sessions", input);
			// The session is queued; a wake that fails only leaves the runner to its next check.
			if (started.session.place === "this_mac") await wake().catch(() => false);
			return started;
		}
		case "session.message": {
			const { kind: _, ...input } = command;
			const sent = await client.request<SessionMessaged>("POST", "/sessions/message", input);
			if (sent.delivered === "requeued" && sent.session.place === "this_mac")
				await wake().catch(() => false);
			return sent;
		}
		case "session.stop":
			return client.request<SessionOut>("POST", "/sessions/stop", { sessionId: command.sessionId });
	}
}

function line(s: SessionView): string {
	const pr = s.pullRequest ? ` PR #${s.pullRequest.number}` : "";
	return `${s.id} ${s.status} ${s.repo}${pr}: ${s.title} (${s.reason})`;
}

const DELIVERED = {
	steered: "Its live run reads it at its next step.",
	in_prompt: "It was added to the prompt of the run not yet started.",
	requeued: "The session was started again with it.",
} as const;

export function formatSession(command: SessionCommand, result: unknown): string {
	switch (command.kind) {
		case "reviews": {
			const { reviews, nextCursor } = result as ReturnType<typeof reviewList>;
			if (!reviews.length) return "No matching reviews.";
			const lines = reviews.map((r) =>
				[
					r.repo ?? "Manual",
					r.prNumber !== null ? `#${r.prNumber}` : "",
					r.pr?.state,
					r.status,
					r.pr?.gate && `gate=${r.pr.gate}`,
					r.title,
				]
					.filter(Boolean)
					.join(" "),
			);
			if (nextCursor) lines.push(`More with the same filters and --cursor ${nextCursor}`);
			return lines.join("\n");
		}
		case "sessions": {
			const { sessions, nextCursor } = result as SessionList;
			if (sessions.length === 0 && !nextCursor) return "No sessions.";
			const filters = [
				command.repo && `--repo ${command.repo}`,
				command.search && `--search '${command.search.replaceAll("'", "'\\''")}'`,
				command.place && `--place ${command.place}`,
				command.view && "--view chats",
				command.group && `--group ${command.group}`,
			]
				.filter(Boolean)
				.join(" ");
			const more = nextCursor
				? [`More: codepanel sessions ${filters ? `${filters} ` : ""}--cursor ${nextCursor}`]
				: [];
			return [...sessions.map(line), ...more].join("\n");
		}
		case "session.message": {
			const { session, delivered } = result as SessionMessaged;
			return `${DELIVERED[delivered]}\n${line(session)}\nNext: ${session.nextAction}`;
		}
		default: {
			const { session } = result as SessionOut;
			return `${line(session)}\nNext: ${session.nextAction}\nFollow: codepanel session ${session.id}`;
		}
	}
}
