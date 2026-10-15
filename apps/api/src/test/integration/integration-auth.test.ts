import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { redisClient } from "../../config/redis.js";
import { errorHandler } from "../../middleware/error.handler.js";
import { authenticateIntegration, isVerifiedIntegrationRequest } from "../../middleware/integration-auth.js";
import { requireScope } from "../../middleware/integration-scope.js";
import { rateLimiter, rateLimitBlockKey } from "../../middleware/rate.limit.js";
import { generateIntegrationKey } from "../../lib/integration-key.js";
import { bumpIntegrationAuthGeneration, integrationRegistryKey, writeIntegrationRegistry } from "../../lib/integration-auth-registry.js";
import { touchIntegrationKeyUsage } from "../../modules/integration/auth/integration-auth.service.js";
import { encryptAccess } from "../../lib/paseto.js";
import type { IntegrationClientContext } from "../../types/index.js";
import { flushRedis, TEST_SUPERADMIN_ID } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

function guardedApp() {
    const app = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();
    app.onError(errorHandler);
    app.use("*", authenticateIntegration);
    app.get("/open", (c) => c.json({ code: c.get("integrationClient").code }));
    app.get("/catalog", requireScope("integration:catalog:read"), (c) => c.json({ ok: true }));
    return app;
}

beforeEach(async () => {
    await cleanupIntegrationClients();
    await flushRedis();
});
afterAll(cleanupIntegrationClients);

describe("authenticateIntegration", () => {
    test("valid key sets the client context and builds the registry for the current generation", async () => {
        const { key, authHeader } = await createIntegrationClientWithKey({ code: "valid" });
        const res = await guardedApp().request("/open", { headers: authHeader });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ code: "it_valid" });
        expect(await redisClient.hexists(integrationRegistryKey(0), key.hash)).toBe(1);
    });

    test("missing, malformed, unknown, revoked and expired keys share one 401 body", async () => {
        const revoked = await createIntegrationClientWithKey({ code: "revoked", revoked: true });
        const expired = await createIntegrationClientWithKey({ code: "expired", expiresAt: new Date(Date.now() - 1000) });
        const user = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "x@test.local" });
        const headers: Array<Record<string, string>> = [
            {}, { Authorization: "Bearer nope" }, { Authorization: `Bearer erp_abcdefgh_${"a".repeat(43)}` },
            revoked.authHeader, expired.authHeader, { Authorization: `Bearer ${user}` },
        ];
        for (const h of headers) {
            const res = await guardedApp().request("/open", { headers: h });
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ code: "INTEGRATION_UNAUTHORIZED", message: "Invalid API key" });
        }
    });

    test("unknown keys are answered from the built registry without a DB lookup", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "warm" });
        await guardedApp().request("/open", { headers: authHeader }); // membangun registry
        await cleanupIntegrationClients(); // DB kosong; registry generasi ini tetap dipakai sampai TTL/INCR
        const fake = { Authorization: `Bearer ${generateIntegrationKey().apiKey}` };
        expect((await guardedApp().request("/open", { headers: fake })).status).toBe(401);
        expect(await redisClient.hlen(integrationRegistryKey(0))).toBe(2); // __built + key lama, tidak dibangun ulang
    });

    test("the Bearer scheme is case-insensitive (RFC 7235) (review M5)", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "scheme" });
        const token = authHeader.Authorization.slice("Bearer ".length);
        for (const scheme of ["bearer", "BEARER", "Bearer"]) {
            expect((await guardedApp().request("/open", { headers: { Authorization: `${scheme} ${token}` } })).status).toBe(200);
        }
    });

    test("a key whose prefix does not match its hash is rejected", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "prefix" });
        const res = await guardedApp().request("/open", { headers: { Authorization: `Bearer erp_zzzzzzzz_${key.secret}` } });
        expect(res.status).toBe(401);
    });

    test("suspended client is 403", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "susp", status: "SUSPENDED" });
        const res = await guardedApp().request("/open", { headers: authHeader });
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ code: "INTEGRATION_CLIENT_SUSPENDED" });
    });

    test("expiry is checked at request time even while the registry is warm", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "soon", expiresAt: new Date(Date.now() + 1500) });
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(200);
        await Bun.sleep(1700);
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(401);
    });

    test("usage is recorded at most once per minute", async () => {
        const { keyId, authHeader } = await createIntegrationClientWithKey({ code: "usage" });
        await guardedApp().request("/open", { headers: authHeader });
        await Bun.sleep(100);
        const first = await prisma.integrationApiKey.findUniqueOrThrow({ where: { id: keyId } });
        expect(first.last_used_at).not.toBeNull();
        await guardedApp().request("/open", { headers: authHeader });
        await Bun.sleep(100);
        const second = await prisma.integrationApiKey.findUniqueOrThrow({ where: { id: keyId } });
        expect(second.last_used_at?.getTime()).toBe(first.last_used_at?.getTime());
    });

    test("usage throttle failing on Redis is swallowed and skips the update (review S2)", async () => {
        const { keyId } = await createIntegrationClientWithKey({ code: "usagedown" });
        const setSpy = spyOn(redisClient, "set").mockRejectedValue(new Error("redis down"));
        try {
            await expect(touchIntegrationKeyUsage(keyId, "10.0.0.1")).resolves.toBeUndefined();
        } finally {
            setSpy.mockRestore();
        }
        const row = await prisma.integrationApiKey.findUniqueOrThrow({ where: { id: keyId } });
        expect(row.last_used_at).toBeNull();
    });
});

describe("generation counter (F2)", () => {
    test("a registry written late under the old generation is ignored after revoke", async () => {
        const { key, keyId, clientId, authHeader } = await createIntegrationClientWithKey({ code: "race" });
        // Request A membaca generasi 0 dan DB (key aktif) ...
        const staleEntry = {
            keyId, prefix: key.prefix, expiresAt: null,
            client: { id: clientId, code: "it_race", status: "ACTIVE" as const, scopes: ["integration:catalog:read"] },
        };
        // ... admin revoke commit lalu INCR ...
        await prisma.integrationApiKey.update({ where: { id: keyId }, data: { revoked_at: new Date() } });
        await bumpIntegrationAuthGeneration();
        // ... lalu A menulis registry lamanya.
        await writeIntegrationRegistry(0, [[key.hash, staleEntry]]);
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(401);
    });

    test("a key created after the registry was built works as soon as the generation is bumped", async () => {
        const first = await createIntegrationClientWithKey({ code: "first" });
        expect((await guardedApp().request("/open", { headers: first.authHeader })).status).toBe(200);
        const second = await createIntegrationClientWithKey({ code: "second" });
        expect((await guardedApp().request("/open", { headers: second.authHeader })).status).toBe(401); // registry lama
        await bumpIntegrationAuthGeneration(); // admin createKey melakukan ini setelah commit (Task 8)
        expect((await guardedApp().request("/open", { headers: second.authHeader })).status).toBe(200);
    });
});

describe("global limiter skip (R2-F1/F3/F4)", () => {
    const namespaces: string[] = [];
    afterEach(async () => {
        for (const ns of namespaces.splice(0)) {
            const keys = await redisClient.keys(`ratelimit:*:${ns}:*`);
            if (keys.length) await redisClient.del(...keys);
        }
    });

    async function asProduction(action: () => Promise<void>): Promise<void> {
        const previous = env.NODE_ENV;
        env.NODE_ENV = "production";
        try { await action(); } finally { env.NODE_ENV = previous; }
    }

    function limitedIntegrationApp() {
        const namespace = `test-int-${crypto.randomUUID()}`;
        namespaces.push(namespace);
        const app = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();
        app.onError(errorHandler);
        app.use("*", rateLimiter({ namespace, maxRequests: 2, interval: 60, temporaryBlockDuration: 60, enableBlocking: true, skip: isVerifiedIntegrationRequest }));
        app.use("/api/integration/*", authenticateIntegration);
        app.get("/api/integration/v1/ping", (c) => c.json({ code: c.get("integrationClient").code }));
        return { app, namespace };
    }

    test("fake keys exhaust the IP bucket, yet a valid key from the same IP is still served", async () => {
        const valid = await createIntegrationClientWithKey({ code: "shared" });
        const suspended = await createIntegrationClientWithKey({ code: "frozen", status: "SUSPENDED" });
        await asProduction(async () => {
            const { app, namespace } = limitedIntegrationApp();
            const fake = { Authorization: `Bearer ${generateIntegrationKey().apiKey}` };
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(401);
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(401);
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(429);
            // IP terblokir; block key memiliki TTL (tidak permanen).
            const blockTtl = await redisClient.ttl(rateLimitBlockKey(namespace, "127.0.0.1"));
            expect(blockTtl).toBeGreaterThan(0);
            for (let i = 0; i < 5; i++) {
                expect((await app.request("/api/integration/v1/ping", { headers: valid.authHeader })).status).toBe(200);
            }
            // Key client suspended tidak dilewati → ikut terblokir di IP yang sama.
            expect((await app.request("/api/integration/v1/ping", { headers: suspended.authHeader })).status).toBe(429);
        });
    });

    test("only verified keys of ACTIVE clients on the integration prefix are skipped", async () => {
        const valid = await createIntegrationClientWithKey({ code: "skip" });
        const suspended = await createIntegrationClientWithKey({ code: "noskip", status: "SUSPENDED" });
        const check = async (path: string, auth?: string): Promise<boolean> => {
            const app = new Hono();
            let result = false;
            app.all("*", async (c) => { result = await isVerifiedIntegrationRequest(c); return c.text("ok"); });
            await app.request(path, { headers: auth ? { Authorization: auth } : {} });
            return result;
        };
        expect(await check("/api/integration/v1/catalog/outlets", valid.authHeader.Authorization)).toBe(true);
        expect(await check("/api/integration/v1/catalog/outlets", suspended.authHeader.Authorization)).toBe(false);
        expect(await check("/api/integration/v1/catalog/outlets", `Bearer ${generateIntegrationKey().apiKey}`)).toBe(false);
        expect(await check("/api/integration/v1/catalog/outlets")).toBe(false);
        expect(await check("/api/app/me", valid.authHeader.Authorization)).toBe(false);
    });
});

describe("requireScope", () => {
    test("missing scope is 403 INTEGRATION_FORBIDDEN_SCOPE", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "noscope", scopes: [] });
        const res = await guardedApp().request("/catalog", { headers: authHeader });
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ code: "INTEGRATION_FORBIDDEN_SCOPE" });
    });
});
