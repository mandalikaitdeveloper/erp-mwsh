import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Order, visibility, and exclusion of the Others list while FG Forecast is active (issuance-mode BR11 on items, S3b-1 BR1, BR17).
// The RM_ENGINE cases of this file (FG Forecast inactive: RM Issuance + BOM demand, BR8-BR10, BR12-BR15) return in S3b-2;
// the copy at 707b0ae79 is in /tmp/item-s3b-rm-recommendation/s3b2-restore/rm-issuance-order.test.ts.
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
