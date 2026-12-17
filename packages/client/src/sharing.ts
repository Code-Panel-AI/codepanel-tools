import { z } from "zod";
import type { paths } from "./api/openapi.gen";
import type { CodePanelClient } from "./client";

const id = z.string().uuid().toLowerCase();
const field = (size: number) =>
	z
		.string()
		.min(1)
		.max(size)
		.refine((v) => !v.includes("\0") && !!v.trim());
export const guest = z.enum(["viewer", "commenter", "contributor"]);
export const format = z.enum([
	"text",
	"html",
	"diff",
	"png",
	"jpeg",
	"webm",
	"mp4",
	"pdf",
	"docx",
	"xlsx",
	"csv",
	"svg",
]);
const existing = { id, revision: z.number().int().positive() };
export const shareAction = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("list"), cursor: id.optional() }),
	z.strictObject({ action: z.literal("open"), id, omitBody: z.boolean().optional() }),
	z.strictObject({
		action: z.literal("create"),
		title: field(140),
		body: field(1400000),
		format,
		sessionId: id.optional(),
		previousId: id.optional(),
	}),
	z.strictObject({ action: z.literal("invite"), ...existing, userId: field(200), role: guest }),
	z.strictObject({ action: z.literal("revoke"), ...existing, userId: field(200) }),
	z.strictObject({
		action: z.literal("post"),
		replyTo: z.number().int().positive().optional(),
		...existing,
		text: field(4000),
		instruction: field(4000).optional(),
	}),
	z.strictObject({ action: z.literal("leave"), ...existing }),
	z.strictObject({ action: z.literal("delete"), ...existing }),
]);
export type ShareInput = z.infer<typeof shareAction>;
type Route = paths["/api/v1/sharing"]["post"];
export type ShareResponse = Route["responses"][200]["content"]["application/json"];
export const share = (client: CodePanelClient, input: ShareInput) =>
	client.request<ShareResponse>("POST", "/sharing", { ...input });
