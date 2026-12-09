import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// The planning overlay on items (S3b-1 T10, docs/modules/forecast/rm-items BR4, BR5, BR9, BR12, BR16, BR18). Real Postgres.
// Removed with the RM key (L234): the anchor group, paired-FG-stock, "Di QC", Open PO, Prodev supply, RM-engine overlay, and the
// Gudang/Toko RM-keyed safety tests. The Toko/Gudang rules live in the item BOM tests (`recipe/recipe-bom.item.test.ts`).
const PREFIX = "RMPL-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-planning-read@test.local";

const query = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", take: "500", ...extra });

const rowOf = async (sku: string, extra: Record<string, string> = {}) =>
    (await getForecastRm(prisma, query(extra))).items.find((row) => row.sku === sku);

async function cleanupAll(): Promise<void> {
    await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await fixture.cleanup();
}

beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

describe("planning overlay of the list and the detail", () => {
    test("AC7: the list and the detail share the chronological FG stock allocation", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });
        await fixture.setForecast(a.id, 2, 2027, { base: 100 });
        await fixture.setStock(a.id, "FG", 150);

        const row = await rowOf(`${PREFIX}R1`);
        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2);

        expect(row?.planning?.monthly.map((month) => month.source_need)).toEqual([0, 100]);
        expect(detail.planning?.monthly.map((month) => month.source_need)).toEqual([0, 100]);
        expect(row).toBeDefined();
        expect(detail).toEqual(row as typeof detail);
    });

    test("AC6: a recipe line in GR converts to the KG item unit (0.4 KG)", async () => {
        const { conversionId, units } = await fixture.createConversion("KG-GR", "KG", [["KG", 1, "GR", 1000]]);
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1`, unit: "KG", conversionId });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 4, unitId: units.GR }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });

        const row = await rowOf(`${PREFIX}R1`);

        expect(row?.planning?.monthly[0]?.source_need).toBe(0.4);
    });

    test("derives need and safety without an rm_forecasts row; the detail works too", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });
        await fixture.setSafety(a.id, 1, 2027, { quantity: 12 });

        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2);

        expect(detail.planning?.source).toBe("FG_BOM");
        expect(detail.planning?.safety_stock).toBe(12);
        expect(detail.recommendation_quantity).toBe(112);
    });

    test("an override of 0 is present and distinct from no override (BR16)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });
        await prisma.rMNeedOverride.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, quantity: 0, created_by: ACTOR } });

        const row = await rowOf(`${PREFIX}R1`);

        expect(row?.planning?.monthly[0]).toMatchObject({ source_need: 100, override_need: 0, effective_need: 0 });
        expect(row?.recommendation_quantity).toBe(0);
    });

    test("a FINALIZED item rm_forecasts row locks its month (existing lifecycle)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });
        await prisma.rMForecast.create({
            data: {
                item_id: r1.id, item_type: "RM", month: 1, year: 2027, base_forecast: 1, final_forecast: 1, status: "FINALIZED",
                model_used: "LINEAR_REGRESSION", forecast_for: new Date(Date.UTC(2027, 0, 1)), generated_in: new Date(Date.UTC(2027, 0, 1)),
            },
        });

        const row = await rowOf(`${PREFIX}R1`);

        expect(row?.planning?.monthly[0]?.locked).toBe(true);
        expect(row?.planning?.monthly[1]?.locked).toBe(false);
    });

    test("sortBy=need_produce with an override of 0 sorts by the effective need before pagination", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 2 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100 });
        await prisma.rMNeedOverride.create({ data: { item_id: r2.id, item_type: "RM", month: 1, year: 2027, quantity: 0, created_by: ACTOR } });

        const asc = (await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "asc", search: PREFIX }))).items.map((row) => row.sku);

        expect(asc).toEqual([`${PREFIX}R2`, `${PREFIX}R1`]);
    });
});

describe("AC23: Recommendation Sementara (temporary_view)", () => {
    test("R1 safety 10 and recommendation 110 on /forecast/rm; safety 30 and recommendation 130 with temporary_view", async () => {
        const group = await fixture.createGroup("TOP");
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A`, group: { id: group.id, role: "MAIN_BOTTLE" } });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100, model: "PERCENTAGE" });
        await fixture.setSafety(a.id, 1, 2027, { quantity: 10, avg: 20 });
        await fixture.addIssuance(a.id, { year: 2026, month: 12 }, 500);

        const normal = await rowOf(`${PREFIX}R1`);
        const temporary = await rowOf(`${PREFIX}R1`, { temporary_view: "true" });
        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2, true);

        expect(normal?.planning?.safety_stock).toBe(10);
        expect(normal?.recommendation_quantity).toBe(110);
        expect(temporary?.planning?.safety_stock).toBe(30);
        expect(temporary?.recommendation_quantity).toBe(130);
        expect(detail.recommendation_quantity).toBe(130);
    });
});
