import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { logActivityFor } from "../../../lib/activity-logger.js";
import { NO_STORE_HEADERS, oidcJson } from "../../../lib/oauth.response.js";
import { LogoutQuerySchema, type LogoutQueryDTO } from "./logout.schema.js";
import { LogoutRateLimitedError, endSessionByHint, loginUrl } from "./logout.service.js";

const clientIp = (c: Context): string => {
    try {
        return getConnInfo(c).remote.address ?? "127.0.0.1";
    } catch {
        return "127.0.0.1";
    }
};

const NAMES = ["id_token_hint", "post_logout_redirect_uri", "state"] as const;

// Never an error page: a malformed input is an invalid hint, and the service answers it with the /login redirect.
// A repeated parameter is ambiguous, so it counts as malformed.
const parseParams = (raw: Record<string, string[] | undefined>): LogoutQueryDTO | null => {
    if (NAMES.some((name) => (raw[name]?.length ?? 0) > 1)) return null;
    const parsed = LogoutQuerySchema.safeParse({
        id_token_hint: raw["id_token_hint"]?.[0],
        post_logout_redirect_uri: raw["post_logout_redirect_uri"]?.[0],
        state: raw["state"]?.[0],
    });
    return parsed.success ? parsed.data : null;
};

const FORM_MEDIA_TYPE = "application/x-www-form-urlencoded";
// URLSearchParams keeps a bad escape as literal text. A well-formed body has two hex digits after every %.
const MALFORMED_PERCENT = /%(?![0-9a-f]{2})/i;

// GET reads the query. POST reads an application/x-www-form-urlencoded body and ignores the query (RP-Initiated
// Logout 1.0 §2). Any other media type, or a body with a malformed escape, is malformed: nothing is read or parsed.
const readInput = async (c: Context): Promise<LogoutQueryDTO | null> => {
    if (c.req.method !== "POST") return parseParams(c.req.queries());
    const mediaType = (c.req.header("Content-Type") ?? "").split(";")[0]?.trim().toLowerCase();
    if (mediaType !== FORM_MEDIA_TYPE) return null;
    const body = await c.req.text();
    if (MALFORMED_PERCENT.test(body)) return null;
    const raw: Record<string, string[]> = {};
    for (const [key, value] of new URLSearchParams(body)) (raw[key] ??= []).push(value);
    return parseParams(raw);
};

// The Location value is built by the service from a parsed URL or from the fixed login URL, never from raw text (S26).
const redirect = (location: string): Response =>
    new Response(null, { status: 302, headers: { Location: location, ...NO_STORE_HEADERS } });

export const logoutHandler = async (c: Context) => {
    try {
        const result = await endSessionByHint(await readInput(c), clientIp(c));
        if (result.audit) await logActivityFor(result.audit.email, "LOGOUT", result.audit.description);
        return redirect(result.location);
    } catch (error) {
        if (error instanceof LogoutRateLimitedError) {
            return oidcJson({ error: "temporarily_unavailable", error_description: "Too many logout requests" }, 429, {
                ...NO_STORE_HEADERS,
                "Retry-After": String(error.retryAfterSeconds),
            });
        }
        throw error;
    }
};

// The body limit answers like any other invalid input: the /login redirect, never a JSON error page.
export const oversizedBodyHandler = (): Response => redirect(loginUrl());
