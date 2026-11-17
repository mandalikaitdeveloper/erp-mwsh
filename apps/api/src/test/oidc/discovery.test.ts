import { describe, expect, test } from "bun:test";
import { createLocalJWKSet, jwtVerify } from "jose";
import app from "../../app.js";
import { env } from "../../config/env.js";
import { oidcSigning } from "../../lib/oidc-signing.js";

const BASE = "/api/oidc";
const issuerBase = env.OIDC_ISSUER.replace(/\/$/, "");

describe("GET /api/oidc/.well-known/openid-configuration", () => {
    test("is public and lists the issuer, the endpoints, and the supported protocol parts", async () => {
        const res = await app.request(`${BASE}/.well-known/openid-configuration`);

        expect(res.status).toBe(200);
        const doc = (await res.json()) as Record<string, unknown>;
        expect(doc).toMatchObject({
            issuer: env.OIDC_ISSUER,
            authorization_endpoint: env.OIDC_AUTHORIZE_URL,
            token_endpoint: `${issuerBase}/token`,
            jwks_uri: `${issuerBase}/jwks`,
            end_session_endpoint: `${issuerBase}/logout`,
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code"],
            subject_types_supported: ["public"],
            id_token_signing_alg_values_supported: ["ES256"],
            token_endpoint_auth_methods_supported: ["client_secret_basic"],
            code_challenge_methods_supported: ["S256"],
            backchannel_logout_supported: true,
            backchannel_logout_session_supported: true,
        });
        expect(doc["scopes_supported"]).toContain("openid");
        expect(doc["claims_supported"]).toEqual(
            ["iss", "sub", "aud", "exp", "iat", "nonce", "sid", "email", "name", "erp_is_system", "erp_division", "erp_position", "app_permissions"],
        );
    });
});

describe("GET /api/oidc/jwks", () => {
    test("is public, holds only public keys, and verifies a token of the signer", async () => {
        const res = await app.request(`${BASE}/jwks`);

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toContain("max-age");
        const jwks = (await res.json()) as { keys: Array<Record<string, unknown>> };
        expect(jwks.keys.length).toBeGreaterThan(0);
        for (const key of jwks.keys) {
            expect(key).not.toHaveProperty("d");
            expect(key).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });
        }
        const token = await oidcSigning.sign({ sub: "x" }, { issuer: env.OIDC_ISSUER, audience: "a", expiresIn: "1m" });
        await expect(jwtVerify(token, createLocalJWKSet(jwks as never), { issuer: env.OIDC_ISSUER, audience: "a" })).resolves.toBeDefined();
    });
});
