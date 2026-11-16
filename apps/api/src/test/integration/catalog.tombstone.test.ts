import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { integrationCatalogPageOf } from "@erp/shared/integration/catalog/catalog.schema";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { flushRedis } from "../setup.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../inventory/fg/fg-item.fixture.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// T19, IM22, AC11, AC21: live FG rows, role-removed and trashed FG rows, and stored tombstones come
// out of one keyset in (updated_at, slug) order; the filters apply before the page limit.
const P = "ittb-";
const SINCE = "2098-12-31T00:00:00.000Z";
const at = (seconds: number) => new Date(Date.UTC(2099, 0, 1, 0, 0, seconds));
let auth: { Authorization: string } = { Authorization: "" };

type Row = { slug: string; code: string; name: string; status: string; size: number | null; category: string | null; unit: string | null;
    gender: string; description: string | null; is_others: boolean; created_at: string; updated_at: string; deleted_at: string | null };
type Page = { items: Row[]; next_cursor: string | null; server_time: string };
const get = async (query: string): Promise<{ status: number; page: Page }> => {
    const res = await app.request(`/api/integration/v1/catalog/finished-goods?${query}`, { headers: auth });
    const body = (await res.json()) as { data: Page };
    return { status: res.status, page: body.data };
};
const walk = async (query: string, take = 2): Promise<Row[]> => {
    const rows: Row[] = [];
    let cursor: string | null = null;
    do {
        const res: { status: number; page: Page } = await get(`${query}&take=${take}${cursor ? `&cursor=${cursor}` : ""}`);
        expect(res.status).toBe(200);
        rows.push(...res.page.items);
        cursor = res.page.next_cursor;
    } while (cursor);
    return rows;
};
const mine = (rows: Row[]) => rows.filter((row) => row.slug.startsWith(P));

const makeFg = async (sku: string, slug: string, extra: { updated_at: Date; deleted_at?: Date; roles?: Array<"FG" | "RM"> }) => {
    const item = await seedItem({ sku, slug, name: `TB ${slug}`, roles: extra.roles ?? ["FG"], forecastParam: false, deleted_at: extra.deleted_at ?? null });
    await prisma.item.update({ where: { id: item.id }, data: { updated_at: extra.updated_at } });
    return item;
};
const snapshotOf = (sku: string, slug: string, name: string, deleted: Date) => ({
    slug, code: sku, name, gender: "WOMEN", status: "ACTIVE", size: 100, category: "TB EDP", unit: "TB PCS", description: "stored",
    is_others: false, created_at: "2026-09-01T00:00:00.000Z", updated_at: "2026-09-02T00:00:00.000Z", deleted_at: deleted.toISOString(),
});
const makeTombstone = (sku: string, slug: string, name: string, deleted: Date, fgId: string = crypto.randomUUID()) =>
    prisma.itemCatalogTombstone.create({ data: { fg_id: fgId, sku, slug, name, deleted_at: deleted, snapshot: snapshotOf(sku, slug, name, deleted) } });

const cleanup = async () => {
    await deleteItems({ slug: { startsWith: P } });
    await deleteItemLeftovers("ITTB-");
    await prisma.itemCatalogTombstone.deleteMany({ where: { slug: { startsWith: P } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "tombstone" })).authHeader;
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("role removal and Trash (api.md Integration API)", () => {
    test("a removed FG role sends a tombstone with deleted_at = removed_at; re-adding the role sends the FG again", async () => {
        const item = await makeFg("ITTB-ROLE", `${P}role`, { updated_at: at(1), roles: ["FG", "RM"] });
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: at(5), updated_at: at(5) } });

        const incremental = mine(await walk(`updated_since=${SINCE}`));
        const full = mine(await walk(""));

        expect(incremental.map((row) => [row.slug, row.code, row.deleted_at, row.updated_at])).toEqual([[`${P}role`, "ITTB-ROLE", at(5).toISOString(), at(5).toISOString()]]);
        expect(full).toEqual([]);

        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: null, updated_at: at(8) } });
        const again = mine(await walk(`updated_since=${SINCE}`));
        expect(again.map((row) => [row.slug, row.deleted_at, row.updated_at])).toEqual([[`${P}role`, null, at(8).toISOString()]]);
        expect(mine(await walk(""))).toHaveLength(1);
        await deleteItems({ slug: `${P}role` });
    });

    test("a trashed FG item sends a tombstone and leaves the full sync", async () => {
        await makeFg("ITTB-TRASH", `${P}trash`, { updated_at: at(2), deleted_at: at(4) });

        const incremental = mine(await walk(`updated_since=${SINCE}`));

        expect(incremental.map((row) => [row.slug, row.deleted_at])).toEqual([[`${P}trash`, at(4).toISOString()]]);
        expect(mine(await walk(""))).toEqual([]);
        await deleteItems({ slug: `${P}trash` });
    });

    test("a general item and an RM-only item are never in the catalog (AC21)", async () => {
        await seedItem({ sku: "ITTB-GEN", slug: `${P}gen`, roles: [] });
        await seedItem({ sku: "ITTB-RMONLY", slug: `${P}rmonly`, roles: ["RM"] });

        expect(mine(await walk(`updated_since=${SINCE}`))).toEqual([]);
        expect(mine(await walk(""))).toEqual([]);
        await deleteItems({ slug: { in: [`${P}gen`, `${P}rmonly`] } });
    });
});

describe("stored tombstones (IM22, AC11)", () => {
    test("a cleaned FG comes back from an old watermark with the stored shape, and not in the full sync", async () => {
        await makeTombstone("ITTB-GONE", `${P}gone`, "TB gone", at(6));

        const incremental = mine(await walk(`updated_since=${SINCE}`));
        const first = await get(`updated_since=${SINCE}&take=500`);

        expect(incremental).toEqual([{
            slug: `${P}gone`, code: "ITTB-GONE", name: "TB gone", gender: "WOMEN", status: "ACTIVE", size: 100, category: "TB EDP", unit: "TB PCS",
            description: "stored", is_others: false, created_at: "2026-09-01T00:00:00.000Z", updated_at: at(6).toISOString(), deleted_at: at(6).toISOString(),
        }]);
        expect(integrationCatalogPageOf(ResponseIntegrationFGSchema).safeParse(first.page).success).toBe(true);
        expect(mine(await walk(""))).toEqual([]);
        await prisma.itemCatalogTombstone.deleteMany({ where: { slug: `${P}gone` } });
    });

    test("the KA-0.4MM case: a tombstone for the FG while the same SKU lives on as an RM-only item", async () => {
        await seedItem({ sku: "ITTB-KA", slug: `${P}ka`, roles: ["RM"] });
        await makeTombstone("ITTB-KA", `${P}ka-fg`, "TB KA", at(3));

        const rows = mine(await walk(`updated_since=${SINCE}`));

        expect(rows.map((row) => [row.slug, row.code, row.deleted_at])).toEqual([[`${P}ka-fg`, "ITTB-KA", at(3).toISOString()]]);
        await deleteItems({ slug: `${P}ka` });
        await prisma.itemCatalogTombstone.deleteMany({ where: { slug: `${P}ka-fg` } });
    });

    test("a tombstone whose FG still exists as an item does not duplicate the live row", async () => {
        const item = await makeFg("ITTB-DUP", `${P}dup`, { updated_at: at(7) });
        await makeTombstone("ITTB-DUP", `${P}dup`, "old", at(2), item.id);

        const rows = mine(await walk(`updated_since=${SINCE}`));

        expect(rows.map((row) => [row.slug, row.deleted_at, row.name])).toEqual([[`${P}dup`, null, `TB ${P}dup`]]);
        await deleteItems({ slug: `${P}dup` });
        await prisma.itemCatalogTombstone.deleteMany({ where: { slug: `${P}dup` } });
    });
});

describe("merge, filters, and page limit (IM22)", () => {
    const setup = async () => {
        await makeFg("ITTB-L1", `${P}l1`, { updated_at: at(10) });
        await makeTombstone("ITTB-T1", `${P}t1`, "TB tomb one", at(11));
        await makeFg("ITTB-L2", `${P}l2`, { updated_at: at(12) });
        await makeTombstone("ITTB-T2", `${P}t2`, "TB tomb two", at(12)); // same stamp as l2: slug breaks the tie
        await makeFg("ITTB-L3", `${P}l3`, { updated_at: at(13), deleted_at: at(13) });
        await makeTombstone("ITTB-T3", `${P}t3`, "TB rare needle", at(14));
    };
    const teardown = async () => {
        await deleteItems({ slug: { startsWith: P } });
        await prisma.itemCatalogTombstone.deleteMany({ where: { slug: { startsWith: P } } });
    };

    test("live rows and tombstones merge in (updated_at, slug) order, with no gap and no duplicate at take=1", async () => {
        await setup();
        try {
            const expected = [`${P}l1`, `${P}t1`, `${P}l2`, `${P}t2`, `${P}l3`, `${P}t3`];

            expect(mine(await walk(`updated_since=${SINCE}`, 1)).map((row) => row.slug)).toEqual(expected);
            expect(mine(await walk(`updated_since=${SINCE}`, 4)).map((row) => row.slug)).toEqual(expected);
        } finally {
            await teardown();
        }
    });

    test("codes and search apply to tombstones before the page limit", async () => {
        await setup();
        try {
            const byCode = await get(`updated_since=${SINCE}&take=1&codes=ITTB-T3`);
            const bySearch = await get(`updated_since=${SINCE}&take=1&search=RARE NEEDLE`);
            const byCodes = await walk(`updated_since=${SINCE}&codes=ITTB-T1,ITTB-L3,ITTB-T3`, 1);

            expect(byCode.page.items.map((row) => row.slug)).toEqual([`${P}t3`]);
            expect(byCode.page.next_cursor).toBeNull();
            expect(bySearch.page.items.map((row) => row.slug)).toEqual([`${P}t3`]);
            expect(byCodes.map((row) => row.slug)).toEqual([`${P}t1`, `${P}l3`, `${P}t3`]);
        } finally {
            await teardown();
        }
    });

    test("a LIKE wildcard in search matches literally", async () => {
        await setup();
        try {
            const res = await get(`updated_since=${SINCE}&search=${encodeURIComponent("TB%")}`);

            expect(res.page.items).toEqual([]);
        } finally {
            await teardown();
        }
    });

    test("the full sync ignores tombstones, role-removed rows, and trashed rows, and pages by slug", async () => {
        await setup();
        try {
            expect(mine(await walk("", 1)).map((row) => row.slug)).toEqual([`${P}l1`, `${P}l2`]);
        } finally {
            await teardown();
        }
    });
});
