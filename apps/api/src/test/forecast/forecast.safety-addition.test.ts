import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { getForecast, getForecastDetail } from "../../modules/application/forecast/internal/forecast.read.shared.js";
import { BadRequestError } from "../../lib/errors.js";
import { reportCsv, reportRows } from "../../modules/application/forecast/forecast.service.js";
import { loadBomProjection } from "../../modules/application/forecast/recipe/recipe-bom.shared.js";

// Forecast FG read with Safety Stock Gudang (docs/modules/forecast/fg-safety-stock, BR1–BR6, BR12, BR14).
const ACTOR = "fg.safety.addition@test.local";
const FG_PREFIX = "FGSA-";
const CHANNEL_PREFIX = "FGSA_";
const PERIOD = { start_month: 11, start_year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

type PinnedSetting = { sales_history_months: number; warehouse_safety_stock_percentage: number };
let previousSetting: PinnedSetting | null = null;
const pinSetting = (values: PinnedSetting) =>
    prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...values }, update: values });

async function cleanup() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}

beforeEach(async () => {
    await cleanup();
    previousSetting = await prisma.forecastSetting.findUnique({
        where: { id: 1 },
        select: { sales_history_months: true, warehouse_safety_stock_percentage: true },
    });
    await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 20 });
});
afterEach(async () => {
    await cleanup();
    if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
    else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
});

/** One FG with PERCENTAGE forecasts for November and December 2026, opening stock, and October sales. */
async function createFixture(suffix: string, options: { m1: number; m2: number; stock: number; salesOctober: number; storedNeedProduce?: number; status?: "DRAFT" | "FINALIZED"; isOthers?: boolean; model?: "PERCENTAGE" | "LINEAR_REGRESSION"; safetyPercentage?: number }) {
    const code = `${FG_PREFIX}${suffix}`;
    const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: `FG safety addition ${suffix}`, status: "ACTIVE", is_others: options.isOthers ?? false, updated_by: ACTOR } });
    if (options.safetyPercentage !== undefined) await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, safety_percentage: options.safetyPercentage } });
    for (const [month, base] of [[11, options.m1], [12, options.m2]] as const) {
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month, year: 2026, model_used: options.model ?? "PERCENTAGE", status: options.status ?? "DRAFT",
                base_forecast: new Prisma.Decimal(base), final_forecast: new Prisma.Decimal(base),
                need_produce: new Prisma.Decimal(month === 11 ? options.storedNeedProduce ?? 0 : 0),
                is_actionable: month === 11, forecast_for: monthDate(month, 2026), generated_in: monthDate(11, 2026),
            },
        });
    }
    if (options.stock > 0) await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: `FGSA-LOC-${suffix}`, period_month: monthDate(11, 2026), qty: options.stock } });
    if (options.salesOctober > 0) {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix.replaceAll("-", "_")}`, name: "FG safety addition", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 10, qty: options.salesOctober, created_by: ACTOR } });
    }
    return fg;
}

/** The real database, with `forecast.count` answering a fixed number: a 50,001-row period needs no 50,001 rows. */
const withForecastCount = (count: number): { db: typeof prisma; rawQueries: () => number } => {
    let rawQueries = 0;
    const forecast = new Proxy(prisma.forecast, {
        get: (target, property) => property === "count" ? async () => count : Reflect.get(target, property),
    });
    const db = new Proxy(prisma, {
        get: (target, property) => {
            if (property === "forecast") return forecast;
            const value: unknown = Reflect.get(target, property);
            if (property !== "$queryRaw" || typeof value !== "function") return value;
            return (...args: unknown[]) => { rawQueries += 1; return Reflect.apply(value, target, args); };
        },
    });
    return { db, rawQueries: () => rawQueries };
};

describe("Forecast FG read with Safety Stock Gudang", () => {
    test("list and detail add Gudang to gross of every PERCENTAGE month and never change the stored rows", async () => {
        const fg = await createFixture("AC1", { m1: 1000, m2: 900, stock: 500, salesOctober: 800 });

        const list = await getForecast(prisma, { ...PERIOD, search: fg.code });
        const item = list.items.find((row) => row.fg_slug === fg.slug)!;
        const detail = await getForecastDetail(prisma, fg.slug, 11, 2026, 2);

        for (const row of [item, detail]) {
            // Gudang = ROUND(800 × 20%) = 160. Toko depends on the Outlet Sales file of the environment.
            expect(row.safety_stock_warehouse).toBe(160);
            expect(row.safety_stock_warehouse_percentage).toBe(20);
            const addition = row.safety_stock_outlet + 160;
            expect(row.monthly_data[0]?.safety_addition).toBe(addition);
            expect(row.monthly_data[0]?.gross_forecast).toBe(1000 + addition);
            expect(row.monthly_data[0]?.final_forecast).toBe(500 + addition);
            expect(row.need_produce).toBe(500 + addition);
            // BR24: M2 is PERCENTAGE too, so Gudang 160 is added to its stored gross 900.
            expect(row.monthly_data[1]).toMatchObject({ gross_forecast: 1060, final_forecast: 1060, safety_addition: 160 });
        }

        const stored = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: { month: "asc" } });
        expect(stored.map((row) => [Number(row.base_forecast), Number(row.final_forecast), Number(row.need_produce)])).toEqual([[1000, 1000, 0], [900, 900, 0]]);
    });

    test("AC5: a regular FG whose M1 row is not PERCENTAGE gets no Toko and no Gudang, in the list and the detail", async () => {
        const fg = await createFixture("AC5", { m1: 1000, m2: 900, stock: 0, salesOctober: 800, model: "LINEAR_REGRESSION" });

        const item = (await getForecast(prisma, { ...PERIOD, search: fg.code })).items.find((row) => row.fg_slug === fg.slug)!;
        const detail = await getForecastDetail(prisma, fg.slug, 11, 2026, 2);

        for (const row of [item, detail]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(0);
            expect(row.monthly_data[0]).toMatchObject({ gross_forecast: 1000, safety_addition: 0, final_forecast: 1000 });
            expect(row.need_produce).toBe(1000);
        }
    });

    test("AC7: a change of Safety Stock Gudang % changes no M1 of an FG whose M1 row is not PERCENTAGE", async () => {
        const fg = await createFixture("AC7", { m1: 1000, m2: 900, stock: 0, salesOctober: 800, model: "LINEAR_REGRESSION" });
        const gross = async () => (await getForecast(prisma, { ...PERIOD, search: fg.code })).items[0]!.monthly_data[0]?.gross_forecast;

        expect(await gross()).toBe(1000);
        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 50 });
        expect(await gross()).toBe(1000);
    });

    test("AC8: an FG Others gets no Toko, no Gudang, and Safety Stock 0, whatever its % Safety and M1 model", async () => {
        const lr = await createFixture("OTHERS-LR", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true, model: "LINEAR_REGRESSION", safetyPercentage: 20 });
        const pct = await createFixture("OTHERS-PCT", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true, safetyPercentage: 20 });
        await prisma.fGSafetyStock.create({ data: { fg_id: lr.id, month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: 0 } });

        const items = (await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}OTHERS-`, is_others: true })).items;
        expect(items).toHaveLength(2);
        for (const row of items) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(0);
            expect(row.safety_stock).toBe(0);
            expect(row.total_demand).toBe(row.total_forecast);
            // L1: no stored safety value reaches the response, in the summary or in % Safety.
            expect(row.safety_stock_summary).toBeNull();
            expect(row.safety_percentage).toBe(0);
            expect(row.monthly_data[0]).toMatchObject({ gross_forecast: 500, safety_addition: 0, final_forecast: 500 });
            expect(row.need_produce).toBe(500);
        }
        // The stored % Safety stays (D1): reads treat it as 0, nothing deletes it.
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: pct.id } })).safety_percentage)).toBe(20);
        // The regular tab does not list an Others FG.
        expect((await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}OTHERS-` })).items).toHaveLength(0);
    });

    test("BR4: an FG Others reads no stored safety ratio in monthly_data; a regular FG keeps its stored ratios", async () => {
        const others = await createFixture("RATIO-OTHERS", { m1: 500, m2: 0, stock: 0, salesOctober: 0, isOthers: true, model: "LINEAR_REGRESSION" });
        const regular = await createFixture("RATIO-REGULAR", { m1: 500, m2: 0, stock: 0, salesOctober: 0, model: "LINEAR_REGRESSION" });
        for (const fg of [others, regular]) {
            await prisma.fGSafetyStock.create({ data: { fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 7, z_value_used: 1.65, additional_ratio: 3 } });
        }

        const othersRow = (await getForecast(prisma, { ...PERIOD, search: others.code, is_others: true })).items.find((row) => row.fg_slug === others.slug)!;
        const regularRow = (await getForecast(prisma, { ...PERIOD, search: regular.code })).items.find((row) => row.fg_slug === regular.slug)!;

        expect(othersRow.monthly_data[0]).toMatchObject({ safety_stock_ratio: 0, add_ss_ratio: 0 });
        expect(regularRow.monthly_data[0]).toMatchObject({ safety_stock_ratio: 7, add_ss_ratio: 3 });
    });

    test("BR4: an FG Others reads add_ss_ratio 0 at the top level; a regular FG keeps its stored anchor ratio", async () => {
        const others = await createFixture("TOP-OTHERS", { m1: 500, m2: 0, stock: 0, salesOctober: 0, isOthers: true, model: "LINEAR_REGRESSION" });
        const regular = await createFixture("TOP-REGULAR", { m1: 500, m2: 0, stock: 0, salesOctober: 0, model: "LINEAR_REGRESSION" });
        for (const fg of [others, regular]) {
            await prisma.fGSafetyStock.create({ data: { fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 7, z_value_used: 1.65, additional_ratio: 3 } });
        }

        const othersRow = (await getForecast(prisma, { ...PERIOD, search: others.code, is_others: true })).items.find((row) => row.fg_slug === others.slug)!;
        const regularRow = (await getForecast(prisma, { ...PERIOD, search: regular.code })).items.find((row) => row.fg_slug === regular.slug)!;

        expect(othersRow.add_ss_ratio).toBe(0);
        expect(regularRow.add_ss_ratio).toBe(3);
    });

    test("the detail of an FG Others stays closed: GET /forecast/:fg_slug lists regular FG only", async () => {
        const fg = await createFixture("OTHERS-DETAIL", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true });
        await expect(getForecastDetail(prisma, fg.slug, 11, 2026, 2)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("a January period reads Sales of December of the previous year for Gudang", async () => {
        const code = `${FG_PREFIX}JANUARY`;
        const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: "FG safety addition January", status: "ACTIVE", updated_by: ACTOR } });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2027, model_used: "PERCENTAGE", status: "DRAFT",
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                is_actionable: true, forecast_for: monthDate(1, 2027), generated_in: monthDate(1, 2027),
            },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}JANUARY`, name: "FG safety addition", created_by: ACTOR } });
        // December 2026 is M−1. January 2026 and November 2026 must not be read as M−1.
        await prisma.fGIssuance.createMany({ data: [
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 12, qty: 805, created_by: ACTOR },
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 11, qty: 300, created_by: ACTOR },
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 9000, created_by: ACTOR },
        ] });
        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 30 });
        const period = { start_month: 1, start_year: 2027, horizon: 1 };

        const list = (await getForecast(prisma, { ...period, search: code })).items[0]!;
        const detail = await getForecastDetail(prisma, fg.slug, 1, 2027, 1);
        for (const row of [list, detail]) {
            // ROUND(805 × 30%) = ROUND(241.5) = 242.
            expect(row.safety_stock_warehouse).toBe(242);
            expect(row.sales_history.at(-1)).toEqual({ month: 12, year: 2026, actual_sales: 805 });
            expect(row.sales_history[0]).toMatchObject({ month: 12, year: 2025 });
            expect(row.sales_history).toHaveLength(13);
        }
        // The sort path computes the same value for the same period.
        const sorted = (await getForecast(prisma, { ...period, search: code, sortBy: "need_produce", sortOrder: "desc" })).items[0]!;
        expect(sorted.need_produce).toBe(list.need_produce);
        expect(sorted.need_produce).toBe(1000 + list.safety_stock_outlet + 242);
    });

    test("a FINALIZED period follows a percentage change at once, with no run", async () => {
        const fg = await createFixture("FINAL", { m1: 1000, m2: 900, stock: 0, salesOctober: 800, status: "FINALIZED" });
        const before = (await getForecast(prisma, { ...PERIOD, search: fg.code })).items[0]!;
        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 30 });
        const after = (await getForecast(prisma, { ...PERIOD, search: fg.code })).items[0]!;

        expect(before.safety_stock_warehouse).toBe(160);
        expect(after.safety_stock_warehouse).toBe(240);
        expect((after.monthly_data[0]?.gross_forecast ?? 0) - (before.monthly_data[0]?.gross_forecast ?? 0)).toBe(80);

        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 0 });
        const off = (await getForecast(prisma, { ...PERIOD, search: fg.code })).items[0]!;
        expect(off.safety_stock_warehouse).toBe(0);
        expect(off.monthly_data[0]?.gross_forecast).toBe(1000 + off.safety_stock_outlet);
    });

    test("the screen read returns 13 Sales History months; reports keep the Forecast Settings months", async () => {
        const fg = await createFixture("HISTORY", { m1: 100, m2: 100, stock: 0, salesOctober: 800 });

        const screen = (await getForecast(prisma, { ...PERIOD, search: fg.code })).items[0]!;
        expect(screen.sales_history).toHaveLength(13);
        expect(screen.sales_history[0]).toMatchObject({ month: 10, year: 2025 });
        expect(screen.sales_history.at(-1)).toEqual({ month: 10, year: 2026, actual_sales: 800 });
        expect((await getForecastDetail(prisma, fg.slug, 11, 2026, 2)).sales_history).toHaveLength(13);

        const report = (await getForecast(prisma, { ...PERIOD, search: fg.code }, undefined, { maxRows: 50_000 })).items[0]!;
        expect(report.sales_history.map((entry) => entry.month)).toEqual([8, 9, 10]);
        // Gudang reads Sales M−1 for any history length.
        expect(report.safety_stock_warehouse).toBe(160);
    });

    test("reports and exports show the months of the screen display filter when the request names them", async () => {
        const fg = await createFixture("VIEW", { m1: 100, m2: 100, stock: 0, salesOctober: 800 });
        const query = { ...PERIOD, search: fg.code, sales_history_view: 6 };

        // Forecast Settings says 3 months; the screen shows 6, so the report shows 6.
        const read = (await getForecast(prisma, query, undefined, { maxRows: 50_000 })).items[0]!;
        expect(read.sales_history.map((entry) => entry.month)).toEqual([5, 6, 7, 8, 9, 10]);
        const exportRead = (await getForecast(prisma, query, 50_000, { maxRows: 50_000 })).items[0]!;
        expect(exportRead.sales_history).toHaveLength(6);
        // The screen read ignores it: it always returns the 13-month window.
        expect((await getForecast(prisma, query)).items[0]!.sales_history).toHaveLength(13);

        const report = await reportRows({ scope: "ALL", query: { ...PERIOD, search: fg.code, sales_history_view: 6 }, columns: ["fg_code", "sales-history"] });
        expect(report.columns.map((column) => column.label)).toEqual(["KODE", "ACT Mei 2026", "ACT Jun 2026", "ACT Jul 2026", "ACT Agu 2026", "ACT Sep 2026", "ACT Okt 2026"]);
        expect(report.history_periods).toHaveLength(6);
        expect(Object.values(report.rows[0] ?? {}).at(-1)).toBe(800);
        // Without the field the report keeps the Forecast Settings months.
        const settingsReport = await reportRows({ scope: "ALL", query: { ...PERIOD, search: fg.code }, columns: ["fg_code", "sales-history"] });
        expect(settingsReport.columns.map((column) => column.label)).toEqual(["KODE", "ACT Agu 2026", "ACT Sep 2026", "ACT Okt 2026"]);
        const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD, search: fg.code, sales_history_view: 12 }, columns: ["fg_code", "sales-history"] })).toString("utf8");
        expect(csv.split("\r\n")[0]?.split(",").filter((header) => header.startsWith("ACT "))).toHaveLength(12);
    });

    test("sortBy=need_produce refuses more than 50,000 candidates with 400 before it loads them", async () => {
        const query = { ...PERIOD, sortBy: "need_produce" as const };
        const atBound = withForecastCount(50_000);
        await expect(getForecast(atBound.db, query)).resolves.toBeDefined();
        const baseline = withForecastCount(1);
        await getForecast(baseline.db, { ...query, search: `${FG_PREFIX}NONE-` });

        const over = withForecastCount(50_001);
        const refused = getForecast(over.db, query);
        await expect(refused).rejects.toBeInstanceOf(BadRequestError);
        await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        // Only the frozen-membership and period-state reads ran: no candidate load, no page query.
        expect(over.rawQueries()).toBeLessThan(atBound.rawQueries());
    });

    test("sortBy=need_produce orders by the shown Need Produce, not by the stored column", async () => {
        // Stored need_produce says LOW > HIGH; the shown value says the opposite once Gudang applies.
        const high = await createFixture("SORT-HIGH", { m1: 100, m2: 0, stock: 0, salesOctober: 1000, storedNeedProduce: 1 });
        const low = await createFixture("SORT-LOW", { m1: 250, m2: 0, stock: 0, salesOctober: 0, storedNeedProduce: 999 });
        const query = { ...PERIOD, search: `${FG_PREFIX}SORT-`, sortBy: "need_produce" as const };

        const desc = await getForecast(prisma, { ...query, sortOrder: "desc" });
        const outletOf = (slug: string) => desc.items.find((row) => row.fg_slug === slug)!.safety_stock_outlet;
        // Without Outlet Sales in the environment: HIGH = 100 + 200 = 300, LOW = 250.
        expect(outletOf(high.slug)).toBe(0);
        expect(outletOf(low.slug)).toBe(0);
        expect(desc.items.map((row) => [row.fg_code, row.need_produce])).toEqual([[high.code, 300], [low.code, 250]]);
        expect(desc.total).toBe(2);

        const asc = await getForecast(prisma, { ...query, sortOrder: "asc" });
        expect(asc.items.map((row) => row.fg_code)).toEqual([low.code, high.code]);

        const paged = await getForecast(prisma, { ...query, sortOrder: "desc", take: 1, page: 2 });
        expect(paged.items.map((row) => row.fg_code)).toEqual([low.code]);
        expect(paged.total).toBe(2);

        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 0 });
        const off = await getForecast(prisma, { ...query, sortOrder: "desc" });
        expect(off.items.map((row) => [row.fg_code, row.need_produce])).toEqual([[low.code, 250], [high.code, 100]]);
    });

    test("N2: sortBy=need_produce applies the same addition decision as the list; the order flips when it is wrong", async () => {
        // Old rule (addition for every FG): HIGH = 100 + 200 = 300 > LOW = 250. Method rule: HIGH 100 < LOW 250.
        const high = await createFixture("DEC-HIGH", { m1: 100, m2: 0, stock: 0, salesOctober: 1000, model: "LINEAR_REGRESSION" });
        const low = await createFixture("DEC-LOW", { m1: 250, m2: 0, stock: 0, salesOctober: 0 });
        const query = { ...PERIOD, search: `${FG_PREFIX}DEC-`, sortBy: "need_produce" as const, sortOrder: "desc" as const };

        const sorted = await getForecast(prisma, query);
        expect(sorted.items.map((row) => [row.fg_code, row.need_produce])).toEqual([[low.code, 250], [high.code, 100]]);
        const listed = await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}DEC-` });
        for (const row of sorted.items) expect(listed.items.find((entry) => entry.fg_code === row.fg_code)?.need_produce).toBe(row.need_produce);
    });
});

type WindowRow = { month: number; year: number; model: "PERCENTAGE" | "LINEAR_REGRESSION"; base: number; status?: "DRAFT" | "FINALIZED" };

/** An FG with one forecast row per entry of `rows` (the first row is actionable), opening stock, and optional Sales of one month. */
async function createWindowFixture(suffix: string, rows: WindowRow[], options: { stock: number; sales?: { year: number; month: number; qty: number }; isOthers?: boolean }) {
    const code = `${FG_PREFIX}${suffix}`;
    const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: `FG safety addition ${suffix}`, status: "ACTIVE", is_others: options.isOthers ?? false, updated_by: ACTOR } });
    for (const [index, row] of rows.entries()) {
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: row.month, year: row.year, model_used: row.model, status: row.status ?? "DRAFT",
                base_forecast: new Prisma.Decimal(row.base), final_forecast: new Prisma.Decimal(row.base), need_produce: new Prisma.Decimal(0),
                is_actionable: index === 0, forecast_for: monthDate(row.month, row.year), generated_in: monthDate(11, 2026),
            },
        });
    }
    if (options.stock > 0) await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: `FGSA-LOC-${suffix}`, period_month: monthDate(11, 2026), qty: options.stock } });
    if (options.sales) {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix.replaceAll("-", "_")}`, name: "FG safety addition", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: options.sales.year, month: options.sales.month, qty: options.sales.qty, created_by: ACTOR } });
    }
    return fg;
}

const storedForecastRows = (fgId: string) => prisma.forecast.findMany({ where: { fg_id: fgId }, orderBy: [{ year: "asc" }, { month: "asc" }] });

describe("Forecast FG read: Safety Stock Gudang in every PERCENTAGE month (BR24, BR25, BR27)", () => {
    // No Outlet Sales file in the test environment, so Toko is 0 and each addition below is Gudang only (BR1–BR3).
    const THREE_MONTHS = { ...PERIOD, horizon: 3 };

    test("list and detail add Gudang 160 to M1, M2 and M3 of a PERCENTAGE FG (Toko 0; BR24, BR27)", async () => {
        // Gudang = ROUND(Sales Oct 800 × 20%) = 160. Each PERCENTAGE month gets it; total is 3 × 160 more than gross.
        const fg = await createWindowFixture("PCT3", [
            { month: 11, year: 2026, model: "PERCENTAGE", base: 1000 },
            { month: 12, year: 2026, model: "PERCENTAGE", base: 900 },
            { month: 1, year: 2027, model: "PERCENTAGE", base: 800 },
        ], { stock: 0, sales: { year: 2026, month: 10, qty: 800 } });

        const list = (await getForecast(prisma, { ...THREE_MONTHS, search: fg.code })).items.find((row) => row.fg_slug === fg.slug)!;
        const detail = await getForecastDetail(prisma, fg.slug, 11, 2026, 3);

        for (const row of [list, detail]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(160);
            expect(row.monthly_data.map((month) => month.safety_addition)).toEqual([160, 160, 160]);
            expect(row.monthly_data.map((month) => month.gross_forecast)).toEqual([1160, 1060, 960]);
            expect(row.monthly_data.map((month) => month.final_forecast)).toEqual([1160, 1060, 960]);
            expect(row.need_produce).toBe(1160);
            expect(row.total_forecast).toBe(3180);
            expect(row.total_demand).toBe(3180);
        }
    });

    test("AC26: a FINALIZED period shows Gudang 160 → 240 in M1–M3 on the next read; no forecast row changes (BR25)", async () => {
        const fg = await createWindowFixture("AC26", [
            { month: 11, year: 2026, model: "PERCENTAGE", base: 1000, status: "FINALIZED" },
            { month: 12, year: 2026, model: "PERCENTAGE", base: 900, status: "FINALIZED" },
            { month: 1, year: 2027, model: "PERCENTAGE", base: 800, status: "FINALIZED" },
        ], { stock: 0, sales: { year: 2026, month: 10, qty: 800 } });
        const readMonths = async () => (await getForecast(prisma, { ...THREE_MONTHS, search: fg.code })).items[0]!;
        const storedBefore = await storedForecastRows(fg.id);

        const before = await readMonths();
        await pinSetting({ sales_history_months: 3, warehouse_safety_stock_percentage: 30 });
        const after = await readMonths();

        expect(before.monthly_data.map((month) => month.safety_addition)).toEqual([160, 160, 160]);
        expect(after.safety_stock_warehouse).toBe(240);
        expect(after.monthly_data.map((month) => month.safety_addition)).toEqual([240, 240, 240]);
        expect(after.monthly_data.map((month) => month.gross_forecast)).toEqual([1240, 1140, 1040]);
        expect(await storedForecastRows(fg.id)).toEqual(storedBefore);
    });

    test("an FG Others gets Safety addition 0 in every PERCENTAGE month (BR24)", async () => {
        await createWindowFixture("OTHERS3", [
            { month: 11, year: 2026, model: "PERCENTAGE", base: 500 },
            { month: 12, year: 2026, model: "PERCENTAGE", base: 400 },
            { month: 1, year: 2027, model: "PERCENTAGE", base: 300 },
        ], { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, isOthers: true });

        const items = (await getForecast(prisma, { ...THREE_MONTHS, search: `${FG_PREFIX}OTHERS3`, is_others: true })).items;

        expect(items).toHaveLength(1);
        const row = items[0]!;
        expect(row.safety_stock_warehouse).toBe(0);
        expect(row.monthly_data.map((month) => month.safety_addition)).toEqual([0, 0, 0]);
        expect(row.monthly_data.map((month) => month.gross_forecast)).toEqual([500, 400, 300]);
        expect(row.total_forecast).toBe(1200);
    });

    test("AC29 (Gudang only): the list adds 160 to M2 PERCENTAGE and 0 to M1 MODEL; sortBy=need_produce sorts by 500, not 780 (BR24, BR27)", async () => {
        // Stored M1 MODEL final 1,000 and M2 PERCENTAGE gross 900. Opening stock 500 covers M1.
        const mixed = await createWindowFixture("AC29", [
            { month: 11, year: 2026, model: "LINEAR_REGRESSION", base: 1000 },
            { month: 12, year: 2026, model: "PERCENTAGE", base: 900 },
        ], { stock: 500, sales: { year: 2026, month: 10, qty: 800 } });
        // Sibling with Need Produce 600: sorts between the wrong value 780 and the right value 500.
        const sibling = await createWindowFixture("AC29-600", [
            { month: 11, year: 2026, model: "LINEAR_REGRESSION", base: 600 },
        ], { stock: 0 });
        const search = `${FG_PREFIX}AC29`;

        const listed = (await getForecast(prisma, { ...PERIOD, search })).items.find((row) => row.fg_slug === mixed.slug)!;
        expect(listed.safety_stock_outlet).toBe(0);
        expect(listed.safety_stock_warehouse).toBe(160);
        expect(listed.monthly_data.map((month) => month.safety_addition)).toEqual([0, 160]);
        expect(listed.monthly_data.map((month) => month.gross_forecast)).toEqual([1000, 1060]);
        expect(listed.monthly_data.map((month) => month.final_forecast)).toEqual([500, 1060]);
        expect(listed.need_produce).toBe(500);
        expect(listed.total_forecast).toBe(1560);
        expect(listed.total_demand).toBe(1560);

        const desc = await getForecast(prisma, { ...PERIOD, search, sortBy: "need_produce", sortOrder: "desc" });
        expect(desc.items.map((row) => [row.fg_code, row.need_produce])).toEqual([[sibling.code, 600], [mixed.code, 500]]);
        const asc = await getForecast(prisma, { ...PERIOD, search, sortBy: "need_produce", sortOrder: "asc" });
        expect(asc.items.map((row) => [row.fg_code, row.need_produce])).toEqual([[mixed.code, 500], [sibling.code, 600]]);
    });

    test("AC30: a window that starts in January 2027 adds Gudang 180 from December 2026 Sales to Jan and Feb (BR2, BR24)", async () => {
        // ROUND(Sales Dec 2026 900 × 20%) = 180. Toko 0: no Outlet Sales file for December.
        const fg = await createWindowFixture("AC30", [
            { month: 1, year: 2027, model: "PERCENTAGE", base: 900 },
            { month: 2, year: 2027, model: "PERCENTAGE", base: 950 },
        ], { stock: 0, sales: { year: 2026, month: 12, qty: 900 } });
        const period = { start_month: 1, start_year: 2027, horizon: 2 };

        const list = (await getForecast(prisma, { ...period, search: fg.code })).items.find((row) => row.fg_slug === fg.slug)!;
        const detail = await getForecastDetail(prisma, fg.slug, 1, 2027, 2);

        for (const row of [list, detail]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(180);
            expect(row.monthly_data.map((month) => month.safety_addition)).toEqual([180, 180]);
            expect(row.monthly_data.map((month) => month.gross_forecast)).toEqual([1080, 1130]);
        }
    });
});

// rm-model-safety (T9) AC11: Forecast FG keeps its own Model rule (BR7). Common data: FG X, period 11/2026, M1 row
// LINEAR_REGRESSION and the first month of its run, Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio
// 10, stored Final M1 300, M2 90, M3 95, M4 95, FG opening stock 0.
describe("Forecast FG of a Model FG after rm-model-safety (AC11)", () => {
    const NOV_PERIOD = { start_month: 11, start_year: 2026, horizon: 4 };
    let previousFgForecastActive: boolean | undefined;

    beforeEach(async () => {
        previousFgForecastActive = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.fg_forecast_active;
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
    });
    afterEach(async () => {
        if (previousFgForecastActive !== undefined) {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: previousFgForecastActive } });
        }
    });

    test("FG X keeps M1 300, Safety Stock FC 70, Total Demand 580, and Need Produce 300 on the list and the detail; a BOM projection read changes no stored row (unchanged by T6)", async () => {
        const code = `${FG_PREFIX}MS-AC11`;
        const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: "FG safety addition AC11", status: "ACTIVE", updated_by: ACTOR } });
        const months = [[11, 2026, 300], [12, 2026, 90], [1, 2027, 95], [2, 2027, 95]] as const;
        for (const [index, [month, year, final]] of months.entries()) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year, model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    base_forecast: new Prisma.Decimal(index === 0 ? 200 : final), final_forecast: new Prisma.Decimal(final),
                    additional_ratio: new Prisma.Decimal(index === 0 ? 10 : 0), is_actionable: index === 0,
                    forecast_for: monthDate(month, year), generated_in: monthDate(11, 2026),
                },
            });
        }
        await prisma.fGSafetyStock.create({
            data: { fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65, safety_stock_quantity: 70, safety_stock_ratio: 35, additional_ratio: 5 },
        });
        const storedRows = async () => ({
            forecasts: await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: [{ year: "asc" }, { month: "asc" }] }),
            safety: await prisma.fGSafetyStock.findMany({ where: { fg_id: fg.id } }),
        });
        const before = await storedRows();

        const item = (await getForecast(prisma, { ...NOV_PERIOD, search: code })).items.find((row) => row.fg_slug === fg.slug)!;
        const detail = await getForecastDetail(prisma, fg.slug, 11, 2026, 4);
        const projection = (await loadBomProjection(prisma, [fg.id], NOV_PERIOD, new Map(), undefined, new Set([fg.id]))).get(fg.id);

        for (const row of [item, detail]) {
            expect(row.monthly_data[0]?.final_forecast).toBe(300);
            expect(row).toMatchObject({ safety_stock: 70, total_forecast: 580, total_demand: 580, need_produce: 300 });
        }
        expect(projection?.grossForecast?.[0]?.amount).toEqual({ available: true, value: 220 });
        expect(projection?.projection.safety_stock).toEqual({ available: true, value: 80 });
        expect(await storedRows()).toEqual(before);
    });
});
