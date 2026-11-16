import { describe, expect, test } from "vitest";
import { isSafeRedirectTarget, parseSsoAuthorizeQuery } from "@/features/me/sso/sso.authorize";

const valid = {
    client_id: "drp", redirect_uri: "https://drp.example/callback", response_type: "code", scope: "openid profile",
    state: "s1", nonce: "n1", code_challenge: "a".repeat(43), code_challenge_method: "S256",
};
const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

describe("parseSsoAuthorizeQuery", () => {
    test("returns the parameters unchanged, with strings that look like numbers kept as text", () => {
        const text = query({ ...valid, state: "1e3", nonce: "007" });
        expect(parseSsoAuthorizeQuery(text)).toEqual({ ...valid, state: "1e3", nonce: "007" });
    });

    test.each([
        ["missing code_challenge", (() => { const { code_challenge: _omit, ...rest } = valid; return query(rest); })()],
        ["plain challenge method", query({ ...valid, code_challenge_method: "plain" })],
        ["token response type", query({ ...valid, response_type: "token" })],
        ["scope without openid", query({ ...valid, scope: "profile" })],
        ["empty query", ""],
    ])("returns null for %s", (_name, text) => {
        expect(parseSsoAuthorizeQuery(text)).toBeNull();
    });

    test("returns null when a parameter repeats", () => {
        expect(parseSsoAuthorizeQuery(`${query(valid)}&state=other`)).toBeNull();
    });
});

describe("isSafeRedirectTarget", () => {
    test.each([
        ["https://drp.example/callback?code=c&state=s", true],
        ["http://localhost:3002/callback?code=c", true],
        ["javascript:alert(1)", false],
        ["data:text/html,x", false],
        ["/relative", false],
        ["", false],
    ])("%s → %s", (url, expected) => {
        expect(isSafeRedirectTarget(url)).toBe(expected);
    });
});
