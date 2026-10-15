import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { INTEGRATION_AUTH_GEN_KEY } from "../../lib/integration-auth-registry.js";
import { ResponseIntegrationClientSchema } from "@erp/shared/integration/client/client.schema";
import * as service from "../../modules/application/integration-client/integration-client.service.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "../integration/integration.fixture.js";

const ACTOR = "admin@test.local";
const authGen = async (): Promise<number> => Number((await redisClient.get(INTEGRATION_AUTH_GEN_KEY)) ?? 0);
const base = { name: "POS", scopes: ["integration:catalog:read" as const] };

beforeEach(async () => { await cleanupIntegrationClients(); await flushRedis(); });
afterAll(cleanupIntegrationClients);

describe("integration-client.service", () => {
    test("create trims blank domain to null and duplicate code is 400", async () => {
        const created = await service.create({ ...base, code: "it_pos", domain: "  " }, ACTOR);
        expect(created).toMatchObject({ code: "it_pos", domain: null, status: "ACTIVE", active_key_count: 0, api_keys: [] });
        await expect(service.create({ ...base, code: "it_pos" }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("createKey returns plaintext once, stores only the hash, and caps active keys at 2", async () => {
        await service.create({ ...base, code: "it_cap" }, ACTOR);
        const first = await service.createKey("it_cap", { label: "a" }, ACTOR);
        expect(first.api_key).toMatch(/^erp_[a-z0-9]{8}_/);
        const row = await prisma.integrationApiKey.findUniqueOrThrow({ where: { key_prefix: first.key_prefix } });
        expect(row.key_hash).not.toContain(first.api_key);
        const genAfterFirst = await authGen();
        await service.createKey("it_cap", { label: "b" }, ACTOR);
        expect(await authGen()).toBe(genAfterFirst + 1);
        await expect(service.createKey("it_cap", { label: "c" }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "INTEGRATION_KEY_LIMIT" });
        expect(await authGen()).toBe(genAfterFirst + 1);
        const detail = await service.detail("it_cap");
        expect(detail.active_key_count).toBe(2);
        expect(JSON.stringify(detail)).not.toContain(row.key_hash);
    });

    test("concurrent key creation cannot exceed the cap", async () => {
        await service.create({ ...base, code: "it_race" }, ACTOR);
        await service.createKey("it_race", { label: "a" }, ACTOR);
        const results = await Promise.allSettled([
            service.createKey("it_race", { label: "b" }, ACTOR),
            service.createKey("it_race", { label: "c" }, ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(await prisma.integrationApiKey.count({ where: { client: { code: "it_race" }, revoked_at: null } })).toBe(2);
    });

    test("expired keys do not count toward the cap", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "exp", expiresAt: new Date(Date.now() - 1000) });
        await service.createKey("it_exp", { label: "a" }, ACTOR);
        await service.createKey("it_exp", { label: "b" }, ACTOR);
        const detail = await service.detail("it_exp");
        expect(detail.api_keys.find((k) => k.key_prefix === key.prefix)?.status).toBe("EXPIRED");
        expect(detail.active_key_count).toBe(2);
    });

    test("revoke marks the key, bumps the auth generation, and a second revoke is 409", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "rev" });
        const before = await authGen();
        const result = await service.revokeKey("it_rev", key.prefix, ACTOR);
        expect(result.api_keys[0]).toMatchObject({ status: "REVOKED", revoked_by: ACTOR });
        expect(await authGen()).toBe(before + 1);
        await expect(service.revokeKey("it_rev", key.prefix, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "INTEGRATION_KEY_REVOKED" });
        await expect(service.revokeKey("it_other", key.prefix, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("update and status changes bump the auth generation; failures do not", async () => {
        await createIntegrationClientWithKey({ code: "upd" });
        const start = await authGen();
        await service.update("it_upd", { scopes: ["integration:catalog:read"] }, ACTOR);
        expect(await authGen()).toBe(start + 1);
        expect((await service.setStatus("it_upd", "SUSPENDED", ACTOR)).status).toBe("SUSPENDED");
        expect(await authGen()).toBe(start + 2);
        await expect(service.update("it_missing", { name: "X1" }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await authGen()).toBe(start + 2);
    });

    test("stale scopes stored in the DB are filtered from responses instead of failing", async () => {
        await createIntegrationClientWithKey({ code: "stale", scopes: ["integration:catalog:read", "integration:legacy:write"] });
        const detail = await service.detail("it_stale");
        expect(detail.scopes).toEqual(["integration:catalog:read"]);
        expect(ResponseIntegrationClientSchema.safeParse(detail).success).toBe(true);
        const list = await service.list({ search: "it_stale" });
        expect(list.items.map((c) => c.code)).toEqual(["it_stale"]);
    });
});
