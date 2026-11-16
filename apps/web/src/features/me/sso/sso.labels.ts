import { apiErrorCode } from "@/lib/api";

// The message states of the authorize page (docs/modules/sso/ui.md → Authorize).
export type SsoAuthorizeRefusal = "invalid_request" | "access_denied" | "client_inactive" | "unavailable";

// 422 means the request itself is wrong, 403 names why the account or the app refuses. Anything else
// (503, 429, network) is a retry-later state: the page never redirects on an error.
export function ssoAuthorizeRefusal(error: unknown): SsoAuthorizeRefusal {
    switch (apiErrorCode(error)) {
        case "SSO_INVALID_REQUEST":
        case "VALIDATION_ERROR":
            return "invalid_request";
        case "SSO_ACCESS_DENIED":
            return "access_denied";
        case "SSO_CLIENT_INACTIVE":
            return "client_inactive";
        default:
            return "unavailable";
    }
}
