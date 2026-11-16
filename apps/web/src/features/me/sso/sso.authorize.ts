import { RequestSsoAuthorizeSchema, type RequestSsoAuthorizeDTO } from "@erp/shared/me/sso/sso.schema";

// The router's search parser turns "1e3" into a number. The authorize request must reach the API as the
// satellite app sent it (api.md → Authorize request parameters), so this reads the raw query string.
// A repeated parameter is refused: RFC 6749 §3.1 allows each request parameter once.
export function parseSsoAuthorizeQuery(searchStr: string): RequestSsoAuthorizeDTO | null {
    const params = new URLSearchParams(searchStr);
    const keys = [...params.keys()];
    if (new Set(keys).size !== keys.length) return null;
    const parsed = RequestSsoAuthorizeSchema.safeParse(Object.fromEntries(params));
    return parsed.success ? parsed.data : null;
}

// redirect_to comes from the API (BR2: a registered URI). This is a second check before the browser leaves ERP:
// only http and https targets (FS03).
export function isSafeRedirectTarget(url: string): boolean {
    try {
        const { protocol } = new URL(url);
        return protocol === "https:" || protocol === "http:";
    } catch {
        return false;
    }
}
