import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Order, visibility, and exclusion of the Others list while FG Forecast is active (issuance-mode BR11 on items, S3b-1 BR1, BR17),
// and the order of the list and report while FG Forecast is inactive (RM_ENGINE: item issuance + BOM usage, issuance-mode
// BR8, BR9, BR15 on items; S3b-2 T12). Read period 2099-12; the reference month is 2099-11 (the month before the read period).
const PREFIX = "ORDX-";
const ANCHOR = { month: 12, year: 2099 };
const fixture = itemPlanningFixture(PREFIX);

beforeEach(async () => {
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
    await fixture.cleanup();
    await fixture.restoreSetting();
});

/** An Others RM item with a need in ANCHOR: an ACTIVE FG item forecast `forecast` with a recipe line of 1. */
async function createOthers(suffix: string, forecast: number) {
    const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    const fg = await fixture.createFg({ sku: `${PREFIX}FG-${suffix}` });
    await fixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: forecast });
    return item;
}

/**
 * FO-ALK is a fixed SKU (the exclusion list names it), so a unique fixture SKU cannot test it. Take the item as an Others RM,
 * run the body, then restore the item it found, or delete the one it created. The recipes this test made go with the FG
 * item (`fixture.cleanup`); the line that points at FO-ALK is removed here first (T06).
 */
async function withFoAlk(name: string | null, body: (itemId: string) => Promise<void>): Promise<void> {
    const found = await prisma.item.findUnique({ where: { sku: "FO-ALK" }, select: { id: true, name: true, is_others: true } });
    const fo = found ?? await fixture.createRm({ sku: "FO-ALK" });
    await prisma.item.update({ where: { id: fo.id }, data: { is_others: true, ...(name ? { name } : {}) } });
    try {
        await body(fo.id);
    } finally {
        await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } }, lines: { some: { component_item_id: fo.id } } } });
        if (found) await prisma.item.update({ where: { id: fo.id }, data: { is_others: found.is_others, name: found.name } });
        else await prisma.item.delete({ where: { id: fo.id } });
    }
}

const listQuery = { is_others: true, search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year };
const skus = (items: Array<{ sku: string }>) => items.map((item) => item.sku);

describe("Others list order while FG Forecast is active (BR11)", () => {
    test("sortBy=sku: the SKU order; list order equals report order", async () => {
        await createOthers("ZZ", 900);
        await createOthers("AA", 10);

        const query = { ...listQuery, sortBy: "sku" as const, sortOrder: "asc" as const };

        expect(skus((await getForecastRm(prisma, query)).items)).toEqual([`${PREFIX}AA`, `${PREFIX}ZZ`]);
        expect(skus((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([`${PREFIX}AA`, `${PREFIX}ZZ`]);
    });

    test("sortBy=need_produce desc: the larger need comes first; list order equals report order", async () => {
        await createOthers("SMALL", 10);
        await createOthers("BIG", 900);

        const query = { ...listQuery, sortBy: "need_produce" as const, sortOrder: "desc" as const };

        expect(skus((await getForecastRm(prisma, query)).items)).toEqual([`${PREFIX}BIG`, `${PREFIX}SMALL`]);
        expect(skus((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([`${PREFIX}BIG`, `${PREFIX}SMALL`]);
    });
});

describe("Others visibility and exclusion while FG Forecast is active (BR11, BR17)", () => {
    test("VISIBLE: sortBy=sku and sortBy=need_produce return the same visible set and count; the hidden item and FO-ALK are absent", async () => {
        const visible = await createOthers("VIS", 10);
        const hidden = await createOthers("HID", 20);
        await prisma.rMPlanningVisibility.create({ data: { item_id: hidden.id, item_type: "RM", month: ANCHOR.month, year: ANCHOR.year, hidden_by: "rm-issuance-order@test.local" } });
        // FO-ALK is an Others RM item in an ACTIVE recipe; only the excluded SKU keeps it out. The name carries the prefix for the search.
        await withFoAlk(`${PREFIX}FO ALK`, async (foId) => {
            const fg = await fixture.createFg({ sku: `${PREFIX}FG-FOALK` });
            await fixture.setRecipe(fg.id, [{ componentId: foId, quantity: 1 }]);
            await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: 50 });
            const base = { ...listQuery, visibility: "VISIBLE" as const };
            for (const sortBy of ["sku", "need_produce"] as const) {
                const list = await getForecastRm(prisma, { ...base, sortBy, sortOrder: "asc", page: 1, take: 100 });
                expect(list.total).toBe(1);
                expect(skus(list.items)).toEqual([visible.sku]);
                const report = await getForecastRm(prisma, { ...base, sortBy, sortOrder: "asc" }, { maxRows: 1000 });
                expect(skus(report.items)).toEqual([visible.sku]);
            }
        });
    });

    test("FO-ALK is not in the Others list or report", async () => {
        const visible = await createOthers("VIS", 10);
        await withFoAlk(null, async (foId) => {
            const fg = await fixture.createFg({ sku: `${PREFIX}FG-FOALK2` });
            await fixture.setRecipe(fg.id, [{ componentId: foId, quantity: 1 }]);
            await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: 50 });
            const query = { is_others: true, start_month: ANCHOR.month, start_year: ANCHOR.year };
            const list = await getForecastRm(prisma, { ...query, page: 1, take: 100 });
            expect(skus(list.items)).not.toContain("FO-ALK");
            expect(skus(list.items)).toContain(visible.sku);
            const report = await getForecastRm(prisma, query, { maxRows: 1000 });
            expect(skus(report.items)).not.toContain("FO-ALK");
            expect(skus(report.items)).toContain(visible.sku);
        });
    });
});

// FG Forecast inactive (RM_ENGINE): the usage of an item is its item issuance plus the FG item issuance × the item recipe (BR8).
describe("order of the list while FG Forecast is inactive (issuance-mode BR8, BR9, BR15 on items)", () => {
    const REF = { month: 11, year: 2099 };
    const OLDER = { month: 10, year: 2099 };
    const regularQuery = { search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year };

    beforeEach(async () => {
        await fixture.pinSetting({ fgForecastActive: false });
    });

    const createItem = async (suffix: string, options: { isOthers?: boolean } = {}) => {
        const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
        if (options.isOthers) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
        return item;
    };
    const itemIssuance = (itemId: string, period: { year: number; month: number }, qty: number) =>
        fixture.addIssuance(itemId, period, qty, { itemType: "RM" });
    /** One BOM line of `qty` units in the reference month: FG issuance × recipe quantity 1. */
    const bomUsage = async (suffix: string, itemId: string, qty: number) => {
        const fg = await fixture.createFg({ sku: `${PREFIX}BOM-${suffix}` });
        await fixture.setRecipe(fg.id, [{ componentId: itemId, quantity: 1 }]);
        await fixture.addIssuance(fg.id, REF, qty);
    };

    test("regular items: the order is the BOM usage of the reference month, largest first, with the total", async () => {
        const low = await createItem("ALOW");
        const high = await createItem("ZHIGH");
        const fg = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.addIssuance(fg.id, REF, 100);
        await fixture.setRecipe(fg.id, [{ componentId: low.id, quantity: 1 }, { componentId: high.id, quantity: 5 }]);

        const result = await getForecastRm(prisma, regularQuery);

        expect(skus(result.items)).toEqual([high.sku, low.sku]);
        expect(result.total).toBe(2);
    });

    test("regular items: the usage order holds across pages", async () => {
        const low = await createItem("ALOW");
        const high = await createItem("ZHIGH");
        const fg = await fixture.createFg({ sku: `${PREFIX}B` });
        await fixture.addIssuance(fg.id, REF, 100);
        await fixture.setRecipe(fg.id, [{ componentId: low.id, quantity: 1 }, { componentId: high.id, quantity: 5 }]);

        const first = await getForecastRm(prisma, { ...regularQuery, page: 1, take: 1 });
        const second = await getForecastRm(prisma, { ...regularQuery, page: 2, take: 1 });

        expect(skus(first.items)).toEqual([high.sku]);
        expect(skus(second.items)).toEqual([low.sku]);
    });

    test("AC31: item issuance and BOM usage of the reference month add up once per item; an older month does not count", async () => {
        const a = await createItem("A");
        const b = await createItem("B");
        const d = await createItem("D");
        const c = await createItem("C");
        await itemIssuance(a.id, REF, 500);
        await bomUsage("B", b.id, 900);
        await itemIssuance(d.id, REF, 400);
        await bomUsage("D", d.id, 300);
        await itemIssuance(c.id, OLDER, 50);

        const result = await getForecastRm(prisma, regularQuery);

        expect(skus(result.items)).toEqual([b.sku, d.sku, a.sku, c.sku]);
        expect(result.total).toBe(4);
    });

    test("Others items: the order is the usage of the reference month, largest first", async () => {
        const low = await createItem("OALOW", { isOthers: true });
        const high = await createItem("OZHIGH", { isOthers: true });
        await itemIssuance(high.id, REF, 50);
        await itemIssuance(low.id, REF, 5);

        const result = await getForecastRm(prisma, listQuery);

        expect(result.total).toBe(2);
        expect(skus(result.items)).toEqual([high.sku, low.sku]);
    });

    test("Others items: the usage order stays with a status filter", async () => {
        const low = await createItem("OSALOW", { isOthers: true });
        const high = await createItem("OSZHIGH", { isOthers: true });
        await fixture.setRmForecast(low.id, "RM", ANCHOR.month, ANCHOR.year, { base: 0 });
        await fixture.setRmForecast(high.id, "RM", ANCHOR.month, ANCHOR.year, { base: 0 });
        await itemIssuance(high.id, REF, 50);
        await itemIssuance(low.id, REF, 5);

        const result = await getForecastRm(prisma, { ...listQuery, status: "DRAFT" });

        expect(result.total).toBe(2);
        expect(skus(result.items)).toEqual([high.sku, low.sku]);
    });

    test("Others items without usage in the reference month: the SKU order breaks the tie; pages and report repeat it", async () => {
        const e = await createItem("E", { isOthers: true });
        const f = await createItem("F", { isOthers: true });
        const g = await createItem("G", { isOthers: true });
        // Usage in 2099-08 only: the reference month 2099-11 holds none for any of them.
        await itemIssuance(e.id, { year: 2099, month: 8 }, 9);

        const pages: string[] = [];
        for (let page = 1; page <= 3; page += 1) pages.push(...skus((await getForecastRm(prisma, { ...listQuery, page, take: 1 })).items));
        const report = await getForecastRm(prisma, listQuery, { maxRows: 1000 });

        expect(pages).toEqual([e.sku, f.sku, g.sku]);
        expect(skus(report.items)).toEqual(pages);
    });

    test("sortBy=sku: the SKU order whatever the usage; list order equals report order", async () => {
        const zz = await createItem("ZZ", { isOthers: true });
        const aa = await createItem("AA", { isOthers: true });
        const mm = await createItem("MM", { isOthers: true });
        await itemIssuance(zz.id, REF, 50);
        await itemIssuance(mm.id, REF, 5);

        const query = { ...listQuery, sortBy: "sku" as const, sortOrder: "asc" as const };
        const pages: string[] = [];
        for (let page = 1; page <= 3; page += 1) pages.push(...skus((await getForecastRm(prisma, { ...query, page, take: 1 })).items));

        expect(pages).toEqual([aa.sku, mm.sku, zz.sku]);
        expect(skus((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual(pages);
    });

    test("sortBy=need_produce desc: the larger stored need of the read month comes first; list order equals report order", async () => {
        const small = await createItem("NASMALL", { isOthers: true });
        const big = await createItem("NZBIG", { isOthers: true });
        await fixture.setRmForecast(small.id, "RM", ANCHOR.month, ANCHOR.year, { base: 10 });
        await fixture.setRmForecast(big.id, "RM", ANCHOR.month, ANCHOR.year, { base: 900 });
        // The usage points the other way: the sort key is the stored need, not the usage.
        await itemIssuance(small.id, REF, 999);

        const query = { ...listQuery, sortBy: "need_produce" as const, sortOrder: "desc" as const };

        expect(skus((await getForecastRm(prisma, query)).items)).toEqual([big.sku, small.sku]);
        expect(skus((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([big.sku, small.sku]);
    });

    test("search filter: the usage order holds inside the filtered set; a second page; list order equals report order", async () => {
        const zz = await createItem("FA-ZZ", { isOthers: true });
        const aa = await createItem("FA-AA", { isOthers: true });
        await createItem("MM", { isOthers: true });
        await itemIssuance(zz.id, REF, 50);

        const query = { is_others: true, search: `${PREFIX}FA`, start_month: ANCHOR.month, start_year: ANCHOR.year };
        const first = await getForecastRm(prisma, { ...query, page: 1, take: 1 });
        const second = await getForecastRm(prisma, { ...query, page: 2, take: 1 });

        expect(first.total).toBe(2);
        expect(skus(first.items)).toEqual([zz.sku]);
        expect(skus(second.items)).toEqual([aa.sku]);
        expect(skus((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([zz.sku, aa.sku]);
    });

    test("BR9: the order uses the usage with the item issuance included (the active-mode order of the same items is BOM only)", async () => {
        // A: BOM 100 + item issuance 900. B: BOM 500. Inactive puts A first (1,000 > 500).
        const a = await createItem("OZA", { isOthers: true });
        const b = await createItem("OB", { isOthers: true });
        await bomUsage("A", a.id, 100);
        await bomUsage("B", b.id, 500);
        await itemIssuance(a.id, REF, 900);

        expect(skus((await getForecastRm(prisma, listQuery)).items)).toEqual([a.sku, b.sku]);
    });

    test("BR15, BR12: an Others item shows its usage and safety and a stored forecast of hand; the read changes no stored row", async () => {
        const o = await createItem("OHAND", { isOthers: true });
        await itemIssuance(o.id, { year: 2099, month: 11 }, 40);
        await fixture.setRmForecast(o.id, "RM", ANCHOR.month, ANCHOR.year, { base: 7, final: 7, status: "ADJUSTED" });
        const before = await prisma.rMForecast.findMany({ where: { item_id: o.id } });
        const issuanceBefore = await prisma.itemIssuance.count({ where: { item_id: o.id } });

        const row = (await getForecastRm(prisma, listQuery)).items.find((item) => item.sku === o.sku);
        const after = await prisma.rMForecast.findMany({ where: { item_id: o.id } });

        expect(row).toMatchObject({ is_others: true, total_forecast: 7 });
        expect(row?.sales_history.find((entry) => entry.year === 2099 && entry.month === 11)).toMatchObject({ actual_sales: 40 });
        expect(row?.effective_safety_stock).toBe(0);
        expect(after).toEqual(before);
        expect(await prisma.itemIssuance.count({ where: { item_id: o.id } })).toBe(issuanceBefore);
    });
});
