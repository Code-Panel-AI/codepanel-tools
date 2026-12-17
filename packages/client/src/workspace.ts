import { z } from "zod";

export const workspaceSchema = z.object({
	baseSha: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/),
	baseBranch: z.string().min(1).max(255),
	patchBytes: z.number().int().nonnegative(),
	expiresAt: z.number().int().positive(),
});
export type SavedWorkspace = z.infer<typeof workspaceSchema>;
