import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encodeIntegrationCatalogCursor, integrationCatalogPageOf } from "@erp/shared/integration/catalog/catalog.schema";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// FG catalog rows come from items of type FG (S11 BR1); the key is the SKU, shown as `code`.
const SKU_PREFIX = "ITFG-";
const CATEGORY_SLUG = "itfg-cat";
const UNIT_SLUG = "itfg-unit";
const SIZE = 7201;
const OUTLET_PREFIX = "itout-";
const SINCE = "2098-12-31T00:00:00.000Z";
const at = (seconds: number) => new Date(Date.UTC(2099, 0, 1, 0, 0, seconds));
let auth: { Authorization: string } = { Authorization: "" };
let categoryId = 0;
let unitId = 0;
let sizeId = 0;

const cleanup = async () => {
    await prisma.item.deleteMany({ where: { sku: { startsWith: SKU_PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: CATEGORY_SLUG } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await cleanupIntegrationClients();
};

const fgItem = (suffix: string, extra: Record<string, unknown> = {}) => ({
    sku: `${SKU_PREFIX}${suffix}`, type: "FG" as const, name: `IT FG ${suffix}`, category_id: categoryId, unit_id: unitId,
    size_id: sizeId, gender: "WOMEN" as const, // items_type_fields_check: an FG item holds a size and a gender
    ...extra,
});

type Page<T> = { items: T[]; next_cursor: string | null; server_time: string };
type Keyed = { code: string };
const get = async <T>(path: string): Promise<{ status: number; body: { data: Page<T> } }> => {
    const res = await app.request(`/api/integration/v1/catalog/${path}`, { headers: auth });
    return { status: res.status, body: (await res.json()) as { data: Page<T> } };
};
// Mengikuti next_cursor sampai null; `query` tanpa cursor. `field` = kunci baris (code untuk FG, slug untuk outlet).
const walk = async (resource: string, query: string, field: "code" | "slug" = "code"): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
        const res: { status: number; body: { data: Page<Record<string, string>> } } =
            await get<Record<string, string>>(`${resource}?${query}${cursor ? `&cursor=${cursor}` : ""}`);
        expect(res.status).toBe(200);
        seen.push(...res.body.data.items.map((i) => i[field]!));
        cursor = res.body.data.next_cursor;
    } while (cursor);
    return seen;
};
const ours = (codes: string[]) => codes.filter((c) => c.startsWith(SKU_PREFIX));
const skus = (...suffixes: string[]) => suffixes.map((s) => `${SKU_PREFIX}${s}`);
const codesOf = (rows: Keyed[]) => rows.map((r) => r.code);

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "catalog" })).authHeader;
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.create({ data: { slug: CATEGORY_SLUG, name: "IT Cat" } }),
        prisma.unit.create({ data: { slug: UNIT_SLUG, name: "IT PCS" } }),
        prisma.finishGoodSize.create({ data: { size: SIZE } }),
    ]);
    categoryId = category.id;
    unitId = unit.id;
    sizeId = size.id;
    for (let i = 0; i < 5; i++) {
        await prisma.item.create({ data: fgItem(String(i), { updated_at: at(i) }) });
    }
    await prisma.item.create({ data: fgItem("DEL", { deleted_at: at(10), updated_at: at(10) }) });
    // An RM item never appears in the FG catalog (BR2).
    await prisma.item.create({ data: { sku: `${SKU_PREFIX}RM`, type: "RM", name: "IT RM", category_id: categoryId, unit_id: unitId, updated_at: at(1) } });
    await prisma.outlet.create({ data: { code: "ITOUT-1", slug: `${OUTLET_PREFIX}1`, name: "IT Outlet 1", latitude: -6.2, longitude: 106.8, updated_at: at(1) } });
    await prisma.outlet.create({ data: { code: "ITOUT-DEL", slug: `${OUTLET_PREFIX}del`, name: "IT Outlet del", deleted_at: at(2), updated_at: at(2) } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("GET /catalog/finished-goods", () => {
    test("AC1: a row shows the SKU as code, the item category, the size, and no slug; an RM item is absent", async () => {
        const res = await get<Record<string, unknown>>("finished-goods?codes=ITFG-0,ITFG-RM");
        expect(res.status).toBe(200);
        expect(res.body.data.items).toHaveLength(1);
        const row = res.body.data.items[0]!;
        expect(row).toMatchObject({ code: "ITFG-0", name: "IT FG 0", category: "IT Cat", size: SIZE, unit: "IT PCS", status: "ACTIVE", is_others: false, deleted_at: null });
        expect(Object.keys(row)).not.toContain("slug");
        const feed = await walk("finished-goods", "take=500");
        expect(feed).not.toContain("ITFG-RM");
    });

    test("full sync walks by SKU, hides items in Trash, and matches the strict contract", async () => {
        const first = await get<Keyed>("finished-goods?take=500");
        expect(first.status).toBe(200);
        expect(integrationCatalogPageOf(ResponseIntegrationFGSchema).safeParse(first.body.data).success).toBe(true);
        expect(ours(await walk("finished-goods", "take=2"))).toEqual(skus("0", "1", "2", "3", "4"));
    });

    test("AC4: with take 2 over three items, the cursor gives the third item once and then null", async () => {
        const query = "codes=ITFG-0,ITFG-1,ITFG-2&take=2";
        const first = await get<Keyed>(`finished-goods?${query}`);
        expect(codesOf(first.body.data.items)).toEqual(skus("0", "1"));
        expect(first.body.data.next_cursor).not.toBeNull();
        const second = await get<Keyed>(`finished-goods?${query}&cursor=${first.body.data.next_cursor}`);
        expect(codesOf(second.body.data.items)).toEqual(skus("2"));
        expect(second.body.data.next_cursor).toBeNull();
    });

    test("an item deleted between full-sync pages does not hide later items (R2-F2)", async () => {
        const first = await get<Keyed>("finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3");
        expect(codesOf(first.body.data.items)).toEqual(skus("0", "1"));
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}0` }, data: { deleted_at: at(40), updated_at: at(40) } });
        const second = await get<Keyed>(`finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3&cursor=${first.body.data.next_cursor}`);
        expect(codesOf(second.body.data.items)).toEqual(skus("2", "3"));
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}0` }, data: { deleted_at: null, updated_at: at(0) } });
    });

    test("incremental sync walks the keyset, includes tombstones, and ends with next_cursor null", async () => {
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=2`)).toEqual(skus("0", "1", "2", "3", "4", "DEL"));
    });

    test("AC2: an item moved to Trash after T has deleted_at set when updated_since is T", async () => {
        const T = new Date(at(10).getTime() - 1000).toISOString();
        const res = await get<Record<string, unknown>>(`finished-goods?updated_since=${T}&codes=ITFG-DEL,ITFG-0`);
        const row = res.body.data.items.find((i) => i.code === "ITFG-DEL");
        expect(row?.deleted_at).not.toBeNull();
        expect(res.body.data.items.map((i) => i.code)).toEqual(["ITFG-DEL"]);
    });

    test("an item updated between incremental pages is not skipped", async () => {
        const first = await get<Keyed>(`finished-goods?updated_since=${SINCE}&take=2`);
        expect(codesOf(first.body.data.items)).toEqual(skus("0", "1"));
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}0` }, data: { name: "IT FG 0 renamed", updated_at: at(20) } });
        const seen: string[] = [];
        let cursor = first.body.data.next_cursor;
        while (cursor) {
            const next = await get<Keyed>(`finished-goods?updated_since=${SINCE}&take=2&cursor=${cursor}`);
            seen.push(...codesOf(next.body.data.items));
            cursor = next.body.data.next_cursor;
        }
        expect(seen).toEqual(skus("2", "3", "4", "DEL", "0"));
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}0` }, data: { name: "IT FG 0", updated_at: at(0) } });
    });

    test("incremental sync is complete and duplicate-free when many items share one updated_at (review I4)", async () => {
        const tieSkus = Array.from({ length: 7 }, (_, i) => `${SKU_PREFIX}TIE-${i}`);
        const tieAt = at(50); // import bulk memberi stempel identik
        await prisma.item.createMany({ data: tieSkus.map((sku, i) => fgItem(`TIE-${i}`, { sku, updated_at: tieAt })) });
        const since = new Date(tieAt.getTime() - 1000).toISOString();
        const seen = await walk("finished-goods", `updated_since=${since}&take=2`);
        expect(seen).toEqual(tieSkus); // urut SKU di dalam stempel yang sama, tanpa duplikat/lompatan
        await prisma.item.deleteMany({ where: { sku: { in: tieSkus } } });
    });

    test("codes length: ≤1900 ok, 1901–2000 is 422 from the schema, >2000 is 400 INVALID_INPUT from the global sanitizer (review F1)", async () => {
        // Daftar valid per item (unik, 99 karakter) supaya yang diuji murni batas panjang total.
        const list = (count: number) => Array.from({ length: count }, (_, i) => String(i).padStart(2, "0").padEnd(99, "X")).join(",");
        const call = (codes: string) => app.request(`/api/integration/v1/catalog/finished-goods?codes=${codes}`, { headers: auth });
        expect(list(19).length).toBe(1899);
        expect((await call(list(19))).status).toBe(200);

        expect(list(20).length).toBe(1999); // 1901–2000: ditolak schema
        const schemaRejected = await call(list(20));
        expect(schemaRejected.status).toBe(422);
        expect(JSON.stringify(await schemaRejected.json())).toContain("1900");

        expect(list(21).length).toBe(2099); // > 2000: sanitizer global menolak lebih dulu
        const sanitizerRejected = await call(list(21));
        expect(sanitizerRejected.status).toBe(400);
        expect(await sanitizerRejected.json()).toMatchObject({ code: "INVALID_INPUT" });
    });

    test("AC3: codes matches the SKU exactly; search matches the SKU or the name, case-insensitive", async () => {
        const byCodes = await get<Keyed>("finished-goods?codes=ITFG-1,ITFG-3");
        expect(codesOf(byCodes.body.data.items)).toEqual(skus("1", "3"));
        expect(codesOf((await get<Keyed>("finished-goods?codes=ITFG")).body.data.items)).toEqual([]);
        const bySku = await get<Keyed>("finished-goods?search=itfg-3");
        expect(codesOf(bySku.body.data.items)).toEqual(skus("3"));
        const byName = await get<Keyed>(`finished-goods?updated_since=${SINCE}&search=it fg 2`);
        expect(codesOf(byName.body.data.items)).toEqual(skus("2"));
        // The RM item matches the text but is not an FG item.
        expect(codesOf((await get<Keyed>("finished-goods?search=itfg-rm")).body.data.items)).toEqual([]);
    });

    test("replay window recovers an item committed late with an earlier updated_at (F3)", async () => {
        // Consumer sudah melihat sampai at(10); transaksi lain commit belakangan dengan stempel at(9).
        await prisma.item.create({ data: fgItem("LATE", { updated_at: at(9) }) });
        const watermark = at(10);
        const naive = await get<Keyed>(`finished-goods?updated_since=${watermark.toISOString()}&take=500`);
        expect(codesOf(naive.body.data.items)).not.toContain(`${SKU_PREFIX}LATE`);
        const replayFrom = new Date(watermark.getTime() - 5 * 60_000).toISOString();
        const replay = await get<Keyed>(`finished-goods?updated_since=${replayFrom}&take=500`);
        expect(codesOf(replay.body.data.items)).toContain(`${SKU_PREFIX}LATE`);
        await prisma.item.delete({ where: { sku: `${SKU_PREFIX}LATE` } });
    });

    test("watermark from the first page's server_time catches items created during a long full sync (R3-F1)", async () => {
        // Run full sync dimulai: W = server_time halaman pertama.
        const first = await get<Keyed>("finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-0A");
        const W = new Date(first.body.data.server_time);
        // Selama run (> 5 menit): item "0A" dibuat dengan SKU sebelum cursor, "4" di halaman akhir di-update W + 9 menit.
        await prisma.item.create({ data: fgItem("0A", { updated_at: new Date(W.getTime() + 60_000) }) });
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}4` }, data: { updated_at: new Date(W.getTime() + 9 * 60_000) } });
        const rest = await get<Keyed>(`finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-0A&cursor=${first.body.data.next_cursor}`);
        // "0A" cocok dengan filter, tetapi SKU-nya di belakang cursor → tidak terambil run ini (keyset).
        const fullSeen = [...first.body.data.items, ...rest.body.data.items].map((i) => i.code);
        expect(fullSeen).toEqual(skus("2", "3", "4"));
        // Watermark naif (max updated_at − 5 menit) melewatkan "0A".
        const naiveSince = new Date(W.getTime() + 9 * 60_000 - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${naiveSince}&take=500`)).not.toContain(`${SKU_PREFIX}0A`);
        // Protokol spec §7.6: W − 5 menit menangkap "0A".
        const since = new Date(W.getTime() - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${since}&take=500`)).toContain(`${SKU_PREFIX}0A`);
        await prisma.item.delete({ where: { sku: `${SKU_PREFIX}0A` } });
        await prisma.item.update({ where: { sku: `${SKU_PREFIX}4` }, data: { updated_at: at(4) } });
    });

    test("purged items vanish from both modes; full sync is the reconciliation source (F4)", async () => {
        const sku = `${SKU_PREFIX}PURGE`;
        await prisma.item.create({ data: fgItem("PURGE", { deleted_at: at(31), updated_at: at(31) }) });
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).toContain(sku);
        await prisma.item.delete({ where: { sku } });
        expect(await walk("finished-goods", "take=500")).not.toContain(sku);
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).not.toContain(sku);
    });

    test("invalid query combinations are 422", async () => {
        const fullCursor = (await get<Keyed>("finished-goods?take=1")).body.data.next_cursor;
        expect((await get(`finished-goods?updated_since=${SINCE}&cursor=${fullCursor}`)).status).toBe(422);
        expect((await get("finished-goods?cursor=bad!!")).status).toBe(422);
        expect((await get("finished-goods?page=2")).status).toBe(422);
        expect((await get("finished-goods?take=1000")).status).toBe(422);
        expect((await get("finished-goods?unknown=1")).status).toBe(422);
    });

    test("AC5: a cursor made before S11, an old incremental cursor, and plain text are 422 Cursor tidak valid", async () => {
        const oldFull = encodeIntegrationCatalogCursor({ mode: "full", slug: "edp-rose-30ml" });
        const oldIncremental = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date("2026-10-15T01:02:03.456Z"), slug: "edp-rose-30ml" });
        const sinceParam = "updated_since=2026-10-15T00:00:00.000Z";
        for (const query of [`cursor=${oldFull}`, `${sinceParam}&cursor=${oldIncremental}`, "cursor=abc"]) {
            const res = await app.request(`/api/integration/v1/catalog/finished-goods?${query}`, { headers: auth });
            expect(res.status).toBe(422);
            expect(JSON.stringify(await res.json())).toContain("Cursor tidak valid");
        }
    });
});

describe("GET /catalog/outlets", () => {
    test("full sync excludes soft-deleted outlets and returns numeric coordinates", async () => {
        const { status, body } = await get<{ slug: string; latitude: number | null }>("outlets?take=500");
        expect(status).toBe(200);
        expect(integrationCatalogPageOf(ResponseIntegrationOutletSchema).safeParse(body.data).success).toBe(true);
        const mine = body.data.items.filter((i) => i.slug.startsWith(OUTLET_PREFIX));
        expect(mine.map((i) => i.slug)).toEqual([`${OUTLET_PREFIX}1`]);
        expect(mine[0]?.latitude).toBe(-6.2);
    });

    test("incremental sync returns the outlet tombstone", async () => {
        const { body } = await get<{ slug: string; deleted_at: string | null }>(`outlets?updated_since=${SINCE}`);
        expect(body.data.items.map((i) => i.slug)).toEqual([`${OUTLET_PREFIX}1`, `${OUTLET_PREFIX}del`]);
        expect(body.data.items[1]?.deleted_at).not.toBeNull();
        expect(body.data.next_cursor).toBeNull();
    });

    test("the outlet cursor keeps its slug key: it walks, and an FG cursor is refused (BR3)", async () => {
        const outletCursor = (await get<{ slug: string }>("outlets?take=1")).body.data.next_cursor;
        if (outletCursor) expect((await get(`outlets?take=1&cursor=${outletCursor}`)).status).toBe(200);
        const fgCursor = (await get<Keyed>("finished-goods?take=1")).body.data.next_cursor;
        expect((await get(`outlets?cursor=${fgCursor}`)).status).toBe(422);
        const oldCursor = encodeIntegrationCatalogCursor({ mode: "full", slug: `${OUTLET_PREFIX}1` });
        expect((await get(`outlets?cursor=${oldCursor}`)).status).toBe(200);
    });
});

describe("credential isolation", () => {
    test("API key cannot reach /api/app and missing key cannot reach catalog", async () => {
        expect((await app.request("/api/app/me", { headers: auth })).status).toBe(401);
        expect((await app.request("/api/integration/v1/catalog/outlets")).status).toBe(401);
    });
});
