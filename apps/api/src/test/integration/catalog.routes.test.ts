import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { integrationCatalogPageOf } from "@erp/shared/integration/catalog/catalog.schema";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const FG_PREFIX = "itfg-";
const OUTLET_PREFIX = "itout-";
const SINCE = "2098-12-31T00:00:00.000Z";
const at = (seconds: number) => new Date(Date.UTC(2099, 0, 1, 0, 0, seconds));
let auth: { Authorization: string } = { Authorization: "" };

const cleanup = async () => {
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await cleanupIntegrationClients();
};

type Page<T> = { items: T[]; next_cursor: string | null; server_time: string };
const get = async <T>(path: string): Promise<{ status: number; body: { data: Page<T> } }> => {
    const res = await app.request(`/api/integration/v1/catalog/${path}`, { headers: auth });
    return { status: res.status, body: (await res.json()) as { data: Page<T> } };
};
// Mengikuti next_cursor sampai null; `query` tanpa cursor.
const walk = async (resource: string, query: string): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
        const res: { status: number; body: { data: Page<{ slug: string }> } } =
            await get<{ slug: string }>(`${resource}?${query}${cursor ? `&cursor=${cursor}` : ""}`);
        expect(res.status).toBe(200);
        seen.push(...res.body.data.items.map((i) => i.slug));
        cursor = res.body.data.next_cursor;
    } while (cursor);
    return seen;
};
const ours = (slugs: string[], prefix: string) => slugs.filter((s) => s.startsWith(prefix));

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "catalog" })).authHeader;
    for (let i = 0; i < 5; i++) {
        await prisma.finishGood.create({ data: { code: `ITFG-${i}`, slug: `${FG_PREFIX}${i}`, name: `IT FG ${i}`, updated_at: at(i) } });
    }
    await prisma.finishGood.create({ data: { code: "ITFG-DEL", slug: `${FG_PREFIX}del`, name: "IT FG deleted", deleted_at: at(10), updated_at: at(10) } });
    await prisma.outlet.create({ data: { code: "ITOUT-1", slug: `${OUTLET_PREFIX}1`, name: "IT Outlet 1", latitude: -6.2, longitude: 106.8, updated_at: at(1) } });
    await prisma.outlet.create({ data: { code: "ITOUT-DEL", slug: `${OUTLET_PREFIX}del`, name: "IT Outlet del", deleted_at: at(2), updated_at: at(2) } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("GET /catalog/finished-goods", () => {
    test("full sync walks by slug, hides soft-deleted rows, and matches the strict contract", async () => {
        const first = await get<{ slug: string }>("finished-goods?take=500");
        expect(first.status).toBe(200);
        expect(integrationCatalogPageOf(ResponseIntegrationFGSchema).safeParse(first.body.data).success).toBe(true);
        expect(ours(await walk("finished-goods", "take=2"), FG_PREFIX)).toEqual([0, 1, 2, 3, 4].map((i) => `${FG_PREFIX}${i}`));
    });

    test("a row deleted between full-sync pages does not hide later rows (R2-F2)", async () => {
        const first = await get<{ slug: string }>("finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3");
        expect(first.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}0`, `${FG_PREFIX}1`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { deleted_at: at(40), updated_at: at(40) } });
        const second = await get<{ slug: string }>(`finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3&cursor=${first.body.data.next_cursor}`);
        expect(second.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { deleted_at: null, updated_at: at(0) } });
    });

    test("incremental sync walks the keyset, includes tombstones, and ends with next_cursor null", async () => {
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=2`))
            .toEqual([0, 1, 2, 3, 4].map((i) => `${FG_PREFIX}${i}`).concat(`${FG_PREFIX}del`));
    });

    test("a row updated between incremental pages is not skipped", async () => {
        const first = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&take=2`);
        expect(first.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}0`, `${FG_PREFIX}1`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { name: "IT FG 0 renamed", updated_at: at(20) } });
        const seen: string[] = [];
        let cursor = first.body.data.next_cursor;
        while (cursor) {
            const next = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&take=2&cursor=${cursor}`);
            seen.push(...next.body.data.items.map((i) => i.slug));
            cursor = next.body.data.next_cursor;
        }
        expect(seen).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`, `${FG_PREFIX}4`, `${FG_PREFIX}del`, `${FG_PREFIX}0`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { name: "IT FG 0", updated_at: at(0) } });
    });

    test("incremental sync is complete and duplicate-free when many rows share one updated_at (review I4)", async () => {
        const tieSlugs = Array.from({ length: 7 }, (_, i) => `${FG_PREFIX}tie-${i}`);
        const tieAt = at(50); // import bulk memberi stempel identik
        await prisma.finishGood.createMany({ data: tieSlugs.map((slug, i) => ({ code: `ITFG-TIE-${i}`, slug, name: `IT FG tie ${i}`, updated_at: tieAt })) });
        const since = new Date(tieAt.getTime() - 1000).toISOString();
        const seen = await walk("finished-goods", `updated_since=${since}&take=2`);
        expect(seen).toEqual(tieSlugs); // urut slug di dalam stempel yang sama, tanpa duplikat/lompatan
        await prisma.finishGood.deleteMany({ where: { slug: { in: tieSlugs } } });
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

    test("codes and search filter both sync modes", async () => {
        const byCodes = await get<{ code: string }>("finished-goods?codes=ITFG-1,ITFG-3");
        expect(byCodes.body.data.items.map((i) => i.code)).toEqual(["ITFG-1", "ITFG-3"]);
        const bySearch = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&search=it fg 2`);
        expect(bySearch.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}2`]);
    });

    test("replay window recovers a row committed late with an earlier updated_at (F3)", async () => {
        // Consumer sudah melihat sampai at(10); transaksi lain commit belakangan dengan stempel at(9).
        await prisma.finishGood.create({ data: { code: "ITFG-LATE", slug: `${FG_PREFIX}late`, name: "IT FG late", updated_at: at(9) } });
        const watermark = at(10);
        const naive = await get<{ slug: string }>(`finished-goods?updated_since=${watermark.toISOString()}&take=500`);
        expect(naive.body.data.items.map((i) => i.slug)).not.toContain(`${FG_PREFIX}late`);
        const replayFrom = new Date(watermark.getTime() - 5 * 60_000).toISOString();
        const replay = await get<{ slug: string }>(`finished-goods?updated_since=${replayFrom}&take=500`);
        expect(replay.body.data.items.map((i) => i.slug)).toContain(`${FG_PREFIX}late`);
        await prisma.finishGood.delete({ where: { slug: `${FG_PREFIX}late` } });
    });

    test("watermark from the first page's server_time catches rows created during a long full sync (R3-F1)", async () => {
        // Run full sync dimulai: W = server_time halaman pertama.
        const first = await get<{ slug: string }>("finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-A");
        const W = new Date(first.body.data.server_time);
        // Selama run (> 5 menit): record "a" dibuat dengan slug sebelum cursor, "z" di halaman akhir di-update W + 9 menit.
        await prisma.finishGood.create({ data: { code: "ITFG-A", slug: `${FG_PREFIX}0a`, name: "IT FG a", updated_at: new Date(W.getTime() + 60_000) } });
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}4` }, data: { updated_at: new Date(W.getTime() + 9 * 60_000) } });
        const rest = await get<{ slug: string; updated_at: string }>(`finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-A&cursor=${first.body.data.next_cursor}`);
        // "a" cocok dengan filter, tetapi slug-nya di belakang cursor → tidak terambil run ini (keyset).
        const fullSeen = [...first.body.data.items, ...rest.body.data.items].map((i) => i.slug);
        expect(fullSeen).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`, `${FG_PREFIX}4`]);
        // Watermark naif (max updated_at − 5 menit) melewatkan "a".
        const naiveSince = new Date(W.getTime() + 9 * 60_000 - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${naiveSince}&take=500`)).not.toContain(`${FG_PREFIX}0a`);
        // Protokol spec §7.6: W − 5 menit menangkap "a".
        const since = new Date(W.getTime() - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${since}&take=500`)).toContain(`${FG_PREFIX}0a`);
        await prisma.finishGood.delete({ where: { slug: `${FG_PREFIX}0a` } });
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}4` }, data: { updated_at: at(4) } });
    });

    test("purged rows vanish from both modes; full sync is the reconciliation source (F4)", async () => {
        const slug = `${FG_PREFIX}purge`;
        await prisma.finishGood.create({ data: { code: "ITFG-PURGE", slug, name: "IT FG purge", deleted_at: at(31), updated_at: at(31) } });
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).toContain(slug);
        await prisma.finishGood.delete({ where: { slug } }); // sama dengan purge trash di fg.service.ts
        expect(await walk("finished-goods", "take=500")).not.toContain(slug);
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).not.toContain(slug);
    });

    test("invalid query combinations are 422", async () => {
        const fullCursor = (await get<{ slug: string }>("finished-goods?take=1")).body.data.next_cursor;
        expect((await get(`finished-goods?updated_since=${SINCE}&cursor=${fullCursor}`)).status).toBe(422);
        expect((await get("finished-goods?cursor=bad!!")).status).toBe(422);
        expect((await get("finished-goods?page=2")).status).toBe(422);
        expect((await get("finished-goods?take=1000")).status).toBe(422);
        expect((await get("finished-goods?unknown=1")).status).toBe(422);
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
});

describe("credential isolation", () => {
    test("API key cannot reach /api/app and missing key cannot reach catalog", async () => {
        expect((await app.request("/api/app/me", { headers: auth })).status).toBe(401);
        expect((await app.request("/api/integration/v1/catalog/outlets")).status).toBe(401);
    });
});
