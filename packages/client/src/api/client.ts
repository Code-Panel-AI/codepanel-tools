import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./openapi.gen";

/**
 * The typed client for the Postgres API (docs/archive/stack-plan.md, One project):
 * every path, query, body and answer typed from the OpenAPI document the API
 * serves, through openapi-fetch. One client for the web app, desktop, CLI and
 * MCP; each passes its own base URL and, outside a browser, its token.
 */

export type ApiPaths = paths;
export type ApiClient = Client<paths>;

/** What a route answers on success, by path and method. */
export type ApiAnswer<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
	responses: { 200: { content: { "application/json": infer T } } };
}
	? T
	: never;

/** What a route accepts as its JSON body, by path and method. */
export type ApiBody<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
	requestBody?: infer R;
}
	? R extends { content: { "application/json": infer T } }
		? T
		: never
	: never;

export interface ApiClientOptions {
	/** The site or API origin; the paths carry /api/v1. */
	baseUrl: string;
	/** `cpk_…`; a browser leaves it out and sends its session cookie instead. */
	token?: string;
	fetch?: typeof fetch;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
	return createClient<paths>({
		baseUrl: options.baseUrl,
		credentials: options.token ? "omit" : "include",
		...(options.token && { headers: { authorization: `Bearer ${options.token}` } }),
		...(options.fetch && { fetch: options.fetch }),
	});
}

/** A failed call: the API's stable code and the next call it names, for the caller to branch on. */
export class ApiCallError extends Error {
	readonly status: number;
	readonly code: string;
	readonly reason: string | undefined;
	readonly nextAction: string | undefined;

	constructor(status: number, body: unknown) {
		const fields =
			typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
		super(typeof fields.error === "string" ? fields.error : `The API answered ${status}`);
		this.name = "ApiCallError";
		this.status = status;
		this.code = typeof fields.code === "string" ? fields.code : "internal";
		this.reason = typeof fields.reason === "string" ? fields.reason : undefined;
		this.nextAction = typeof fields.nextAction === "string" ? fields.nextAction : undefined;
	}
}

/** The answer of an openapi-fetch call, or its error thrown as an ApiCallError. */
export async function unwrap<T>(
	call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
	const { data, error, response } = await call;
	if (error !== undefined || !response.ok) throw new ApiCallError(response.status, error);
	return data as T;
}
