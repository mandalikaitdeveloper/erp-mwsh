import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import {
    buildRmPlanningTableCsv,
    getRmPlanningReport,
} from "../../../modules/application/forecast/rm/internal/rm-planning.report.shared.js";

const ACTOR = "rm-planning-report@test.local";
const RM_PREFIX = "RMRP-";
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
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function seedRm(suffix: string, name = `RM ${suffix}`) {
    const rm = await fx.rawMaterial.create({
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
