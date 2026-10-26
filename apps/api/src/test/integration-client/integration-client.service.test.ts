import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { INTEGRATION_AUTH_GEN_KEY } from "../../lib/integration-auth-registry.js";
import { ResponseIntegrationClientDetailSchema, ResponseIntegrationClientSchema } from "@erp/shared/integration/client/client.schema";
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
        const { client: created } = await service.create({ ...base, code: "it_pos", domain: "  " }, ACTOR);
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
        expect(ResponseIntegrationClientDetailSchema.safeParse(detail).success).toBe(true);
        const list = await service.list({ search: "it_stale" });
        expect(list.items.map((c) => c.code)).toEqual(["it_stale"]);
    });
});

describe("integration-client.service — stock outlets (BR5, AC10, AC16, AC17)", () => {
    const PREFIX = "icl-";
    const write = ["integration:stock:write" as const];
    const outletIds = new Map<string, string>();

    const ensureOutlets = async (keys: string[]) => {
        const missing = keys.filter((key) => !outletIds.has(key));
        if (missing.length === 0) return;
        await prisma.outlet.createMany({ data: missing.map((key) => ({ slug: `${PREFIX}${key}`, code: `ICL-${key.toUpperCase()}`, name: `ICL ${key}` })) });
        const rows = await prisma.outlet.findMany({ where: { slug: { in: missing.map((key) => `${PREFIX}${key}`) } }, select: { id: true, slug: true } });
        for (const row of rows) outletIds.set(row.slug.slice(PREFIX.length), row.id);
    };
    const slugs = (...keys: string[]) => keys.map((key) => `${PREFIX}${key}`);
    const activeCodes = async (code: string) => (await prisma.integrationStockLocation.findMany({
        where: { client: { code }, removed_at: null }, select: { outlet: { select: { code: true } } }, orderBy: { outlet: { code: "asc" } },
    })).map((row) => row.outlet.code);

    beforeEach(async () => {
        await ensureOutlets(["mkg", "bsd", "pvj"]);
        await prisma.outlet.updateMany({ where: { slug: { startsWith: PREFIX } }, data: { deleted_at: null } });
    });
    afterAll(async () => {
        await cleanupIntegrationClients();
        await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    });

    test("create with two outlets holds both; the detail parses with the detail schema", async () => {
        const created = await service.create({ name: "POS", code: "it_sl1", scopes: write, stock_outlet_slugs: slugs("mkg", "bsd") }, ACTOR);

        expect(created.client.stock_outlets.map((outlet) => outlet.code)).toEqual(["ICL-BSD", "ICL-MKG"]);
        expect(created.outlets).toEqual({ added: ["ICL-BSD", "ICL-MKG"], removed: [] });
        expect(ResponseIntegrationClientDetailSchema.safeParse(await service.detail("it_sl1")).success).toBe(true);
        const rows = await prisma.integrationStockLocation.findMany({ where: { client: { code: "it_sl1" } } });
        expect(rows.every((row) => row.created_by === ACTOR && row.removed_at === null)).toBe(true);
    });

    test("a save without the field keeps the set; a new set ends the old rows and inserts the new ones", async () => {
        await service.create({ name: "POS", code: "it_sl2", scopes: write, stock_outlet_slugs: slugs("mkg", "bsd") }, ACTOR);

        await service.update("it_sl2", { name: "POS baru" }, ACTOR);
        expect(await activeCodes("it_sl2")).toEqual(["ICL-BSD", "ICL-MKG"]);
        const changed = await service.update("it_sl2", { stock_outlet_slugs: slugs("bsd", "pvj") }, "other@test.local");

        expect(changed.outlets).toEqual({ added: ["ICL-PVJ"], removed: ["ICL-MKG"] });
        expect(await activeCodes("it_sl2")).toEqual(["ICL-BSD", "ICL-PVJ"]);
        const ended = await prisma.integrationStockLocation.findFirstOrThrow({ where: { client: { code: "it_sl2" }, outlet: { slug: `${PREFIX}mkg` } } });
        expect(ended.removed_by).toBe("other@test.local");
        expect(ended.removed_at).toBeInstanceOf(Date);
    });

    test("removing the scope ends every outlet", async () => {
        await service.create({ name: "POS", code: "it_sl3", scopes: [...write, "integration:catalog:read"], stock_outlet_slugs: slugs("mkg") }, ACTOR);

        const changed = await service.update("it_sl3", { scopes: ["integration:catalog:read"] }, ACTOR);

        expect(changed.outlets.removed).toEqual(["ICL-MKG"]);
        expect(changed.client.stock_outlets).toEqual([]);
    });

    test("an outlet held by another client answers 409 with its code and changes nothing (AB10)", async () => {
        await service.create({ name: "A", code: "it_sl4a", scopes: write, stock_outlet_slugs: slugs("mkg") }, ACTOR);
        await service.create({ name: "B", code: "it_sl4b", scopes: write, stock_outlet_slugs: slugs("bsd") }, ACTOR);

        const attempt = service.update("it_sl4b", { stock_outlet_slugs: slugs("bsd", "mkg") }, ACTOR);

        await expect(attempt).rejects.toMatchObject({ statusCode: 409, code: "STOCK_LOCATION_ALREADY_ASSIGNED" });
        await expect(attempt).rejects.toThrow("ICL-MKG");
        expect(await activeCodes("it_sl4b")).toEqual(["ICL-BSD"]);
    });

    test("an unknown or trashed outlet answers 404; outlets without the scope answer 422; nothing changes", async () => {
        await service.create({ name: "POS", code: "it_sl5", scopes: write, stock_outlet_slugs: slugs("mkg") }, ACTOR);
        await prisma.outlet.update({ where: { slug: `${PREFIX}pvj` }, data: { deleted_at: new Date() } });

        await expect(service.update("it_sl5", { stock_outlet_slugs: slugs("mkg", "nope") }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.update("it_sl5", { stock_outlet_slugs: slugs("pvj") }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.update("it_sl5", { scopes: ["integration:catalog:read"], stock_outlet_slugs: slugs("mkg") }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422 });
        await expect(service.create({ name: "X", code: "it_sl5x", scopes: ["integration:catalog:read"], stock_outlet_slugs: slugs("bsd") }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422 });
        expect(await activeCodes("it_sl5")).toEqual(["ICL-MKG"]);
        expect(await prisma.integrationClient.count({ where: { code: "it_sl5x" } })).toBe(0);
    });

    test("a save that replaces 500 outlets ends 500 rows and inserts 500 rows, each with actor and time (AC17)", async () => {
        const first = Array.from({ length: 500 }, (_, i) => `a${i}`);
        const second = Array.from({ length: 500 }, (_, i) => `b${i}`);
        await ensureOutlets([...first, ...second]);
        await service.create({ name: "Big", code: "it_sl6", scopes: write, stock_outlet_slugs: slugs(...first) }, ACTOR);

        const changed = await service.update("it_sl6", { stock_outlet_slugs: slugs(...second) }, "big@test.local");

        expect(changed.outlets.added).toHaveLength(500);
        expect(changed.outlets.removed).toHaveLength(500);
        expect(await prisma.integrationStockLocation.count({ where: { client: { code: "it_sl6" }, removed_at: null, created_by: "big@test.local" } })).toBe(500);
        expect(await prisma.integrationStockLocation.count({ where: { client: { code: "it_sl6" }, removed_by: "big@test.local" } })).toBe(500);
    }, 60_000);

    test("the outlet search lists outlets not in trash with the holding client, paged by code", async () => {
        await service.create({ name: "POS", code: "it_sl7", scopes: write, stock_outlet_slugs: slugs("mkg") }, ACTOR);
        await prisma.outlet.update({ where: { slug: `${PREFIX}pvj` }, data: { deleted_at: new Date() } });

        const held = await service.stockLocationOptions({ search: "ICL-MKG", page: 1, take: 20 });
        const free = await service.stockLocationOptions({ search: "icl-bsd", page: 1, take: 20 });
        const trashed = await service.stockLocationOptions({ search: "ICL-PVJ", page: 1, take: 20 });
        const paged = await service.stockLocationOptions({ search: "ICL-", page: 1, take: 2 });

        expect(held.items).toEqual([{ slug: `${PREFIX}mkg`, code: "ICL-MKG", name: "ICL mkg", assigned_client_code: "it_sl7" }]);
        expect(free.items).toEqual([{ slug: `${PREFIX}bsd`, code: "ICL-BSD", name: "ICL bsd", assigned_client_code: null }]);
        expect(trashed.items).toEqual([]);
        const codes = paged.items.map((item) => item.code);
        expect(codes).toHaveLength(2);
        expect(codes).toEqual([...codes].sort());
        expect(paged.total).toBeGreaterThan(2);
    });

    test("the preflight lists every client with documents per outlet, latest first, ties by header id (AC16)", async () => {
        const a = await service.create({ name: "A", code: "it_sl8a", scopes: write }, ACTOR);
        const b = await service.create({ name: "B", code: "it_sl8b", scopes: write }, ACTOR);
        const clientId = async (code: string) => (await prisma.integrationClient.findUniqueOrThrow({ where: { code } })).id;
        const header = async (code: string, outletKey: string, createdAt: string, id: string) => prisma.integrationStockDocument.create({ data: {
            id, client_id: await clientId(code), document_id: crypto.randomUUID(), kind: "sale", outlet_id: outletIds.get(outletKey)!,
            occurred_at: new Date(createdAt), period_month: new Date("2026-11-01T00:00:00.000Z"), lines: [], request_hash: "c".repeat(64),
            posting_group_id: crypto.randomUUID(), created_at: new Date(createdAt),
        } });
        await header(a.client.code, "mkg", "2026-11-01T01:00:00Z", "a0000000-0000-4000-8000-000000000001");
        await header(a.client.code, "mkg", "2026-11-02T01:00:00Z", "a0000000-0000-4000-8000-000000000002");
        await header(b.client.code, "mkg", "2026-11-02T01:00:00Z", "a0000000-0000-4000-8000-000000000003");

        const rows = (await service.stockLocationPreflight()).filter((row) => row.outlet_code === "ICL-MKG");

        expect(rows.map((row) => [row.client_code, row.last_document_id])).toEqual([
            ["it_sl8b", "a0000000-0000-4000-8000-000000000003"],
            ["it_sl8a", "a0000000-0000-4000-8000-000000000002"],
        ]);
        expect(await prisma.integrationStockLocation.count({ where: { client: { code: { in: ["it_sl8a", "it_sl8b"] } } } })).toBe(0);
    });
});
