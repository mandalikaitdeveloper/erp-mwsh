import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as rmForecastService from "../../../../modules/application/forecast/rm/rm-forecast.service.js";
import { getForecastRm } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { bufferedNeedProduceSql } from "../../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";

const PREFIX = "RMBS-";
const ANCHOR = { month: 10, year: 2026 };
const FORECAST_SETTING_ID = 1;
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

let previousFgForecastActive: boolean | null = null;
const setMode = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });

beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
});
afterAll(async () => {
    if (previousFgForecastActive === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    else await setMode(previousFgForecastActive);
});

async function cleanup(): Promise<void> {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.rmForecastBuffer.deleteMany({});
}
beforeEach(async () => {
    await cleanup();
    await setMode(false);
});
afterEach(cleanup);

const seedBuffer = (percentage: number) =>
    prisma.rmForecastBuffer.create({
        data: { name: "Normal", name_key: "normal", percentage, is_active: true, created_by: "t", updated_by: "t" },
    });

async function seedRm(suffix: string, input: { base: number; final: number; stock: number; stored?: number; others?: boolean }) {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: input.others ?? false },
    });
    await prisma.rMForecast.create({
        data: {
            rm_id: rm.id, month: ANCHOR.month, year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(input.base), final_forecast: new Prisma.Decimal(input.final),
            status: "DRAFT", is_actionable: true, need_produce: new Prisma.Decimal(input.stored ?? 0),
            forecast_for: monthDate(ANCHOR.month, ANCHOR.year), generated_in: monthDate(ANCHOR.month, ANCHOR.year),
        },
    });
    await prisma.rMStock.create({
        data: { rm_id: rm.id, location_id: "RMBS-LOC", period_month: monthDate(ANCHOR.month, ANCHOR.year), qty: input.stock },
    });
    return rm;
}

const query = (extra: Record<string, unknown> = {}) => ({
    start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, search: PREFIX, ...extra,
});
const codes = (items: Array<{ rm_code: string | null }>) => items.map((item) => item.rm_code);

// AA13: stored need 0 for both, buffered need A = 50, B = 80.
async function seedAA13(others = false) {
    await seedRm("A", { base: 1000, final: 1000, stock: 1050, others });
    await seedRm("B", { base: 1000, final: 1000, stock: 1020, others });
}

describe("need_produce sort follows the buffered value (BA10)", () => {
    test("AA13 regular list: desc puts B (80) before A (50), asc the reverse", async () => {
        await seedBuffer(10);
        await seedAA13();
        const desc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "desc" }));
        const asc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "asc" }));
        expect(codes(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        expect(codes(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
        expect(desc.items.map((item) => item.need_produce)).toEqual([80, 50]);
    });

    test("AA13 Others list: the same order", async () => {
        await seedBuffer(10);
        await seedAA13(true);
        const desc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc" }));
        expect(codes(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        const asc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "asc" }));
        expect(codes(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("Others list paginates after the buffered sort", async () => {
        await seedBuffer(10);
        await seedAA13(true);
        const first = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc", take: 1, page: 1 }));
        const second = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc", take: 1, page: 2 }));
        expect(codes(first.items)).toEqual([`${PREFIX}B`]);
        expect(codes(second.items)).toEqual([`${PREFIX}A`]);
        expect(first.total).toBe(2);
    });

    test("no active buffer: the order equals the stored need_produce order", async () => {
        await seedRm("A", { base: 1000, final: 1000, stock: 1050, stored: 90 });
        await seedRm("B", { base: 1000, final: 1000, stock: 1020, stored: 10 });
        const desc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "desc" }));
        expect(codes(desc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("FG Forecast active: the Others order follows the FG BOM need, not the stored need; the buffer does not change it", async () => {
        await setMode(true);
        await seedBuffer(10);
        // Others RM need an ACTIVE recipe while FG Forecast is active (BR11).
        const a = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}A`, slug: `${PREFIX}a`.toLowerCase(), name: "RM A", is_others: true } });
        const b = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}B`, slug: `${PREFIX}b`.toLowerCase(), name: "RM B", is_others: true } });
        const fg = await prisma.finishGood.create({ data: { code: `${PREFIX}FG`, slug: `${PREFIX}fg`.toLowerCase(), name: "RM buffer FG", status: "ACTIVE", updated_by: "rm-buffer-sort@test.local" } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: "rm-buffer-sort@test.local" } });
        await prisma.fGRecipeItem.createMany({ data: [
            { fg_id: fg.id, rm_id: a.id, quantity: new Prisma.Decimal(0.5) },
            { fg_id: fg.id, rm_id: b.id, quantity: new Prisma.Decimal(0.8) },
        ] });
        // FG forecast 100 for the anchor month (the BOM need starts there): BOM need A 50, B 80 (reverse of the stored 90 and 10).
        const anchorDate = monthDate(ANCHOR.month, ANCHOR.year);
        await prisma.forecast.create({ data: { fg_id: fg.id, month: ANCHOR.month, year: ANCHOR.year, base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100), model_used: "LINEAR_REGRESSION", status: "DRAFT", forecast_for: anchorDate, generated_in: anchorDate } });
        for (const [rm, stored] of [[a, 90], [b, 10]] as const) {
            await prisma.rMForecast.create({
                data: {
                    rm_id: rm.id, month: ANCHOR.month, year: ANCHOR.year, base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                    status: "DRAFT", is_actionable: true, need_produce: new Prisma.Decimal(stored),
                    forecast_for: monthDate(ANCHOR.month, ANCHOR.year), generated_in: monthDate(ANCHOR.month, ANCHOR.year),
                },
            });
        }
        const desc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc" }));
        expect(codes(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        const asc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "asc" }));
        expect(codes(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("a .5 case is equal in SQL and in the mapper", async () => {
        await seedBuffer(10);
        // 1000 + 5 × 10 ÷ 100 = 1000.5 → 1001 in both; stock 1000 → need 1.
        const rm = await seedRm("R", { base: 5, final: 1000, stock: 1000 });
        const row = (await getForecastRm(prisma, query())).items[0]!;
        expect(row.need_produce).toBe(1);
        const sql = bufferedNeedProduceSql({
            forecast: Prisma.sql`f`, rmId: Prisma.sql`rm.id`, anchor: ANCHOR,
            buffer: { enabled: true, active: { name: "Normal", percentage: 10 } },
            stored: Prisma.sql`f.need_produce`,
        });
        const rows = await prisma.$queryRaw<Array<{ need: Prisma.Decimal }>>`
            SELECT ${sql.expr} AS need FROM raw_materials rm
            JOIN rm_forecasts f ON f.rm_id = rm.id AND f.month = ${ANCHOR.month} AND f.year = ${ANCHOR.year}
            ${sql.join}
            WHERE rm.id = ${rm.id}`;
        expect(rows[0]!.need.toNumber()).toBe(row.need_produce);
    });
});

describe("AA10: report and CSV cells equal the list values", () => {
    test("forecast cells and total forecast carry the buffered value", async () => {
        await seedBuffer(10);
        await seedRm("A", { base: 1000, final: 1200, stock: 0 });
        const list = (await getForecastRm(prisma, query())).items[0]!;
        const report = await rmForecastService.reportRows({
            scope: "ALL",
            query: { search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 },
            columns: ["rm_code", "forecast-values", "total_forecast"],
        });
        const row = report.rows[0]!;
        expect(list.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row[`forecast-values:${ANCHOR.year}:${ANCHOR.month}`]).toBe(1300);
        expect(row["total_forecast"]).toBe(list.total_forecast);
        const csv = (await rmForecastService.reportCsv({
            scope: "ALL",
            query: { search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 },
            columns: ["rm_code", "forecast-values", "total_forecast"],
        })).toString("utf8");
        expect(csv).toContain("1300");
        expect(csv).not.toContain("1200");
    });

    test("legacy CSV row per month carries the buffered FINAL_FORECAST", async () => {
        await seedBuffer(10);
        await seedRm("A", { base: 1000, final: 1200, stock: 0 });
        const csv = (await rmForecastService.exportCsv(query() as never)).toString("utf8");
        expect(csv).toContain("1300");
    });
});
