import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { logActivityFor } from "../../../lib/activity-logger.js";
import { NO_STORE_HEADERS, oidcJson } from "../../../lib/oauth.response.js";
import { OAuthError, OAuthRefusalError, exchangeCode } from "./token.service.js";

const clientIp = (c: Context): string => {
    try {
        return getConnInfo(c).remote.address ?? "127.0.0.1";
    } catch {
        return "127.0.0.1";
    }
};

// Form body to a flat record. A repeated parameter is invalid_request (RFC 6749 §3.2).
const readForm = async (c: Context): Promise<Record<string, string>> => {
    if (!(c.req.header("Content-Type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) {
        throw new OAuthError("invalid_request", "Content-Type must be application/x-www-form-urlencoded");
    }
    const form = new URLSearchParams(await c.req.text());
    const params: Record<string, string> = {};
    for (const [key, value] of form) {
        if (key in params) throw new OAuthError("invalid_request", "A parameter appears more than once");
        params[key] = value;
    }
    return params;
};

const oauthResponse = (error: OAuthError): Response =>
    oidcJson({ error: error.error, error_description: error.description }, error.statusCode, {
        ...NO_STORE_HEADERS,
        ...(error.statusCode === 401 ? { "WWW-Authenticate": 'Basic realm="oidc", charset="UTF-8"' } : {}),
        ...(error.retryAfterSeconds !== undefined ? { "Retry-After": String(error.retryAfterSeconds) } : {}),
    });

// Client authentication comes first inside the service. A form error is held until the client is known, so an
// unknown caller learns nothing about the form.
export const tokenHandler = async (c: Context) => {
    try {
        let params: Record<string, string> = {};
        let formError: OAuthError | null = null;
        try {
            params = await readForm(c);
        } catch (error) {
            if (!(error instanceof OAuthError)) throw error;
            formError = error;
        }
        const { response, audit } = await exchangeCode(c.req.header("Authorization"), params, clientIp(c), formError);
        await logActivityFor(audit.email, "LOGIN", audit.description);
        return oidcJson(response, 200, NO_STORE_HEADERS);
    } catch (error) {
        if (error instanceof OAuthRefusalError) await logActivityFor(error.audit.email, "LOGIN", error.audit.description);
        if (error instanceof OAuthError) return oauthResponse(error);
        throw error;
    }
};
