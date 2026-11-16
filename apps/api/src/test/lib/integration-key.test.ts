import { beforeEach, describe, expect, test } from "bun:test";
import { redisClient } from "../../config/redis.js";
import {
    generateIntegrationKey, generateSsoSecret, hashIntegrationSecret, parseIntegrationKey, parseSsoSecret,
} from "../../lib/integration-key.js";
import {
    INTEGRATION_AUTH_GEN_KEY, INTEGRATION_REGISTRY_TTL_SEC, bumpIntegrationAuthGeneration, integrationRegistryKey,
    lookupIntegrationRegistry, writeIntegrationRegistry, type IntegrationKeyEntry,
} from "../../lib/integration-auth-registry.js";
import { flushRedis } from "../setup.js";

describe("integration key format", () => {
    test("generate → parse → hash round-trips", () => {
        const key = generateIntegrationKey();
        expect(key.apiKey).toMatch(/^erp_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
        expect(parseIntegrationKey(key.apiKey)).toEqual({ prefix: key.prefix, secret: key.secret });
        expect(key.hash).toBe(hashIntegrationSecret(key.secret));
        expect(key.hash).toMatch(/^[0-9a-f]{64}$/);
    });

    test("each generated key is unique", () => {
        const keys = Array.from({ length: 50 }, () => generateIntegrationKey());
        expect(new Set(keys.map((k) => k.prefix)).size).toBe(50);
        expect(new Set(keys.map((k) => k.hash)).size).toBe(50);
    });

    test("malformed keys and PASETO tokens are rejected without throwing", () => {
        for (const raw of ["", "erp_", "erp_ABCDEFGH_" + "a".repeat(43), "erp_abcdefgh_short", "v3.local.abc", `erp_abcdefgh_${"a".repeat(43)}x`]) {
            expect(parseIntegrationKey(raw)).toBeNull();
        }
    });
});

describe("SSO secret format", () => {
    test("generate → parse → hash round-trips with the erpsso_ pattern", () => {
        const secret = generateSsoSecret();
        expect(secret.clientSecret).toMatch(/^erpsso_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
        expect(parseSsoSecret(secret.clientSecret)).toEqual({ prefix: secret.prefix, secret: secret.secret });
        expect(secret.hash).toBe(hashIntegrationSecret(secret.secret));
    });

    test("an API key never parses as an SSO secret and the reverse (BR10)", () => {
        const sso = generateSsoSecret();
        const apiKey = generateIntegrationKey();
        expect(parseIntegrationKey(sso.clientSecret)).toBeNull();
        expect(parseSsoSecret(apiKey.apiKey)).toBeNull();
    });

    test("malformed secrets are rejected without throwing", () => {
        for (const raw of ["", "erpsso_", "erpsso_ABCDEFGH_" + "a".repeat(43), "erpsso_abcdefgh_short", `erpsso_abcdefgh_${"a".repeat(43)}x`]) {
            expect(parseSsoSecret(raw)).toBeNull();
        }
    });
});

describe("integration auth registry", () => {
    beforeEach(flushRedis);
    const entry: IntegrationKeyEntry = {
        keyId: "k1", prefix: "abcdefgh", expiresAt: null,
        client: { id: "c1", code: "pos", status: "ACTIVE", scopes: ["integration:catalog:read"] },
    };

    test("unbuilt → write → hit / absent, with TTL", async () => {
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "unbuilt", gen: 0 });
        await writeIntegrationRegistry(0, [["h1", entry]]);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "hit", entry });
        expect(await lookupIntegrationRegistry("unknown")).toEqual({ status: "absent" });
        const ttl = await redisClient.ttl(integrationRegistryKey(0));
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(INTEGRATION_REGISTRY_TTL_SEC);
    });

    test("an empty registry is still 'built' so unknown keys never trigger a rebuild", async () => {
        await writeIntegrationRegistry(0, []);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "absent" });
    });

    test("bumping the generation makes the previous registry invisible", async () => {
        await writeIntegrationRegistry(0, [["h1", entry]]);
        await bumpIntegrationAuthGeneration();
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "unbuilt", gen: 1 });
        expect(await redisClient.ttl(INTEGRATION_AUTH_GEN_KEY)).toBe(-1);
    });

    test("rewriting a generation replaces old fields atomically", async () => {
        await writeIntegrationRegistry(0, [["h1", entry]]);
        await writeIntegrationRegistry(0, [["h2", entry]]);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "absent" });
        expect((await lookupIntegrationRegistry("h2")).status).toBe("hit");
    });

    test("a corrupt entry reads as absent (deny)", async () => {
        await writeIntegrationRegistry(0, []);
        await redisClient.hset(integrationRegistryKey(0), "h3", "{not json");
        expect(await lookupIntegrationRegistry("h3")).toEqual({ status: "absent" });
    });
});
