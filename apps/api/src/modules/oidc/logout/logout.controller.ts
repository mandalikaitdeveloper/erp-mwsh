import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { logActivityFor } from "../../../lib/activity-logger.js";
import { NO_STORE_HEADERS, oidcJson } from "../../../lib/oauth.response.js";
import { LogoutQuerySchema, type LogoutQueryDTO } from "./logout.schema.js";
import { LogoutRateLimitedError, endSessionByHint } from "./logout.service.js";

const clientIp = (c: Context): string => {
    try {
        return getConnInfo(c).remote.address ?? "127.0.0.1";
    } catch {
        return "127.0.0.1";
    }
};

// Never an error page: a malformed query is an invalid hint, and the service answers it with the /login redirect.
// A repeated parameter is ambiguous, so it counts as malformed.
const readQuery = (c: Context): LogoutQueryDTO | null => {
    const raw = c.req.queries();
    const names = ["id_token_hint", "post_logout_redirect_uri", "state"] as const;
    if (names.some((name) => (raw[name]?.length ?? 0) > 1)) return null;
    const parsed = LogoutQuerySchema.safeParse({
        id_token_hint: raw["id_token_hint"]?.[0],
        post_logout_redirect_uri: raw["post_logout_redirect_uri"]?.[0],
        state: raw["state"]?.[0],
    });
    return parsed.success ? parsed.data : null;
};

// The Location value is built by the service from a parsed URL or from the fixed login URL, never from raw text (S26).
const redirect = (location: string): Response =>
    new Response(null, { status: 302, headers: { Location: location, ...NO_STORE_HEADERS } });

export const logoutHandler = async (c: Context) => {
    try {
        const result = await endSessionByHint(readQuery(c), clientIp(c));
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
