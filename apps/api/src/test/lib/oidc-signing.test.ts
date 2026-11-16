import { describe, expect, test } from "bun:test";
import { createLocalJWKSet, decodeProtectedHeader, exportJWK, generateKeyPair, jwtVerify } from "jose";
import { loadSigningKeys } from "../../lib/oidc-signing.js";

const makeJwk = async (kid: string, alg: "ES256" | "RS256" = "ES256") => {
    const { privateKey } = await generateKeyPair(alg, { extractable: true });
    return { ...(await exportJWK(privateKey)), kid, alg, use: "sig" };
};

const setOf = (...keys: object[]) => JSON.stringify({ keys });

describe("loadSigningKeys", () => {
    test("signs a token that verifies with the public JWKS and names the kid", async () => {
        const keys = await loadSigningKeys(setOf(await makeJwk("k1")));

        const token = await keys.sign({ sub: "acc-1" }, { issuer: "https://erp.test/api/oidc", audience: "drp", expiresIn: "5m" });

        expect(decodeProtectedHeader(token)).toMatchObject({ alg: "ES256", kid: "k1" });
        const { payload } = await jwtVerify(token, createLocalJWKSet(keys.publicJwks()), {
            issuer: "https://erp.test/api/oidc",
            audience: "drp",
        });
        expect(payload.sub).toBe("acc-1");
        expect(payload.iat).toBeNumber();
        expect(payload.exp).toBeNumber();
    });

    test("reads a numeric expiresIn as seconds from now", async () => {
        const keys = await loadSigningKeys(setOf(await makeJwk("k1")));

        const token = await keys.sign({ sub: "acc-1" }, { issuer: "i", audience: "a", expiresIn: 300 });

        const { payload } = await jwtVerify(token, createLocalJWKSet(keys.publicJwks()), { issuer: "i", audience: "a" });
        expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(300);
    });

    test("signs with the first key and publishes every key during a rotation", async () => {
        const keys = await loadSigningKeys(setOf(await makeJwk("new"), await makeJwk("old")));

        const token = await keys.sign({ sub: "acc-1" }, { issuer: "i", audience: "a", expiresIn: "5m" });

        expect(decodeProtectedHeader(token).kid).toBe("new");
        expect(keys.publicJwks().keys.map((k) => k.kid)).toEqual(["new", "old"]);
    });

    test("never puts a private member in the public set", async () => {
        const keys = await loadSigningKeys(setOf(await makeJwk("k1")));

        const [first] = keys.publicJwks().keys;

        expect(first).toBeDefined();
        for (const privateMember of ["d", "p", "q", "dp", "dq", "qi", "k"]) {
            expect(first).not.toHaveProperty(privateMember);
        }
        expect(first).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig", kid: "k1" });
    });

    test("refuses a public-only key in the signing set", async () => {
        const { d: _d, ...publicOnly } = await makeJwk("k1");

        await expect(loadSigningKeys(setOf(publicOnly))).rejects.toThrow(/private/i);
    });

    test("refuses a non-EC key at start", async () => {
        await expect(loadSigningKeys(setOf(await makeJwk("rsa", "RS256")))).rejects.toThrow(/EC P-256/);
    });

    test("refuses an EC key on another curve", async () => {
        const { privateKey } = await generateKeyPair("ES384", { extractable: true });
        const jwk = { ...(await exportJWK(privateKey)), kid: "p384" };

        await expect(loadSigningKeys(setOf(jwk))).rejects.toThrow(/EC P-256/);
    });

    test("refuses a key without a kid and a duplicate kid", async () => {
        const { kid: _kid, ...noKid } = await makeJwk("x");

        await expect(loadSigningKeys(setOf(noKid))).rejects.toThrow(/kid/);
        await expect(loadSigningKeys(setOf(await makeJwk("same"), await makeJwk("same")))).rejects.toThrow(/duplicate/i);
    });

    test("refuses an empty set and text that is not JSON", async () => {
        await expect(loadSigningKeys(setOf())).rejects.toThrow(/at least one/);
        await expect(loadSigningKeys("not json")).rejects.toThrow(/OIDC_SIGNING_KEYS/);
        await expect(loadSigningKeys("")).rejects.toThrow(/OIDC_SIGNING_KEYS/);
    });
});
