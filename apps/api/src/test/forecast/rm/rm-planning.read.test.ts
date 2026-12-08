import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import * as forecastService from "../../../modules/application/forecast/forecast.service.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";
import * as materialService from "../../../modules/application/forecast/recipe/materials/materials.service.js";
import { parse } from "csv-parse/sync";
import { useOutletSales } from "../forecast.outlet-sales.fixture.js";
import { withRmPlanningSnapshot } from "../../../modules/application/forecast/rm/internal/rm-planning.snapshot.shared.js";
import {
    getForecastRm,
    getForecastRmDetail,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

const ACTOR = "rm-planning-read@test.local";
const RM_PREFIX = "RMPR-";
const FG_PREFIX = "RMPRFG-";
const CH_PREFIX = "RMPRCH-";
const ANCHOR = { month: 10, year: 2026 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

const FORECAST_SETTING_ID = 1;
let previousFgForecastActive: boolean | null = null;
const setMode = async (active: boolean): Promise<void> => {
    await prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });
};

// percentage-settings (T10): the BOM projection reads the scope columns. A Gudang test pins both scopes to one
// percentage with a sales window of 1 month and n 12, and restores the columns afterwards.
const GUDANG_COLUMNS = {
    warehouse_safety_top6_percentage: true, warehouse_safety_top6_sales_window_months: true, warehouse_safety_top6_application_months: true,
    warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
    // Z of Toko follows it: the tests with a Toko value pin it to 80 and restore it with the Gudang columns (T06).
    outlet_service_level: true,
} as const;
const gudangColumns = (percentage: number, window = 1, months = 12) => ({
    warehouse_safety_top6_percentage: percentage, warehouse_safety_top6_sales_window_months: window, warehouse_safety_top6_application_months: months,
    warehouse_safety_others_percentage: percentage, warehouse_safety_others_sales_window_months: window, warehouse_safety_others_application_months: months,
});
const readGudangColumns = () => prisma.forecastSetting.findUniqueOrThrow({ where: { id: FORECAST_SETTING_ID }, select: GUDANG_COLUMNS });
const pinGudang = (percentage: number, window = 1, months = 12) =>
    prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: gudangColumns(percentage, window, months) });

beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
});
afterAll(async () => {
    if (previousFgForecastActive === null) {
        await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    } else {
        await prisma.forecastSetting.update({
            where: { id: FORECAST_SETTING_ID },
            data: { fg_forecast_active: previousFgForecastActive },
        });
    }
});

async function cleanup(): Promise<void> {
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: FG_PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}
beforeEach(async () => {
    await cleanup();
    await setMode(true);
});
afterEach(cleanup);

async function seedActivePlanningFixture(): Promise<{ rmSlug: string; rmId: string }> {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}CORE`, slug: `${RM_PREFIX}core`.toLowerCase(), name: "RM planning core", is_others: false },
    });
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}CORE`, slug: `${FG_PREFIX}core`.toLowerCase(), name: "RM planning FG", is_others: false, status: "ACTIVE", updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 10 },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({
        data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(2), use_size_calc: false },
    });
    for (const [month, base] of [[10, 100], [11, 100]] as const) {
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month, year: 2026,
                base_forecast: new Prisma.Decimal(base),
                final_forecast: new Prisma.Decimal(base),
                model_used: "PERCENTAGE", status: "DRAFT",
                forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
            },
        });
    }
    // FG Forecast active: the RM safety is the FC Safety of the M1 row × recipe (9 × 2 = 18).
    await prisma.fGSafetyStock.create({
        data: { fg_id: fg.id, month: 10, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 9, safety_stock_ratio: 0, z_value_used: 1.65 },
    });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 150 } });
    const channel = await prisma.issuanceChannel.create({
        data: { code: `${CH_PREFIX}ACTUAL`, name: "RM planning actual", created_by: ACTOR },
    });
    for (const [month, qty] of [[7, 60], [8, 90], [9, 120]] as const) {
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month, qty, created_by: ACTOR } });
    }
    return { rmSlug: rm.slug, rmId: rm.id };
}

describe("getForecastRm active planning overlay", () => {
    test("FG, recipe list, material detail and recommendation share chronological allocation", async () => {
        const { rmId, rmSlug } = await seedActivePlanningFixture();
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { slug: `${FG_PREFIX}core`.toLowerCase() } });
        const period = { start_month: 10, start_year: 2026, horizon: 5 };
        await prisma.forecast.deleteMany({ where: { fg_id: fg.id } });
        const gross = [500, 200, 300, 500, 1500];
        const periods = gross.map((_, index) => ({ month: (9 + index) % 12 + 1, year: 2026 + Math.floor((9 + index) / 12) }));
        await prisma.forecast.createMany({ data: gross.map((value, index) => ({
            fg_id: fg.id, ...periods[index]!, base_forecast: value, final_forecast: value,
            model_used: "PERCENTAGE", status: "DRAFT",
            forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
        })) });
        await prisma.fGStock.updateMany({ where: { fg_id: fg.id }, data: { qty: 2500 } });
        await prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 30 } });

        const fgList = await forecastService.get({ ...period, search: fg.code });
        const fgDetail = await forecastService.detail(fg.slug, 10, 2026, 5);
        for (const row of [fgList.items[0]!, fgDetail]) {
            expect(row.monthly_data.map(month => month.final_forecast)).toEqual([0, 0, 0, 0, 500]);
            expect(row.need_produce).toBe(0);
            expect(row.stock_surplus).toBe(2000);
            expect(row.stock_covered_until).toEqual({ month: 1, year: 2027 });
            expect(row.total_forecast).toBe(500);
        }
        const recipes = await recipeService.list({ ...period, search: fg.code, recipe_state: "with_recipe" });
        const calculation = recipes.items[0]!.calculation!;
        expect(calculation.forecast.map(month => month.amount.value)).toEqual([0, 0, 0, 0, 500]);
        expect(calculation.ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([0, 0, 0, 0, 1000]);
        const materials = await materialService.detail(rmSlug, period);
        expect(materials.totals.monthly.map(month => month.value)).toEqual([0, 0, 0, 0, 1000]);
        const rmList = await getForecastRm(prisma, { ...period, search: RM_PREFIX });
        const rmDetail = await getForecastRmDetail(prisma, rmSlug, 10, 2026, 5);
        for (const row of [rmList.items[0]!, rmDetail]) {
            expect(row.planning?.monthly.map(month => month.source_need)).toEqual([0, 0, 0, 0, 1000]);
            expect(row.planning?.total_need).toBe(1000);
            expect(row.planning?.safety_stock).toBe(18);
            expect(row.planning?.recommendation_quantity).toBe(988);
        }
        // Reads must preserve gross persistence; a later read must not allocate twice.
        const stored = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: [{ year: "asc" }, { month: "asc" }] });
        expect(stored.map(row => Number(row.final_forecast))).toEqual(gross);
    });
    test("keeps planning reads coherent while concurrent stock and overrides change", async () => {
        const { rmSlug, rmId } = await seedActivePlanningFixture();
        const query = { search: RM_PREFIX, start_month: 10, start_year: 2026, horizon: 2 };
        const rows = await withRmPlanningSnapshot(prisma, async (db) => {
            const before = await getForecastRm(db, query);
            await prisma.$transaction([
                prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 200 } }),
                prisma.rMNeedOverride.create({ data: { rm_id: rmId, month: 11, year: 2026, quantity: 50, created_by: ACTOR } }),
            ]);
            const after = await getForecastRm(db, query);
            return [before.items[0]!, after.items[0]!];
        });
        expect(rows[0]!.rm_slug).toBe(rmSlug);
        expect(rows[1]!.current_stock).toBe(rows[0]!.current_stock);
        expect(rows[1]!.planning?.total_need).toBe(rows[0]!.planning?.total_need);
        const fresh = await getForecastRm(prisma, query);
        expect(fresh.items[0]!.current_stock).toBe(200);
        expect(fresh.items[0]!.planning?.total_need).toBe(50);
    });
    test("rm-stock BR9: a month without an RM stock count reads 0 and carries the last balance on the list and the detail", async () => {
        const { rmSlug, rmId } = await seedActivePlanningFixture();
        await prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(9, 2026), qty: 300 } });
        const query = { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 };

        const row = (await getForecastRm(prisma, query)).items[0]!;
        const rmDetail = await getForecastRmDetail(prisma, rmSlug, ANCHOR.month, ANCHOR.year, 2);
        for (const item of [row, rmDetail]) {
            expect(item.current_stock).toBe(0);
            expect(item.stock_last_balance).toEqual({ period_month: "2026-09", qty: 300 });
        }

        await prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 120 } });
        const counted = (await getForecastRm(prisma, query)).items[0]!;
        expect(counted.current_stock).toBe(120);
        expect(counted.stock_last_balance).toBeNull();
    });
    test("sorts effective anchor overrides including zero before pagination", async () => {
        const { rmId, rmSlug } = await seedActivePlanningFixture();
        await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
        const other = await prisma.rawMaterial.create({ data: {
            barcode: `${RM_PREFIX}SORT`, slug: `${RM_PREFIX}sort`.toLowerCase(), name: "Sort override", is_others: false,
        } });
        const recipe = await prisma.fGRecipe.findFirstOrThrow({ where: { fg: { code: `${FG_PREFIX}CORE` } } });
        await prisma.fGRecipeItem.create({ data: { fg_id: recipe.fg_id, rm_id: other.id, quantity: 1 } });
        await prisma.rMNeedOverride.createMany({ data: [
            { rm_id: rmId, month: 10, year: 2026, quantity: 0, created_by: ACTOR },
            { rm_id: other.id, month: 10, year: 2026, quantity: 50, created_by: ACTOR },
        ] });
        const query = { search: RM_PREFIX, start_month: 10, start_year: 2026, horizon: 2, sortBy: "need_produce" as const, take: 1 };
        const descending = await getForecastRm(prisma, { ...query, sortOrder: "desc", page: 1 });
        expect(descending.total).toBe(2);
        expect(descending.items[0]?.rm_slug).toBe(other.slug);
        expect(descending.items[0]?.need_produce).toBe(50);
        const ascending = await getForecastRm(prisma, { ...query, sortOrder: "asc", page: 1 });
        expect(ascending.items[0]?.rm_slug).toBe(rmSlug);
        expect(ascending.items[0]?.need_produce).toBe(0);
        const second = await getForecastRm(prisma, { ...query, sortOrder: "desc", page: 2 });
        expect(second.items[0]?.rm_slug).toBe(rmSlug);
    });
    test("derives demand and safety from FG BOM even without an RMForecast row", async () => {
        const { rmSlug } = await seedActivePlanningFixture();
        const result = await getForecastRm(prisma, {
            search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2,
        });
        const row = result.items.find((item) => item.rm_slug === rmSlug);
        expect(row).toBeDefined();
        const planning = row!.planning;
        expect(planning).toBeDefined();
        expect(planning!.source).toBe("FG_BOM");
        expect(planning!.monthly.map((month) => month.source_need)).toEqual([0, 100]);
        expect(planning!.monthly.map((month) => month.effective_need)).toEqual([0, 100]);
        expect(planning!.monthly.map((month) => month.override_need)).toEqual([null, null]);
        expect(planning!.safety_stock).toBe(18);
        expect(planning!.total_need).toBe(100);
        expect(planning!.total_need_two_months).toBe(100);
        expect(row!.safety_stock).toBe(18);
        expect(row!.monthly_data.map((month) => month.final_forecast)).toEqual([0, 100]);
        // FG safety creates negative net stock even when first-month need is zero.
        expect(row!.monthly_data.map((month) => month.need_buy)).toEqual([true, true]);
    });

    test("detail works without an RMForecast row in active mode", async () => {
        const { rmSlug } = await seedActivePlanningFixture();
        const detail = await getForecastRmDetail(prisma, rmSlug, ANCHOR.month, ANCHOR.year, 2);
        expect(detail.planning?.source).toBe("FG_BOM");
        expect(detail.planning?.total_need).toBe(100);
        expect(detail.planning?.safety_stock).toBe(18);
    });

    test("override zero is present and distinct from no override", async () => {
        const { rmSlug, rmId } = await seedActivePlanningFixture();
        await prisma.rMNeedOverride.create({
            data: { rm_id: rmId, month: 11, year: 2026, quantity: new Prisma.Decimal(0), created_by: ACTOR },
        });
        const detail = await getForecastRmDetail(prisma, rmSlug, ANCHOR.month, ANCHOR.year, 2);
        expect(detail.planning?.monthly[1]!.override_need).toBe(0);
        expect(detail.planning?.monthly[1]!.effective_need).toBe(0);
        expect(detail.planning?.total_need).toBe(0);
        // Source value is preserved underneath the override.
        expect(detail.planning?.monthly[1]!.source_need).toBe(100);
    });

    test("locked month reflects the existing RM FINALIZED lifecycle", async () => {
        const { rmSlug, rmId } = await seedActivePlanningFixture();
        await prisma.rMForecast.create({
            data: {
                rm_id: rmId, month: 10, year: 2026, status: "FINALIZED",
                base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        const detail = await getForecastRmDetail(prisma, rmSlug, ANCHOR.month, ANCHOR.year, 2);
        expect(detail.planning?.monthly[0]!.locked).toBe(true);
        expect(detail.planning?.monthly[1]!.locked).toBe(false);
    });
});

describe("getForecastRm nonactive engine overlay", () => {
    test("keeps the independent RM engine source and aligns top-level values", async () => {
        const { rmSlug, rmId } = await seedActivePlanningFixture();
        await setMode(false);
        await prisma.rMForecast.createMany({
            data: [10, 11].map((month) => ({
                rm_id: rmId, month, year: 2026, status: "DRAFT",
                base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
                forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
            })),
        });
        const detail = await getForecastRmDetail(prisma, rmSlug, ANCHOR.month, ANCHOR.year, 2);
        expect(detail.planning?.source).toBe("RM_ENGINE");
        expect(detail.planning?.monthly.map((month) => month.source_need)).toEqual([100, 100]);
        expect(detail.planning?.total_need).toBe(200);
        expect(detail.total_need).toBe(200);
        expect(detail.recommendation_quantity).toBe(
            Math.max(0, detail.total_need + detail.effective_safety_stock - detail.current_stock - detail.open_po_quantity),
        );
    });
});


test("a report without `columns` shows one Safety Stock column: no outlet and no total column by default", async () => {
    const { rmSlug } = await seedActivePlanningFixture();
    const { reportRows } = await import("../../../modules/application/forecast/rm/rm-forecast.service.js");
    const { DEFAULT_RM_PLANNING_COLUMNS } = await import("../../../modules/application/forecast/rm/internal/rm-planning.report.shared.js");
    const period = { start_month: 10, start_year: 2026, horizon: 2 };

    // Master RM report (no group) with the default columns.
    const master = await reportRows({ scope: "SELECTED", selected_ids: [rmSlug], query: period });
    const keys = master.columns.map((column) => String(column.key));
    expect(keys).toContain("safety_stock");
    expect(keys).not.toContain("safety_stock_outlet");
    expect(keys).not.toContain("total_safety_stock");
    // Recommendation report and the legacy table export share this default list.
    expect(DEFAULT_RM_PLANNING_COLUMNS).toContain("safety_stock");
    expect(DEFAULT_RM_PLANNING_COLUMNS).not.toContain("safety_stock_outlet");
    expect(DEFAULT_RM_PLANNING_COLUMNS).not.toContain("total_safety_stock");
    const explicit = await reportRows({ scope: "SELECTED", selected_ids: [rmSlug], query: period, columns: ["rm_name", "safety_stock"] });
    expect(explicit.rows[0]).toMatchObject({ safety_stock: 18 });
    expect(explicit.rows[0]).not.toHaveProperty("total_safety_stock");
});

test("Outlet SS goes into every PERCENTAGE month of Forecast and reaches RM once, through the BOM month need (BR24)", async () => {
    const { mkdtemp, mkdir, writeFile, rm: remove } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const root = await mkdtemp(join(tmpdir(), "rm-outlet-safety-"));
    const previous = process.env.OUTLET_JSON_STORAGE_DIR;
    const { rmId, rmSlug } = await seedActivePlanningFixture();
    const outlet = await prisma.outlet.create({ data: { code: "RMPR-OUTLET", slug: "rmpr-outlet", name: "Planning outlet" } });
    await prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 50 } });
    try {
        await mkdir(join(root, "sales"));
        // Start Oct reads Sep weeks [10, 15, 12, 18] → sample SD 3.5 × Z80 = 2.95 → ROUND 3 for the outlet.
        await writeFile(join(root, "sales/2026-09.json"), JSON.stringify([10, 15, 12, 18].map((quantity, index) => ({
            outlet_code: outlet.code, product_code: `${FG_PREFIX}CORE`, date: `2026-09-${String(1 + index * 7).padStart(2, "0")}`, quantity,
        }))));
        process.env.OUTLET_JSON_STORAGE_DIR = root;
        const period = { start_month: 10, start_year: 2026, horizon: 2 };
        const recipes = await recipeService.list({ ...period, search: `${FG_PREFIX}CORE`, recipe_state: "with_recipe" });
        const calculation = recipes.items[0]!.calculation!;
        // FG: M1 100 + Toko 3 = 103, stock 150 leaves 47. M2 is PERCENTAGE too: 100 + Toko 3 = 103 − 47 = 56 (BR24).
        expect(calculation.forecast.map(month => month.amount.value)).toEqual([0, 56, 0, 0]);
        expect(calculation.safety_stock.value).toBe(9);
        expect(calculation.safety_source).toBe("FORECAST");
        // One Safety Stock line: the response holds no outlet line and no total.
        expect(calculation).not.toHaveProperty("safety_stock_outlet");
        expect(calculation).not.toHaveProperty("total_safety_stock");
        // Ingredient 2 × FG forecast: M2 112 (BR24).
        expect(calculation.ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([0, 112, 0, 0]);
        expect(calculation.ingredients[0]!.safety_stock.value).toBe(18);
        expect(calculation.ingredients[0]!).not.toHaveProperty("total_safety_stock");
        const recipeReportRequest: import("@erp/shared/forecast/recipe/recipe.schema").RequestFGRecipeTableReportDTO = { scope: "SELECTED", selected_ids: [recipes.items[0]!.fg_slug],
            columns: ["fg_code", "bom-safety-stock"],
            query: period };
        const recipeReport = await recipeService.reportRows(recipeReportRequest);
        expect(recipeReport.rows).toEqual([{ fg_code: recipes.items[0]!.fg_code, "bom-safety-stock": 9 }]);
        const recipeCsv = (await recipeService.reportCsv(recipeReportRequest)).toString("utf8");
        expect(recipeCsv.split(/\r?\n/)[1]).toBe(`${recipes.items[0]!.fg_code},9`);
        const material = await materialService.detail(rmSlug, { ...period, horizon: 4 });
        expect(material.safety_source).toBe("FORECAST");
        expect(material.totals.safety_stock.value).toBe(18);
        expect(material.totals).not.toHaveProperty("total_safety_stock");
        // Month need 112 + safety 18 (M2 has Toko, BR24). Stock 50 − 130 = −80.
        expect(material.total_requirement).toBe(130);
        expect(material.stock_gap).toBe(-80);
        const list = await withRmPlanningSnapshot(prisma, db => getForecastRm(db, { ...period, search: RM_PREFIX }));
        const detail = await withRmPlanningSnapshot(prisma, db => getForecastRmDetail(db, rmSlug, 10, 2026, 2));
        for (const row of [list.items[0]!, detail]) {
            expect(row.planning?.monthly.map(month => month.source_need)).toEqual([0, 112]);
            expect(row.planning?.safety_stock).toBe(18);
            expect(row).not.toHaveProperty("safety_stock_outlet");
            expect(row).not.toHaveProperty("total_safety_stock");
            expect(row.effective_safety_stock).toBe(18);
            expect(row.net_stock).toBe(32);
            // 112 + 18 − 50 = 80 (BR24: M2 need includes Toko).
            expect(row.recommendation_quantity).toBe(80);
        }
        const { reportRows } = await import("../../../modules/application/forecast/rm/rm-forecast.service.js");
        const report = await reportRows({ scope: "SELECTED", selected_ids: [rmSlug], columns: ["safety_stock", "recommendation"], query: period });
        expect(report.rows[0]).toEqual({ safety_stock: 18, recommendation: 80 });
        await setMode(false);
        await prisma.rMForecast.create({ data: {
            rm_id: rmId, month: 10, year: 2026, base_forecast: 100, final_forecast: 100,
            model_used: "LINEAR_REGRESSION", status: "DRAFT",
            forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
        } });
        const engine = await withRmPlanningSnapshot(prisma, db => getForecastRmDetail(db, rmSlug, 10, 2026, 2));
        expect(engine.planning?.source).toBe("RM_ENGINE");
        // RM_ENGINE does not read Forecast FG M1, so it gets no Safety Stock Toko and Gudang.
        expect(engine).not.toHaveProperty("safety_stock_outlet");
        expect(engine.effective_safety_stock).toBe(engine.planning?.safety_stock ?? 0);
        expect(engine.recommendation_quantity).toBe(Math.max(0, engine.total_need + engine.effective_safety_stock - 50 - engine.open_po_quantity));
    } finally {
        if (previous === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
        else process.env.OUTLET_JSON_STORAGE_DIR = previous;
        await prisma.outlet.delete({ where: { id: outlet.id } });
        await remove(root, { recursive: true, force: true });
    }
});

test("a 1-month Gudang window (Sales M−1 120) and Toko reach the BOM and RM in each PERCENTAGE month (fg-safety-stock BR3, BR24)", async () => {
    const { rmSlug } = await seedActivePlanningFixture();
    const previous = await readGudangColumns();
    const period = { start_month: 10, start_year: 2026, horizon: 2 };
    try {
        await pinGudang(20);
        const recipes = async () => (await recipeService.list({ ...period, search: `${FG_PREFIX}CORE`, recipe_state: "with_recipe" })).items[0]!.calculation!;
        // Sales M−1 (September) is 120, so Gudang = ROUND(120 × 20 ÷ 100) = 24. Both months are PERCENTAGE (BR24):
        // M1 100 + 24 − 150 leaves 26 of stock; M2 100 + 24 − 26 = 98.
        expect((await recipes()).forecast.map(month => month.amount.value)).toEqual([0, 98, 0, 0]);
        expect((await recipes()).ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([0, 196, 0, 0]);

        // M1 is now MODEL, so it gets no addition. M2 is still PERCENTAGE and gets 24 (BR24): 100 + 24 − 50 = 74.
        await prisma.forecast.updateMany({ where: { fg: { code: `${FG_PREFIX}CORE` }, month: 10, year: 2026 }, data: { model_used: "LINEAR_REGRESSION" } });
        expect((await recipes()).forecast.map(month => month.amount.value)).toEqual([0, 74, 0, 0]);
        expect((await recipes()).ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([0, 148, 0, 0]);
    } finally {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
    }
});

test("fg-safety-stock AC27: a PERCENTAGE M3 gets Toko 3 too: FG 0, 56, 103, RM need 0, 112, 206, Safety 18 (BR24, BR26)", async () => {
    const { mkdtemp, mkdir, writeFile, rm: remove } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const root = await mkdtemp(join(tmpdir(), "rm-outlet-percentage-"));
    const previous = process.env.OUTLET_JSON_STORAGE_DIR;
    const { rmSlug } = await seedActivePlanningFixture();
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { slug: `${FG_PREFIX}core`.toLowerCase() } });
    await prisma.forecast.create({ data: {
        fg_id: fg.id, month: 12, year: 2026,
        base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
        model_used: "PERCENTAGE", status: "DRAFT",
        forecast_for: monthDate(12, 2026), generated_in: monthDate(10, 2026),
    } });
    const outlet = await prisma.outlet.create({ data: { code: "RMPR-OUTLET-27", slug: "rmpr-outlet-27", name: "Planning outlet AC27" } });
    const period = { start_month: 10, start_year: 2026, horizon: 3 };
    try {
        await mkdir(join(root, "sales"));
        // Same Outlet Sales as the Oct test above: sample SD 3.5 × Z80 = 2.95 → Toko 3 in every PERCENTAGE month.
        await writeFile(join(root, "sales/2026-09.json"), JSON.stringify([10, 15, 12, 18].map((quantity, index) => ({
            outlet_code: outlet.code, product_code: `${FG_PREFIX}CORE`, date: `2026-09-${String(1 + index * 7).padStart(2, "0")}`, quantity,
        }))));
        process.env.OUTLET_JSON_STORAGE_DIR = root;
        const recipes = await recipeService.list({ ...period, search: `${FG_PREFIX}CORE`, recipe_state: "with_recipe" });
        const calculation = recipes.items[0]!.calculation!;
        // M1 103 leaves 47 of stock; M2 103 − 47 = 56; M3 keeps 103 (BR24). The recipe read has 4 columns; the 4th is 0.
        expect(calculation.forecast.map(month => month.amount.value)).toEqual([0, 56, 103, 0]);
        expect(calculation.ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([0, 112, 206, 0]);
        expect(calculation.safety_stock.value).toBe(9);
        const list = await withRmPlanningSnapshot(prisma, db => getForecastRm(db, { ...period, search: RM_PREFIX }));
        const detail = await withRmPlanningSnapshot(prisma, db => getForecastRmDetail(db, rmSlug, 10, 2026, 3));
        for (const row of [list.items[0]!, detail]) {
            expect(row.planning?.monthly.map(month => month.source_need)).toEqual([0, 112, 206]);
            expect(row.planning?.safety_stock).toBe(18);
        }
    } finally {
        if (previous === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
        else process.env.OUTLET_JSON_STORAGE_DIR = previous;
        await prisma.outlet.delete({ where: { id: outlet.id } });
        await remove(root, { recursive: true, force: true });
    }
});

test("percentage-settings AC11 (RM_ENGINE clause): an RM_ENGINE RM shows no change with Gudang 24 on; its planning equals the read with Gudang 0 (BR8, fg-safety-stock BR11)", async () => {
    const { rmId, rmSlug } = await seedActivePlanningFixture();
    await setMode(false);
    await prisma.rMForecast.createMany({
        data: [10, 11, 12].map((month) => ({
            rm_id: rmId, month, year: 2026, status: "DRAFT",
            base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
            forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
        })),
    });
    const previous = await readGudangColumns();
    try {
        // Sales M−1 (September) is 120, so Gudang = ROUND(120 × 20 ÷ 100) = 24.
        await pinGudang(20);
        const withGudang = await getForecastRmDetail(prisma, rmSlug, 10, 2026, 3);
        await pinGudang(0);
        const withoutGudang = await getForecastRmDetail(prisma, rmSlug, 10, 2026, 3);

        expect(withGudang.planning?.source).toBe("RM_ENGINE");
        expect(withGudang.planning?.monthly.map(month => month.source_need)).toEqual([100, 100, 100]);
        expect(withGudang.planning).toEqual(withoutGudang.planning);
        expect(withGudang.effective_safety_stock).toBe(withoutGudang.effective_safety_stock);
    } finally {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
    }
});

// percentage-settings (T10): Forecast RM, Recipe BOM, and materials read the Lainnya scope through the BOM projection (BR8).
test("AC8: Lainnya n 3 with a window of 4 months gives RM need 1,560, 2,560, 2,560, 2,000 on every BOM reader (BR8)", async () => {
    const { rmSlug, rmId } = await seedActivePlanningFixture();
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { slug: `${FG_PREFIX}core`.toLowerCase() } });
    const channel = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: `${CH_PREFIX}ACTUAL` } });
    await prisma.forecast.deleteMany({ where: { fg_id: fg.id } });
    await prisma.fGIssuance.deleteMany({ where: { fg_id: fg.id } });
    await prisma.forecast.createMany({ data: [[10, 2026], [11, 2026], [12, 2026], [1, 2027]].map(([month, year]) => ({
        fg_id: fg.id, month: month!, year: year!, base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
        model_used: "PERCENTAGE" as const, status: "DRAFT" as const, forecast_for: monthDate(month!, year!), generated_in: monthDate(10, 2026),
    })) });
    // Unequal issuance of Jun–Sep that averages 800: 500, 1,100, 700, 900. Sales M−1 alone (900) would give Gudang 180.
    await prisma.fGIssuance.createMany({ data: [[6, 500], [7, 1100], [8, 700], [9, 900]].map(([month, qty]) => ({ fg_id: fg.id, channel_id: channel.id, year: 2026, month: month!, qty: qty!, created_by: ACTOR })) });
    await prisma.fGStock.updateMany({ where: { fg_id: fg.id }, data: { qty: 500 } });
    await prisma.rMStock.create({ data: { rm_id: rmId, location_id: "RMPR-LOC", period_month: monthDate(10, 2026), qty: 100 } });
    // Toko 120 from a real Outlet Sales file of September 2026 (M−1 of the October anchor).
    const outletSales = await useOutletSales({ outletCode: "RMPR-TOKO", months: [{ year: 2026, month: 9 }] });
    const period = { start_month: 10, start_year: 2026, horizon: 4 };
    let previous: Awaited<ReturnType<typeof readGudangColumns>> | undefined;
    try {
        await outletSales.addProducts([fg.code]);
        previous = await readGudangColumns();
        // Gudang = 20 % of the mean of 4 months (800) = 160, Toko 120 at service level 80, addition 280 in M1–M3. Recipe 2 RM per FG.
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { ...gudangColumns(0), outlet_service_level: 80, warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: 4, warehouse_safety_others_application_months: 3 } });

        const fgList = await forecastService.get({ ...period, search: fg.code });
        expect([fgList.items[0]!.safety_stock_outlet, fgList.items[0]!.safety_stock_warehouse]).toEqual([120, 160]);
        expect(fgList.items[0]!.monthly_data.map(month => month.gross_forecast)).toEqual([1280, 1280, 1280, 1000]);
        const calculation = (await recipeService.list({ ...period, search: fg.code, recipe_state: "with_recipe" })).items[0]!.calculation!;
        expect(calculation.forecast.map(month => month.amount.value)).toEqual([780, 1280, 1280, 1000]);
        expect(calculation.ingredients[0]!.monthly.map(month => month.amount.value)).toEqual([1560, 2560, 2560, 2000]);
        expect((await materialService.detail(rmSlug, period)).totals.monthly.map(month => month.value)).toEqual([1560, 2560, 2560, 2000]);
        // The public service wrappers (`get`, `detail`) take their own snapshot: they carry the same wire values as the internal readers.
        const list = await rmForecastService.get({ ...period, search: RM_PREFIX });
        const detail = await rmForecastService.detail(rmSlug, 10, 2026, 4);
        // Need 1,560 + 2,560 + 2,560 + 2,000 = 8,680; safety 18 (FC Safety 9 × recipe 2); stock 100: Recommendation 8,680 + 18 − 100.
        for (const row of [list.items[0]!, detail]) {
            expect(row.planning?.monthly.map(month => month.source_need)).toEqual([1560, 2560, 2560, 2000]);
            expect(row.planning?.monthly.map(month => month.effective_need)).toEqual([1560, 2560, 2560, 2000]);
            expect(row.planning?.total_need).toBe(8680);
            expect(row.planning?.safety_stock).toBe(18);
            expect(row.recommendation_quantity).toBe(8598);
            expect(row.planning?.recommendation_quantity).toBe(8598);
        }

        // The RM report (print rows and CSV) and the export carry the same Total Need and Recommendation.
        // The columns come in request order: the four monthly needs of forecast-values, Total Need, then Recommendation.
        const request = { scope: "ALL" as const, query: { ...period, search: RM_PREFIX }, columns: ["forecast-values" as const, "total_need" as const, "recommendation" as const] };
        // Each period and aggregate pairs with its own key or header: a relabeled month with the same value fails (BR8, AC8).
        const expectedPrint = [
            { key: "forecast-values:2026:10", label: "FC Okt 2026", value: 1560 },
            { key: "forecast-values:2026:11", label: "FC Nov 2026", value: 2560 },
            { key: "forecast-values:2026:12", label: "FC Des 2026", value: 2560 },
            { key: "forecast-values:2027:1", label: "FC Jan 2027", value: 2000 },
            { key: "total_need", label: "Total Need", value: 8680 },
            { key: "recommendation", label: "Rekomendasi", value: 8598 },
        ];
        const printed = await rmForecastService.reportRows(request);
        expect(printed.columns.map(({ key, label }) => ({ key: String(key), label }))).toEqual(expectedPrint.map(({ key, label }) => ({ key, label })));
        expect(printed.rows[0]).toMatchObject(Object.fromEntries(expectedPrint.map(({ key, value }) => [key, value])));
        const csvRecord = (buffer: Buffer): Record<string, number> => {
            const record = parse(buffer.toString("utf8"), { columns: true, bom: true, skip_empty_lines: true })[0] as Record<string, string>;
            return Object.fromEntries(Object.entries(record).map(([header, value]) => [header, Number(value)]));
        };
        expect(csvRecord(await rmForecastService.reportCsv(request))).toEqual({
            "FC Okt 2026": 1560, "FC Nov 2026": 2560, "FC Des 2026": 2560, "FC Jan 2027": 2000, "Total Need": 8680, "Rekomendasi": 8598,
        });
        expect(csvRecord(await rmForecastService.exportCsv({ ...period, search: RM_PREFIX, export_mode: "table", export_columns: "forecast-values,total_need,recommendation" }))).toEqual({
            "NEED_10/2026": 1560, "NEED_11/2026": 2560, "NEED_12/2026": 2560, "NEED_1/2027": 2000, "TOTAL_NEED": 8680, "RECOMMENDATION": 8598,
        });
    } finally {
        // The Outlet Sales fixture is restored even when the settings restore fails.
        try {
            if (previous) await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
        } finally {
            await outletSales.restore();
        }
    }
});

/** Counts every call on the `forecastSetting` delegate of one database handle (the plan N5 budget: one settings read per request). */
const countSettingReads = <T extends object>(db: T): { db: T; reads: () => number } => {
    let reads = 0;
    const counted = new Proxy(db, {
        get(target, property): unknown {
            const value: unknown = Reflect.get(target, property, target);
            if (property === "forecastSetting") {
                return new Proxy(value as object, {
                    get(delegate, method): unknown {
                        const member: unknown = Reflect.get(delegate, method, delegate);
                        return typeof member === "function" ? (...args: unknown[]) => { reads += 1; return Reflect.apply(member, delegate, args); } : member;
                    },
                });
            }
            return typeof value === "function" ? value.bind(target) : value;
        },
    });
    return { db: counted, reads: () => reads };
};

test("one settings read per Forecast RM list, sorted list, and detail request (N5)", async () => {
    const { rmSlug } = await seedActivePlanningFixture();
    const previous = await readGudangColumns();
    const period = { start_month: 10, start_year: 2026, horizon: 2 };
    try {
        await pinGudang(20);
        const reads = async (run: (db: Parameters<typeof getForecastRm>[0]) => Promise<unknown>): Promise<number> => {
            let count = 0;
            await withRmPlanningSnapshot(prisma, async (db) => {
                const spy = countSettingReads(db);
                await run(spy.db);
                count = spy.reads();
            });
            return count;
        };

        expect(await reads((db) => getForecastRm(db, { ...period, search: RM_PREFIX }))).toBe(1);
        expect(await reads((db) => getForecastRm(db, { ...period, search: RM_PREFIX, sortBy: "need_produce", sortOrder: "desc" }))).toBe(1);
        expect(await reads((db) => getForecastRmDetail(db, rmSlug, 10, 2026, 2))).toBe(1);
    } finally {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
    }
});

test("D4: one settings read per RM report request, CSV rows and print rows alike (N5)", async () => {
    await seedActivePlanningFixture();
    const previous = await readGudangColumns();
    const period = { start_month: 10, start_year: 2026, horizon: 2 };
    try {
        await pinGudang(20);
        const reads = async (run: () => Promise<unknown>): Promise<number> => {
            let count = 0;
            const original = prisma.$transaction;
            const bound = prisma.$transaction.bind(prisma);
            // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
            Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof bound>[1]) =>
                bound((tx) => {
                    const spy = countSettingReads(tx);
                    return fn(spy.db).finally(() => { count += spy.reads(); });
                }, options));
            try {
                await run();
            } finally {
                prisma.$transaction = original;
            }
            return count;
        };
        const request = { scope: "ALL" as const, query: { ...period, search: RM_PREFIX } };

        expect(await reads(() => rmForecastService.reportRows(request))).toBe(1);
        expect(await reads(() => rmForecastService.reportCsv(request))).toBe(1);
    } finally {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
    }
});

test("D3: two sort batches rank a Top 6 FG and a Lainnya FG by their own scope and load rank, Toko, and settings once for both batches and the page (N5, D09)", async () => {
    const outletSales = await useOutletSales({ outletCode: "RMPR-TOKO-D3", months: [{ year: 2026, month: 9 }] });
    let previous: Awaited<ReturnType<typeof readGudangColumns>> | undefined;
    let groupId: string | undefined;
    const seed = async (channelId: number, suffix: string, base: number, salesSeptember: number, forecastGroupId?: string) => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}D3-${suffix}`, slug: `${RM_PREFIX}d3-${suffix}`.toLowerCase(), name: `RM D3 ${suffix}`, is_others: false } });
        const fg = await prisma.finishGood.create({ data: { code: `${FG_PREFIX}D3-${suffix}`, slug: `${FG_PREFIX}d3-${suffix}`.toLowerCase(), name: `FG D3 ${suffix}`, is_others: false, status: "ACTIVE", updated_by: ACTOR } });
        if (forecastGroupId) await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, forecast_group_id: forecastGroupId } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(1), use_size_calc: false } });
        for (const month of [10, 11]) {
            await prisma.forecast.create({ data: {
                fg_id: fg.id, month, year: 2026, base_forecast: new Prisma.Decimal(base), final_forecast: new Prisma.Decimal(base),
                model_used: "PERCENTAGE", status: "DRAFT", forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
            } });
        }
        if (salesSeptember > 0) await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channelId, year: 2026, month: 9, qty: salesSeptember, created_by: ACTOR } });
        return { rm, fg };
    };
    try {
        previous = await readGudangColumns();
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}D3`, name: "RM planning D3", created_by: ACTOR } });
        const group = await prisma.forecastGroup.create({ data: { name: `${RM_PREFIX}D3 group`, name_key: `${RM_PREFIX}d3-group` } });
        groupId = group.id;
        // Top 6 20 % and Lainnya 10 %, both with a window of 1 month and n 3; the service level 80 gives Toko 120.
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: {
            ...gudangColumns(20, 1, 3), outlet_service_level: 80,
            warehouse_safety_others_percentage: 10,
        } });
        // A (Top 6 group, Sales M−1 1,000, Toko 120): need 1,000 + 120 + 20 % × 1,000 = 1,320.
        // B (no group, Sales M−1 1,500, no Toko): need 1,150 + 10 % × 1,500 = 1,300.
        // Control C (no group, no Sales M−1, no Toko): need 1,200 whatever the scopes.
        // Expected order A 1,320, B 1,300, C 1,200. Each wrong reading changes it:
        // - no addition: C 1,200, B 1,150, A 1,000.
        // - A with the Lainnya scope (1,220) or B with the Top 6 scope (1,450): B, A, C or B first.
        // - Gudang missing from one scope only: A 1,120 gives B, C, A; B 1,150 gives A, C, B.
        const a = await seed(channel.id, "A", 1000, 1000, group.id);
        const b = await seed(channel.id, "B", 1150, 1500);
        const control = await seed(channel.id, "C", 1200, 0);
        // 998 filler RM on the recipe of one FG fill the sort to 1,001 candidates (the active mode lists RM with a BOM line):
        // the batches are the first 1,000 and the last one, in any order of the candidate query.
        // The filler FG has PERCENTAGE rows too, so a filler RM is a candidate for the addition context in both batches.
        await prisma.rawMaterial.createMany({ data: Array.from({ length: 998 }, (_, index) => ({
            barcode: `${RM_PREFIX}D3-F${index}`, slug: `${RM_PREFIX}d3-f${index}`.toLowerCase(), name: `RM D3 filler ${index}`, is_others: false,
        })) });
        const filler = await prisma.finishGood.create({ data: { code: `${FG_PREFIX}D3-FILL`, slug: `${FG_PREFIX}d3-fill`.toLowerCase(), name: "FG D3 filler", is_others: false, status: "ACTIVE", updated_by: ACTOR } });
        for (const month of [10, 11]) {
            await prisma.forecast.create({ data: {
                fg_id: filler.id, month, year: 2026, base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
                model_used: "PERCENTAGE", status: "DRAFT", forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
            } });
        }
        await prisma.fGRecipe.create({ data: { fg_id: filler.id, updated_by: ACTOR } });
        const fillerRms = await prisma.rawMaterial.findMany({ where: { slug: { startsWith: `${RM_PREFIX}d3-f`.toLowerCase() } }, select: { id: true } });
        await prisma.fGRecipeItem.createMany({ data: fillerRms.map((rm) => ({ fg_id: filler.id, rm_id: rm.id, quantity: new Prisma.Decimal(1), use_size_calc: false })) });
        await outletSales.addProducts([a.fg.code]);
        const query = { start_month: 10, start_year: 2026, horizon: 2, search: `${RM_PREFIX}D3-`, sortBy: "need_produce" as const, sortOrder: "desc" as const, take: 1 };

        const counts = { rank_queries: 0, outlet_lookups: 0, settings_reads: 0 };
        // The sort reads overrides by one month (`where.month`); the page reads them by a list of periods (`where.OR`).
        const sortOverrideBatches: number[] = [];
        const pageOverrideReads: number[] = [];
        const counting = <T extends object>(delegate: T, family: keyof typeof counts, methods: readonly string[]): T => new Proxy(delegate, {
            get(target, property): unknown {
                const value: unknown = Reflect.get(target, property, target);
                if (typeof property !== "string" || !methods.includes(property) || typeof value !== "function") return value;
                return (...args: unknown[]) => { counts[family] += 1; return Reflect.apply(value, target, args); };
            },
        });
        const read = (page: number) => withRmPlanningSnapshot(prisma, (db) => {
            const probe = new Proxy(db, {
                get(target, property): unknown {
                    const value: unknown = Reflect.get(target, property, target);
                    if (property === "outlet") return counting(value as object, "outlet_lookups", ["findMany"]);
                    if (property === "rMNeedOverride") {
                        return new Proxy(value as object, {
                            get(delegate, method): unknown {
                                const member: unknown = Reflect.get(delegate, method, delegate);
                                if (method !== "findMany" || typeof member !== "function") return member;
                                return (...args: unknown[]) => {
                                    const where = (args[0] as { where?: { rm_id?: { in?: unknown }; month?: unknown; OR?: unknown } } | undefined)?.where;
                                    const ids: unknown = where?.rm_id?.in;
                                    if (Array.isArray(ids)) (where?.month !== undefined ? sortOverrideBatches : pageOverrideReads).push(ids.length);
                                    return Reflect.apply(member, delegate, args);
                                };
                            },
                        });
                    }
                    if (property === "forecastSetting") return counting(value as object, "settings_reads", ["findUnique", "findUniqueOrThrow", "findFirst", "findMany"]);
                    if (property !== "$queryRaw" || typeof value !== "function") return typeof value === "function" ? value.bind(target) : value;
                    return (...args: unknown[]) => {
                        if (Array.isArray(args[0]) && args[0].join("").includes('"ranked"')) counts.rank_queries += 1;
                        return Reflect.apply(value, target, args);
                    };
                },
            });
            return getForecastRm(probe, { ...query, page });
        });

        const first = await read(1);
        expect(first.total).toBe(1001);
        // Two sort batches: the override read of the sort runs for 1,000 candidates and then for the last one.
        expect(sortOverrideBatches).toEqual([1000, 1]);
        // The page of one RM has its own override read, apart from the sort.
        expect(pageOverrideReads).toEqual([1]);
        expect(first.items.map((row) => row.rm_slug)).toEqual([a.rm.slug]);
        expect(first.items[0]?.planning?.monthly[0]?.source_need).toBe(1320);
        // One rank query, one Outlet lookup, and one settings read serve both sort batches and the page projection.
        expect(counts).toEqual({ rank_queries: 1, outlet_lookups: 1, settings_reads: 1 });

        // The sort order A 1,320, B 1,300, control 1,200 follows the scope of each FG (C1).
        const second = await read(2);
        expect(second.items.map((row) => row.rm_slug)).toEqual([b.rm.slug]);
        expect(second.items[0]?.planning?.monthly[0]?.source_need).toBe(1300);
        const third = await read(3);
        expect(third.items.map((row) => row.rm_slug)).toEqual([control.rm.slug]);
        expect(third.items[0]?.planning?.monthly[0]?.source_need).toBe(1200);
    } finally {
        // The Outlet Sales fixture is restored even when an earlier cleanup step fails.
        try {
            if (previous) await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
            await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: `${FG_PREFIX}D3-` } } } });
            if (groupId) await prisma.forecastGroup.deleteMany({ where: { id: groupId } });
            // The recipe of the filler FG restricts its RM: remove the FG first.
            await prisma.finishGood.deleteMany({ where: { code: `${FG_PREFIX}D3-FILL` } });
            await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: `${RM_PREFIX}d3-f`.toLowerCase() } } });
        } finally {
            await outletSales.restore();
        }
    }
});

// rm-model-safety (T7): the RM wire values of GET /forecast/rm for the README acceptance criteria.
// Common data: FG X, period 11/2026, M1 row LINEAR_REGRESSION and the first month of its run, Base M1 200,
// Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10, stored Final M1 300, M2 90, M3 95, M4 95, FG
// opening stock 0. RM R uses 2 per FG X and no other FG; Stok fisik of RM R 1,000. "Before T6" names the
// value before commit 8f48a95c6, when a Model M1 row kept S inside M1 and its safety line was 0.
describe("GET /forecast/rm — Model safety line (rm-model-safety)", () => {
    const NOV = { month: 11, year: 2026 };
    const NOV_QUERY = { start_month: 11, start_year: 2026, horizon: 4 };
    const LATER_MONTHS = [{ month: 12, year: 2026 }, { month: 1, year: 2027 }, { month: 2, year: 2027 }];

    type ModelFgInput = {
        base: string;
        final: string;
        actionable: boolean;
        manualRatio?: string;
        later?: number[];
        safety?: { quantity: string; ratio: string; additional: string } | null;
        fgStock?: number;
        recipe?: string;
        rmStock?: number;
    };

    const COMMON: ModelFgInput = {
        base: "200",
        final: "300",
        actionable: true,
        manualRatio: "10",
        later: [90, 95, 95],
        safety: { quantity: "70", ratio: "35", additional: "5" },
        recipe: "2",
        rmStock: 1000,
    };

    async function seedModelFg(suffix: string, input: ModelFgInput): Promise<{ rmCode: string; rmSlug: string; rmId: string; fgId: string }> {
        const rmCode = `${RM_PREFIX}MS-${suffix}`;
        const rm = await prisma.rawMaterial.create({
            data: { barcode: rmCode, slug: rmCode.toLowerCase(), name: `RM model safety ${suffix}`, is_others: false },
        });
        const fg = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}MS-${suffix}`, slug: `${FG_PREFIX}ms-${suffix}`.toLowerCase(), name: `FG model safety ${suffix}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({
            data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(input.recipe ?? "1"), use_size_calc: false },
        });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, ...NOV,
                base_forecast: new Prisma.Decimal(input.base),
                final_forecast: new Prisma.Decimal(input.final),
                additional_ratio: new Prisma.Decimal(input.manualRatio ?? "0"),
                model_used: "LINEAR_REGRESSION", is_actionable: input.actionable, status: "DRAFT",
                forecast_for: monthDate(NOV.month, NOV.year), generated_in: monthDate(NOV.month, NOV.year),
            },
        });
        for (const [index, final] of (input.later ?? []).entries()) {
            const period = LATER_MONTHS[index]!;
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, ...period,
                    base_forecast: new Prisma.Decimal(final), final_forecast: new Prisma.Decimal(final),
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(period.month, period.year), generated_in: monthDate(NOV.month, NOV.year),
                },
            });
        }
        if (input.safety) {
            await prisma.fGSafetyStock.create({
                data: {
                    fg_id: fg.id, ...NOV, mean_absolute_error: 0, z_value_used: 1.65,
                    safety_stock_quantity: new Prisma.Decimal(input.safety.quantity),
                    safety_stock_ratio: new Prisma.Decimal(input.safety.ratio),
                    additional_ratio: new Prisma.Decimal(input.safety.additional),
                },
            });
        }
        if (input.fgStock) {
            await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMPR-LOC", period_month: monthDate(NOV.month, NOV.year), qty: input.fgStock } });
        }
        if (input.rmStock) {
            await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: "RMPR-LOC", period_month: monthDate(NOV.month, NOV.year), qty: input.rmStock } });
        }
        return { rmCode, rmSlug: rm.slug, rmId: rm.id, fgId: fg.id };
    }

    const readRm = async (rmCode: string): Promise<ResponseForecastRmDTO> => {
        const list = await getForecastRm(prisma, { ...NOV_QUERY, search: rmCode });
        expect(list.items).toHaveLength(1);
        return list.items[0]!;
    };

    /** The RM wire values the acceptance criteria name: `planning.monthly[].source_need` and `planning.safety_stock`. */
    const needAndSafety = (row: ResponseForecastRmDTO) => ({
        source: row.planning?.source,
        need: row.planning?.monthly.map((month) => month.source_need),
        safety: row.planning?.safety_stock,
    });

    test("AC1: RM R need 440, 180, 190, 190 and Safety Stock 160 on the list and the detail (before T6: 600, 180, 190, 190 and 0)", async () => {
        const { rmCode, rmSlug } = await seedModelFg("AC1", COMMON);

        const row = await readRm(rmCode);
        const detail = await getForecastRmDetail(prisma, rmSlug, NOV.month, NOV.year, 4);

        for (const item of [row, detail]) {
            expect(needAndSafety(item)).toEqual({ source: "FG_BOM", need: [440, 180, 190, 190], safety: 160 });
        }
    });

    test("AC2: RM R Net Stock 840, current_stock 1,000, Total Demand 1,160, need_produce 440 (before T6: Net Stock 1,000, Total Demand 1,160, need_produce 600)", async () => {
        const { rmCode, rmSlug } = await seedModelFg("AC2", COMMON);

        const row = await readRm(rmCode);
        const detail = await getForecastRmDetail(prisma, rmSlug, NOV.month, NOV.year, 4);

        for (const item of [row, detail]) {
            expect(item).toMatchObject({ net_stock: 840, current_stock: 1000, total_demand: 1160, need_produce: 440, effective_safety_stock: 160 });
        }
    });

    test("AC3: a planner Final M1 of 400 gives RM R need M1 640 and Safety Stock 160 (before T6: 800 and 0)", async () => {
        const { rmCode } = await seedModelFg("AC3", { ...COMMON, final: "400" });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [640, 180, 190, 190], safety: 160 });
    });

    test.each([
        { final: "50", before: "need M1 100, Safety Stock 0, sum 660" },
        { final: "0", before: "need M1 0, Safety Stock 0, sum 560" },
    ])("AC4: a planner Final M1 of $final gives RM R need M1 0, Safety Stock 160, sum 720 (before T6: $before)", async ({ final }) => {
        const { rmCode } = await seedModelFg(`AC4-${final}`, { ...COMMON, final });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [0, 180, 190, 190], safety: 160 });
        expect(row.total_demand).toBe(720);
    });

    test("AC6: an M1 row outside the first month of its run gives RM R need M1 300 and Safety Stock 140 from Safety FC 70 (before T6: 300 and 0)", async () => {
        // The run started 10/2026, so the 11/2026 row is not actionable: S = 0 and the line is ROUND(Safety FC).
        const { rmCode } = await seedModelFg("AC6", {
            base: "150", final: "150", actionable: false, manualRatio: "0",
            safety: { quantity: "70", ratio: "35", additional: "0" }, recipe: "2",
        });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [300, 0, 0, 0], safety: 140 });
    });

    test("AC7: FG opening stock 1,000 covers every month; RM need 0 in every month and Safety Stock 70 (before T6: need 0 and Safety Stock 0)", async () => {
        // S = 200 × 35 ÷ 100 = 70 on the first month; the Safety FC 50 is not read (BR4).
        const { rmCode } = await seedModelFg("AC7", {
            base: "200", final: "270", actionable: true, manualRatio: "0", later: [100, 100, 100],
            safety: { quantity: "50", ratio: "35", additional: "0" }, fgStock: 1000, recipe: "1",
        });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [0, 0, 0, 0], safety: 70 });
    });

    test.each([
        { manual: "-50", final: "170" },
        { manual: "-100", final: "70" },
    ])("AC8: % manual $manual gives S = 0: RM need M1 $final and Safety Stock 0, unchanged (before T6: the same)", async ({ manual, final }) => {
        const { rmCode } = await seedModelFg(`AC8${manual}`, {
            base: "200", final, actionable: true, manualRatio: "0",
            safety: { quantity: "70", ratio: "35", additional: manual }, recipe: "1",
        });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [Number(final), 0, 0, 0], safety: 0 });
    });

    test("AC9 d: the global method PERCENTAGE keeps the AC1 values; the M1 row model decides (before T6: 600, 180, 190, 190 and 0)", async () => {
        const { rmCode } = await seedModelFg("AC9D", COMMON);
        const previous = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: FORECAST_SETTING_ID }, select: { forecast_method: true } });
        try {
            await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { forecast_method: "PERCENTAGE" } });

            const row = await readRm(rmCode);

            expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [440, 180, 190, 190], safety: 160 });
        } finally {
            await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
        }
    });

    test("AC10 b: FG Forecast inactive reads RM R in RM_ENGINE: need 100 per month from its RM forecast and Safety Stock 1,450 from the recipe average (before T6: the same)", async () => {
        const { rmCode, rmId, fgId } = await seedModelFg("AC10B", COMMON);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}AC10B`, name: "Model safety actual", created_by: ACTOR } });
        await prisma.fGIssuance.createMany({
            data: [650, 700, 750, 800].map((qty, index) => ({ fg_id: fgId, channel_id: channel.id, year: 2026, month: 7 + index, qty, created_by: ACTOR })),
        });
        await prisma.rMForecast.createMany({
            data: [NOV, ...LATER_MONTHS].map((period) => ({
                rm_id: rmId, ...period, status: "DRAFT" as const,
                base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
                forecast_for: monthDate(period.month, period.year), generated_in: monthDate(NOV.month, NOV.year),
            })),
        });
        const previous = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: FORECAST_SETTING_ID }, select: { safety_window_months: true } });
        try {
            await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { safety_window_months: 4 } });
            await setMode(false);

            const row = await readRm(rmCode);

            // Recipe average: (650 + 700 + 750 + 800) × 2 ÷ 4 = 1,450. The Model safety line 80 × 2 = 160 does not apply.
            expect(needAndSafety(row)).toEqual({ source: "RM_ENGINE", need: [100, 100, 100, 100], safety: 1450 });
        } finally {
            await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
        }
    });

    test("AC14: FG opening stock 250 gives RM R need 0, 120, 190, 190 and Safety Stock 160, sum 660 (before T6: 100, 180, 190, 190 and 0, sum 660)", async () => {
        const { rmCode } = await seedModelFg("AC14", { ...COMMON, fgStock: 250 });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [0, 120, 190, 190], safety: 160 });
        expect(row.total_demand).toBe(660);
    });

    test("AC17 a: S = 0.5 gives RM need M1 ROUND(9.5) = 10 and Safety Stock ROUND(0.5) = 1, sum 11 (before T6: 10 and 0, sum 10)", async () => {
        const { rmCode } = await seedModelFg("AC17A", {
            base: "10", final: "10", actionable: true, manualRatio: "0",
            safety: { quantity: "3", ratio: "5", additional: "0" }, recipe: "1",
        });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [10, 0, 0, 0], safety: 1 });
        expect(row.total_demand).toBe(11);
    });

    test("AC18 c: without an fg_safety_stocks row RM R keeps need M1 600 and Safety Stock 0 (before T6: the same)", async () => {
        const { rmCode } = await seedModelFg("AC18C", { ...COMMON, safety: null });

        const row = await readRm(rmCode);

        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [600, 180, 190, 190], safety: 0 });
    });

    // CODE review be r1 BB1: S needs more than the default 20 significant digits of Prisma.Decimal (D07).
    test("BB1: S = 6,253,696,628,994,647.99 × 144.03 ÷ 100 = 9,007,199,254,740,991.499997 gives RM R Safety Stock 9,007,199,254,740,991 on the list and the detail, not 400 (BR2, BR4, BR11)", async () => {
        // With 20 digits S becomes …991.5, the half-up line …992 is above the bound, and the read answers 400.
        const { rmCode, rmSlug } = await seedModelFg("BB1", {
            base: "6253696628994647.99", final: "1", actionable: true,
            safety: { quantity: "1", ratio: "35", additional: "109.03" }, recipe: "1",
        });

        const row = await readRm(rmCode);
        const detail = await getForecastRmDetail(prisma, rmSlug, NOV.month, NOV.year, 4);

        for (const item of [row, detail]) {
            expect(needAndSafety(item)).toEqual({ source: "FG_BOM", need: [0, 0, 0, 0], safety: 9007199254740991 });
        }
    });

    // CODE review be r1 BA2: the BOM product keeps every digit until the floor of each line.
    test("BA2: a later-month Model M1 with Safety FC 8,000,000,000,000,001 and recipe 0.999999 gives RM R Safety Stock 7,999,992,000,000,000 (BR4, BR6)", async () => {
        // 8,000,000,000,000,001 × 0.999999 = 7,999,992,000,000,000.999999; 20 digits round it to …001 before the floor.
        const { rmCode } = await seedModelFg("BA2", {
            base: "10", final: "10", actionable: false,
            safety: { quantity: "8000000000000001", ratio: "35", additional: "0" }, recipe: "0.999999",
        });

        const row = await readRm(rmCode);

        // Need M1: FLOOR(10 × 0.999999) = 9.
        expect(needAndSafety(row)).toEqual({ source: "FG_BOM", need: [9, 0, 0, 0], safety: 7999992000000000 });
    });
});

test("Recommendation Sementara: temporary_view reaches the list, the detail, and the print report (no Gudang, Top 6 safety + 100)", async () => {
    const { rmSlug } = await seedActivePlanningFixture();
    const previous = await readGudangColumns();
    const group = await prisma.forecastGroup.create({ data: { name: `${RM_PREFIX}TMP group`, name_key: `${RM_PREFIX}tmp-group` } });
    const period = { start_month: 10, start_year: 2026, horizon: 2, search: `${RM_PREFIX}CORE` };
    try {
        await pinGudang(20);
        // The only group with Sales M−1 (120) has rank 1. %Safety 10 with avg 90 stores Safety FC 9; + 100 gives 9 + 90 = 99.
        await prisma.finishGoodForecastParam.updateMany({ where: { fg: { code: `${FG_PREFIX}CORE` } }, data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" } });
        await prisma.fGSafetyStock.updateMany({ where: { fg: { code: `${FG_PREFIX}CORE` } }, data: { avg_forecast: 90 } });

        const plain = (await rmForecastService.get(period)).items[0]!;
        const temporary = (await rmForecastService.get({ ...period, temporary_view: true })).items[0]!;
        const detail = await rmForecastService.detail(rmSlug, 10, 2026, 2, true);
        const report = await rmForecastService.reportRows({ scope: "ALL", query: { ...period, temporary_view: true }, columns: ["rm_code", "safety_stock"] });

        // Safety × recipe 2: stored 9 → 18; Sementara 99 → 198.
        expect(plain.effective_safety_stock).toBe(18);
        expect(temporary.effective_safety_stock).toBe(198);
        expect(detail.effective_safety_stock).toBe(198);
        expect(JSON.stringify(report.rows)).toContain("198");
        // Gudang 24 per FG month leaves the need: M1 100 + 24 − 150 → 0 and M2 100 + 24 − 26 = 98, against 0 and 50 without it.
        expect(plain.monthly_data.map((month) => month.final_forecast)).toEqual([0, 196]);
        expect(temporary.monthly_data.map((month) => month.final_forecast)).toEqual([0, 100]);
    } finally {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: previous });
        await prisma.finishGoodForecastParam.updateMany({ where: { forecast_group_id: group.id }, data: { forecast_group_id: null } });
        await prisma.forecastGroup.delete({ where: { id: group.id } });
    }
});
