import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadItemPlanningSource, needOfMonth } from "../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// The need source of the item planning (S3b-1 T10, BR4, BR5). The projection rules are tested in `recipe/recipe-bom.item.test.ts`;
// this file covers the planning wrapper. Removed with the RM key (L234): `loadRmPlanningSource` tests (anchor groups, paired stock,
// `fg_recipe_items` floors) moved to the legacy file that T13 removes.
const PREFIX = "RMSR-";
const fixture = itemPlanningFixture(PREFIX);

beforeEach(async () => {
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await fixture.cleanup();
    await fixture.restoreSetting();
});

describe("loadItemPlanningSource", () => {
    test("returns the need of components and of flagged FG items, with the two-month floor on the read horizon", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 3 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        await fixture.setForecast(c.id, 1, 2027, { base: 7 });

        const needs = await loadItemPlanningSource(prisma, { month: 1, year: 2027, horizon: 1 });

        expect(needs.get(r1.id)?.monthly).toHaveLength(2);
        expect(needOfMonth(needs.get(r1.id), 0)).toBe(30);
        expect(needOfMonth(needs.get(c.id), 0)).toBe(7);
        expect(needOfMonth(needs.get(a.id), 0)).toBe(0);
        expect(needOfMonth(undefined, 0)).toBe(0);
    });

    test("FG Forecast inactive (RM_ENGINE): the stored item rows, 0 without a row, no BOM need, no old RM row (BR3)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        const b = await fixture.createFg({ sku: `${PREFIX}B` });
        await fixture.setRecipe(b.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(b.id, 1, 2027, { base: 10 });
        await fixture.setRmForecast(r1.id, "RM", 1, 2027, { base: 5, final: 6 });
        await fixture.setRmForecast(c.id, "FG", 2, 2027, { base: 9 });
        const oldRm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}OLD`, slug: "rmsr-old", name: `${PREFIX}OLD`, updated_by: "rm-source@test.local" } });
        await prisma.rMForecast.create({
            data: { rm_id: oldRm.id, month: 1, year: 2027, base_forecast: 99, final_forecast: 99, forecast_for: new Date("2027-01-01T00:00:00.000Z"), generated_in: new Date("2027-01-01T00:00:00.000Z") },
        });
        await fixture.pinSetting({ fgForecastActive: false });

        const needs = await loadItemPlanningSource(prisma, { month: 1, year: 2027, horizon: 1 });
        const only = await loadItemPlanningSource(prisma, { month: 1, year: 2027, horizon: 2 }, { itemIds: [r2.id] });

        // The BOM need of r1 (10) is not read; the stored final (6) is. The FG item B is not planned (no flag).
        expect(needOfMonth(needs.get(r1.id), 0)).toBe(6);
        expect(needOfMonth(needs.get(r2.id), 0)).toBe(0);
        expect(needOfMonth(needs.get(c.id), 1)).toBe(9);
        expect(needs.has(b.id)).toBe(false);
        expect(needs.get(r1.id)?.monthly).toHaveLength(2);
        expect([...only.keys()]).toEqual([r2.id]);
    });

    test("excludes deleted and non-ACTIVE FG items (ID7)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const gone = await fixture.createFg({ sku: `${PREFIX}G` });
        const old = await fixture.createFg({ sku: `${PREFIX}O`, status: "DISCONTINUE" });
        await fixture.setRecipe(gone.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setRecipe(old.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(gone.id, 1, 2027, { base: 10 });
        await fixture.setForecast(old.id, 1, 2027, { base: 10 });
        await prisma.item.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });

        const needs = await loadItemPlanningSource(prisma, { month: 1, year: 2027, horizon: 2 });

        expect(needs.has(r1.id)).toBe(false);
    });
});
