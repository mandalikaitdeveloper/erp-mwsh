import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    buildRmPlanningTableCsv,
    getRmPlanningReport,
} from "../../../modules/application/forecast/rm/internal/rm-planning.report.shared.js";

const ACTOR = "rm-planning-report@test.local";
const RM_PREFIX = "RMRP-";
const FG_PREFIX = "RMRPFG-";
const ANCHOR = { month: 10, year: 2026 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

const FORECAST_SETTING_ID = 1;
let previousFgForecastActive: boolean | null = null;
beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
    await prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: false },
        update: { fg_forecast_active: false },
    });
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
    // FG first: a recipe line restricts the delete of its RM.
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function seedRm(suffix: string, name = `RM ${suffix}`) {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name, is_others: false },
    });
    await prisma.rMForecast.createMany({
        data: [10, 11].map((month) => ({
            rm_id: rm.id, month, year: 2026, status: "DRAFT",
            base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
            forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
        })),
    });
    return rm;
}

describe("getRmPlanningReport", () => {
    test("no selection returns the full filtered dataset across pages", async () => {
        await seedRm("A");
        await seedRm("B");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 });
        expect(rows.map((row) => row.rm_slug).sort()).toEqual([`${RM_PREFIX}a`.toLowerCase(), `${RM_PREFIX}b`.toLowerCase()]);
    });

    test("explicit selection returns only those slugs; stale selection is rejected", async () => {
        await seedRm("SEL-A");
        await seedRm("SEL-B");
        const rows = await getRmPlanningReport(prisma, {
            search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2,
            selected_rm_slugs: `${RM_PREFIX}sel-a`.toLowerCase(),
        });
        expect(rows.map((row) => row.rm_slug)).toEqual([`${RM_PREFIX}sel-a`.toLowerCase()]);

        await expect(
            getRmPlanningReport(prisma, {
                search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year,
                selected_rm_slugs: "rm-tidak-ada",
            }),
        ).rejects.toThrow();
    });

    test("reads effective planning values (override, two-month, safety) from the backend", async () => {
        const rm = await seedRm("PLAN");
        await prisma.rMNeedOverride.create({
            data: { rm_id: rm.id, month: 11, year: 2026, quantity: new Prisma.Decimal(0), created_by: ACTOR },
        });
        const [row] = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 });
        expect(row).toBeDefined();
        expect(row!.planning?.source).toBe("RM_ENGINE");
        expect(row!.planning?.monthly.map((month) => month.effective_need)).toEqual([100, 0]);
        expect(row!.planning?.monthly[1]!.override_need).toBe(0);
        expect(row!.planning?.total_need).toBe(100);
        expect(row!.planning?.total_need_two_months).toBe(100);
    });
});

describe("buildRmPlanningTableCsv", () => {
    test("exports the per-period recommendation correction without changing the recommendation", async () => {
        const rm = await seedRm("CORRECTION");
        await prisma.rMRecommendationCorrection.create({
            data: { rm_id: rm.id, month: ANCHOR.month, year: ANCHOR.year, quantity: 321, reason: "Reviewed", created_by: ACTOR },
        });
        const rows = await getRmPlanningReport(prisma, {
            search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2,
        });
        const row = rows.find((item) => item.rm_slug === rm.slug);
        expect(row?.recommendation_correction?.quantity).toBe(321);
        const csv = buildRmPlanningTableCsv(rows, ["recommendation", "recommendation_correction"]).toString("utf8");
        expect(csv).toContain("RECOMMENDATION,RECOMMENDATION_CORRECTION");
        expect(csv.split("\r\n").find((line) => line.includes(",321"))).toBeDefined();
    });

    test("uses table safety and available stock rather than legacy raw values", async () => {
        await seedRm("PARITY");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: 10, start_year: 2026 });
        const source = rows[0]!;
        const row = { ...source, current_stock: 100, open_po_quantity: 20, available_stock: 90,
            effective_safety_stock: 37, recipe_safety_stock_avg: 5,
            ...(source.planning ? { planning: { ...source.planning, safety_stock: 30 } } : {}),
        };
        const csv = buildRmPlanningTableCsv([row], ["current_stock_open_po", "recipe_safety_stock_avg"]).toString("utf8");
        expect(csv.split("\r\n")[1]).toBe("90,30");
    });

    test("README handover-to-fg AC8: the CSV column IN_QC carries the stock in QC with 2 decimals", async () => {
        await seedRm("INQC");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: 10, start_year: 2026 });
        const row = { ...rows[0]!, current_stock: 100, in_qc_quantity: 10.25 };
        const csv = buildRmPlanningTableCsv([row], ["current_stock", "in_qc"]).toString("utf8");
        expect(csv.split("\r\n").slice(0, 2)).toEqual(["\uFEFFCURRENT_STOCK,IN_QC", "100,10.25"]);
    });

    test("expands historical PO union and requested horizon even with an empty first row", async () => {
        await seedRm("PO");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: 12, start_year: 2026 });
        const first = { ...rows[0]!, open_po_monthly: [] };
        const second = { ...rows[0]!, open_po_monthly: [
            { month: 11, year: 2026, quantity: 7 },
            { month: 1, year: 2027, quantity: 20 },
            { month: 3, year: 2027, quantity: 99 },
        ] };
        const csv = buildRmPlanningTableCsv([first, second], ["open_po_monthly"], { start_month: 12, start_year: 2026, po_months: 2 }).toString("utf8");
        expect(csv.split("\r\n")).toEqual([
            "\uFEFFOPEN_PO_11/2026,OPEN_PO_12/2026,OPEN_PO_1/2027", "0,0,0", "7,0,20", "",
        ]);
        const empty = buildRmPlanningTableCsv([], ["open_po_monthly"], { start_month: 12, start_year: 2026, po_months: 2 }).toString("utf8");
        expect(empty).toBe("\uFEFFOPEN_PO_12/2026,OPEN_PO_1/2027\r\n");
    });
    test("emits ordered headers with month expansion for forecast values", async () => {
        await seedRm("CSV");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 });
        const csv = buildRmPlanningTableCsv(rows, ["rm_name", "forecast-values", "total_need"]).toString("utf8");
        const [header] = csv.split("\r\n");
        expect(header).toBe("\uFEFFRM_NAME,NEED_10/2026,NEED_11/2026,TOTAL_NEED");
    });

    test("guards formula-injection text while numeric cells stay numbers", async () => {
        const rm = await seedRm("INJECT", "=CMD()");
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 });
        expect(rows).toHaveLength(1);
        const csv = buildRmPlanningTableCsv(rows, ["rm_name", "current_stock"]).toString("utf8");
        const [header, line] = csv.split("\r\n");
        expect(header).toBe("\uFEFFRM_NAME,CURRENT_STOCK");
        expect(line!.startsWith("'=CMD()")).toBe(true);
        expect(line).toMatch(/,'?0$/);
        void rm;
    });

    test("rm-notes AC9, AB6: the NOTE column carries the read-month note, formula-guarded; no note is empty", async () => {
        const noted = await seedRm("NOTE-A");
        await seedRm("NOTE-B");
        await prisma.rmPlanningNote.create({
            data: { rm_id: noted.id, month: ANCHOR.month, year: ANCHOR.year, note: "=HYPERLINK(\"x\")", created_by: ACTOR, updated_by: ACTOR },
        });
        const rows = await getRmPlanningReport(prisma, { search: `${RM_PREFIX}NOTE`, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, sortBy: "code", sortOrder: "asc" });

        const csv = buildRmPlanningTableCsv(rows, ["rm_code", "note"]).toString("utf8");

        const [header, first, second] = csv.split("\r\n");
        expect(header).toBe("\uFEFFRM_CODE,NOTE");
        expect(first).toBe(`${RM_PREFIX}NOTE-A,"'=HYPERLINK(""x"")"`);
        expect(second).toBe(`${RM_PREFIX}NOTE-B,`);
    });

    test("escapes commas and quotes in untrusted text", async () => {
        await seedRm("ESC", `RM "quoted", name`);
        const rows = await getRmPlanningReport(prisma, { search: RM_PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 });
        const csv = buildRmPlanningTableCsv(rows, ["rm_name"]).toString("utf8");
        const [, line] = csv.split("\r\n");
        expect(line).toBe(`"RM ""quoted"", name"`);
    });
});

// rm-model-safety (T9): the planning report and the table CSV read the Model safety line. Common data: FG X,
// period 11/2026, M1 row LINEAR_REGRESSION and the first month of its run, Base M1 200, Safety FC 70, % sistem 35,
// % manual 5, Manual Ratio 10, stored Final M1 300, M2 90, M3 95, M4 95, FG opening stock 0. RM R uses 2 per FG X;
// Stok fisik of RM R 1,000. RM S (AC19 a) uses 2 per FG S: a Model M1 row with Final 250 and no fg_safety_stocks
// row, so S = 0 and its need 500 is the same before and after T6. "Before T6" names the value before commit
// 8f48a95c6, when a Model M1 row kept S inside M1 and its safety line was 0.
describe("rm-model-safety: planning report and table CSV (AC1, AC2, AC19 a)", () => {
    const NOV = { month: 11, year: 2026 };
    const LATER_MONTHS = [{ month: 12, year: 2026 }, { month: 1, year: 2027 }, { month: 2, year: 2027 }];
    const QUERY = { search: `${RM_PREFIX}MS-`, start_month: NOV.month, start_year: NOV.year, horizon: 4 };
    const RM_R = `${RM_PREFIX}MS-R`;
    const RM_S = `${RM_PREFIX}MS-S`;

    beforeEach(async () => {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { fg_forecast_active: true } });
    });
    afterEach(async () => {
        await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { fg_forecast_active: false } });
    });

    async function seedModelRm(rmCode: string, input: { final: string; safety: boolean; later: number[]; rmStock: number }) {
        const rm = await prisma.rawMaterial.create({
            data: { barcode: rmCode, slug: rmCode.toLowerCase(), name: `RM model safety ${rmCode}`, is_others: false },
        });
        const fgCode = `${FG_PREFIX}${rmCode}`;
        const fg = await prisma.finishGood.create({
            data: { code: fgCode, slug: fgCode.toLowerCase(), name: `FG model safety ${rmCode}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(2), use_size_calc: false } });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, ...NOV, base_forecast: new Prisma.Decimal(200), final_forecast: new Prisma.Decimal(input.final),
                additional_ratio: new Prisma.Decimal(10), model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT",
                forecast_for: monthDate(NOV.month, NOV.year), generated_in: monthDate(NOV.month, NOV.year),
            },
        });
        for (const [index, final] of input.later.entries()) {
            const period = LATER_MONTHS[index]!;
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, ...period, base_forecast: new Prisma.Decimal(final), final_forecast: new Prisma.Decimal(final),
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(period.month, period.year), generated_in: monthDate(NOV.month, NOV.year),
                },
            });
        }
        if (input.safety) {
            await prisma.fGSafetyStock.create({
                data: {
                    fg_id: fg.id, ...NOV, mean_absolute_error: 0, z_value_used: 1.65,
                    safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(5),
                },
            });
        }
        await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: "RMRP-LOC", period_month: monthDate(NOV.month, NOV.year), qty: input.rmStock } });
        return rm;
    }

    const seedCommon = () => seedModelRm(RM_R, { final: "300", safety: true, later: [90, 95, 95], rmStock: 1000 });
    const seedRmS = () => seedModelRm(RM_S, { final: "250", safety: false, later: [], rmStock: 0 });

    test("AC19 a: the planning report gives RM R need 440, 180, 190, 190, Safety Stock 160, Net Stock 840, Total Demand 1,160, need_produce 440 (before T6: 600, 180, 190, 190, 0, 1,000, 1,160, 600)", async () => {
        const rm = await seedCommon();

        const rows = await getRmPlanningReport(prisma, QUERY);

        const row = rows.find((item) => item.rm_slug === rm.slug);
        expect(row?.planning?.source).toBe("FG_BOM");
        expect(row?.planning?.monthly.map((month) => month.source_need)).toEqual([440, 180, 190, 190]);
        expect(row?.planning?.safety_stock).toBe(160);
        expect(row).toMatchObject({ net_stock: 840, current_stock: 1000, total_demand: 1160, need_produce: 440 });
    });

    test("AC19 a: sortBy=need_produce with sortOrder=desc lists RM S (fixed need 500) before RM R (440) in the planning report (before T6: RM R 600 came first)", async () => {
        await seedCommon();
        await seedRmS();

        const rows = await getRmPlanningReport(prisma, { ...QUERY, sortBy: "need_produce", sortOrder: "desc" });

        expect(rows.map((row) => [row.rm_code, row.need_produce])).toEqual([[RM_S, 500], [RM_R, 440]]);
    });

    test("AC1, AC2: the table CSV gives RM R NEED 440, 180, 190, 190, SAFETY_STOCK 160, and NET_STOCK 840 (before T6: 600, 180, 190, 190, 0, and 1,000)", async () => {
        await seedCommon();
        const rows = await getRmPlanningReport(prisma, { ...QUERY, search: RM_R });

        const csv = buildRmPlanningTableCsv(rows, ["rm_code", "forecast-values", "safety_stock", "net_stock"], QUERY).toString("utf8");

        expect(csv.split("\r\n")).toEqual([
            "﻿RM_CODE,NEED_11/2026,NEED_12/2026,NEED_1/2027,NEED_2/2027,SAFETY_STOCK,NET_STOCK",
            `${RM_R},440,180,190,190,160,840`,
            "",
        ]);
    });
});
