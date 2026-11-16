import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import { ssoAuthorizeRefusal } from "@/features/me/sso/sso.labels";

const error = (status: number, code?: string) => new ApiClientError(status, "x", code ? { code } : undefined);

describe("ssoAuthorizeRefusal", () => {
    test.each([
        [error(422, "SSO_INVALID_REQUEST"), "invalid_request"],
        [error(403, "SSO_ACCESS_DENIED"), "access_denied"],
        [error(403, "SSO_CLIENT_INACTIVE"), "client_inactive"],
        [error(503, "SSO_UNAVAILABLE"), "unavailable"],
        [error(429, "TOO_MANY_REQUESTS"), "unavailable"],
        [error(422, "VALIDATION_ERROR"), "invalid_request"],
        [new Error("network"), "unavailable"],
    ] as const)("maps %o to %s", (input, expected) => {
        expect(ssoAuthorizeRefusal(input)).toBe(expected);
    });
});
