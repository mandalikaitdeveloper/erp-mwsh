import { assertAllowedApi } from "./allow-list.js";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export type GateApiClient = {
    get<T>(path: string, query?: Record<string, string | number>): Promise<T>;
    post<T>(path: string, body: unknown): Promise<T>;
};

export class GateApiError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "GateApiError";
    }
}

const API_PREFIX = "/api/app";
/** Limit of one request, response body included (C04). A forecast run answers at once; the tool polls its status. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * HTTP client of one clone build (N5). `fetch` is a parameter, so tests pass a fake. The token goes only into the
 * Authorization header: no message, log line, or result holds it. The base URL must pass the clone allow list.
 */
export function createGateApiClient(
    options: { baseUrl: string; token: string; fetch?: FetchLike; allowedHosts?: readonly string[]; timeoutMs?: number },
): GateApiClient {
    assertAllowedApi(options.baseUrl, options.allowedHosts);
    const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
    const origin = new URL(options.baseUrl).origin;

    async function call<T>(method: "GET" | "POST", path: string, query?: Record<string, string | number>, body?: unknown): Promise<T> {
        const url = new URL(`${origin}${API_PREFIX}${path}`);
        for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));
        let response: Response;
        try {
            // redirect "error": the bearer token never follows a redirect to another host (S21, L169).
            response = await doFetch(url, {
                method,
                redirect: "error",
                signal: AbortSignal.timeout(timeoutMs),
                headers: { Authorization: `Bearer ${options.token}`, "Content-Type": "application/json", Accept: "application/json" },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            });
        } catch (error) {
            if (error instanceof Error && error.name === "TimeoutError") {
                throw new GateApiError(`${method} ${path} gagal: melewati batas waktu ${timeoutMs} ms`);
            }
            throw new GateApiError(`${method} ${path} gagal: API tidak dapat dihubungi, atau API menjawab dengan redirect (redirect ditolak)`);
        }
        if (response.status >= 300 && response.status < 400) throw new GateApiError(`${method} ${path} gagal: API menjawab dengan redirect (redirect ditolak)`);
        if (!response.ok) throw new GateApiError(`${method} ${path} gagal: HTTP ${response.status}`);
        const payload = await response.json() as { data?: T };
        if (payload.data === undefined) throw new GateApiError(`${method} ${path} gagal: respons tanpa data`);
        return payload.data;
    }

    return {
        get: (path, query) => call("GET", path, query),
        post: (path, body) => call("POST", path, undefined, body),
    };
}
