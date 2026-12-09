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
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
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

    test("FG Forecast inactive returns an empty map (S3b-1 plans the FG mode only)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        await fixture.pinSetting({ fgForecastActive: false });

        expect((await loadItemPlanningSource(prisma, { month: 1, year: 2027, horizon: 2 })).size).toBe(0);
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
