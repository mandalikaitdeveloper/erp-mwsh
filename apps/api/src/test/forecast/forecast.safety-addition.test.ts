import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { getForecast, getForecastDetail } from "../../modules/application/forecast/internal/forecast.read.shared.js";
import { BadRequestError } from "../../lib/errors.js";
import { get as getForecastScreen, reportCsv, reportRows } from "../../modules/application/forecast/forecast.service.js";
import { loadForecastItemOutletSafetyStock } from "../../modules/application/forecast/internal/forecast.outlet-safety-stock.shared.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { loadBomProjection } from "../../modules/application/forecast/recipe/recipe-bom.shared.js";
import { TOKO_120, useOutletSales, type OutletSalesFixture } from "./forecast.outlet-sales.fixture.js";

// Forecast FG read with Safety Stock Gudang (docs/modules/forecast/fg-safety-stock, BR1–BR6, BR12, BR14).
const ACTOR = "fg.safety.addition@test.local";
const FG_PREFIX = "FGSA-";
const CHANNEL_PREFIX = "FGSA_";
const GROUP_PREFIX = "fgsa-group-";
const PERIOD = { start_month: 11, start_year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

// Every reader (list, detail, sort, BOM projection) reads the scope columns (T8–T10).
const SETTING_COLUMNS = {
    sales_history_months: true,
    warehouse_safety_top6_percentage: true, warehouse_safety_top6_sales_window_months: true, warehouse_safety_top6_application_months: true,
    warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
} as const;
type PinnedSetting = Prisma.ForecastSettingGetPayload<{ select: typeof SETTING_COLUMNS }>;
type ScopeValues = { percentage: number; window: number; months: number };
let previousSetting: PinnedSetting | null = null;
const pinRaw = (values: Partial<PinnedSetting>) =>
    prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...values }, update: values });
/** Both scopes take `percentage` with a sales window of 1 month and n 12, unless a scope is given. */
const pinSetting = (values: { sales_history_months: number; percentage: number; top6?: ScopeValues; others?: ScopeValues }) => {
    const percentage = values.percentage;
    const top6 = values.top6 ?? { percentage, window: 1, months: 12 };
    const others = values.others ?? { percentage, window: 1, months: 12 };
    return pinRaw({
        sales_history_months: values.sales_history_months,
        warehouse_safety_top6_percentage: top6.percentage, warehouse_safety_top6_sales_window_months: top6.window, warehouse_safety_top6_application_months: top6.months,
        warehouse_safety_others_percentage: others.percentage, warehouse_safety_others_sales_window_months: others.window, warehouse_safety_others_application_months: others.months,
    });
};

const fixture = itemForecastFixture({ prefix: FG_PREFIX });
let warehouseId: string | undefined;

/** An FG item without a parameter row; the tests add the row where they need it. */
async function createFgItem(sku: string, options: { name: string; isOthers?: boolean }) {
    const base = await fixture.createFgItem({ suffix: sku, sku, isOthers: options.isOthers, withParam: false });
    return prisma.item.update({ where: { id: base.id }, data: { name: options.name } });
}

// Live GOOD stock at one live Warehouse (S8 BR3, ADR 0023).
async function setStock(itemId: string, qty: number) {
    warehouseId ??= (await fixture.createWarehouse("main")).id;
    await fixture.setWarehouseStock(itemId, warehouseId, qty);
}

async function cleanup() {
    warehouseId = undefined;
    // The legacy FG of the BOM projection test (an old FG row, S3b) and its rows.
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await fixture.cleanup();
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: GROUP_PREFIX } } });
}

// The Outlet Sales files of the scope tests (Toko 120 in October 2026, M−1 of a November 2026 start); null outside them.
let outletSales: OutletSalesFixture | null = null;
const useToko = async (): Promise<void> => {
    outletSales = await useOutletSales({ outletCode: "FGSA-TOKO", months: [{ year: 2026, month: 10 }] });
};

beforeEach(async () => {
    await cleanup();
    previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: SETTING_COLUMNS });
    await pinSetting({ sales_history_months: 3, percentage: 20 });
});
afterEach(async () => {
    await outletSales?.restore();
    outletSales = null;
    await cleanup();
    if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
    else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
});

/** One FG with PERCENTAGE forecasts for November and December 2026, opening stock, and October sales. */
async function createFixture(suffix: string, options: { m1: number; m2: number; stock: number; salesOctober: number; storedNeedProduce?: number; status?: "DRAFT" | "FINALIZED"; isOthers?: boolean; model?: "PERCENTAGE" | "LINEAR_REGRESSION"; safetyPercentage?: number }) {
    const code = `${FG_PREFIX}${suffix}`;
    const fg = await createFgItem(code, { name: `FG safety addition ${suffix}`, isOthers: options.isOthers ?? false });
    if (options.safetyPercentage !== undefined) await prisma.finishGoodForecastParam.create({ data: { item_id: fg.id, item_type: "FG", safety_percentage: options.safetyPercentage } });
    for (const [month, base] of [[11, options.m1], [12, options.m2]] as const) {
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month, year: 2026, model_used: options.model ?? "PERCENTAGE", status: options.status ?? "DRAFT",
                base_forecast: new Prisma.Decimal(base), final_forecast: new Prisma.Decimal(base),
                need_produce: new Prisma.Decimal(month === 11 ? options.storedNeedProduce ?? 0 : 0),
                is_actionable: month === 11, forecast_for: monthDate(month, 2026), generated_in: monthDate(11, 2026),
            },
        });
    }
    if (options.stock > 0) await setStock(fg.id, options.stock);
    if (options.salesOctober > 0) {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix.replaceAll("-", "_")}`, name: "FG safety addition", created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 10, qty: options.salesOctober, created_by: ACTOR } });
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

        const list = await getForecast(prisma, { ...PERIOD, search: fg.sku });
        const item = list.items.find((row) => row.item_id === fg.id)!;
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 2);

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

        const stored = await prisma.forecast.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
        expect(stored.map((row) => [Number(row.base_forecast), Number(row.final_forecast), Number(row.need_produce)])).toEqual([[1000, 1000, 0], [900, 900, 0]]);
    });

    test("AC5: a regular FG whose M1 row is not PERCENTAGE gets no Toko and no Gudang, in the list and the detail", async () => {
        const fg = await createFixture("AC5", { m1: 1000, m2: 900, stock: 0, salesOctober: 800, model: "LINEAR_REGRESSION" });

        const item = (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items.find((row) => row.item_id === fg.id)!;
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 2);

        for (const row of [item, detail]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(0);
            expect(row.monthly_data[0]).toMatchObject({ gross_forecast: 1000, safety_addition: 0, final_forecast: 1000 });
            expect(row.need_produce).toBe(1000);
        }
    });

    test("AC7: a change of Safety Stock Gudang % changes no M1 of an FG whose M1 row is not PERCENTAGE", async () => {
        const fg = await createFixture("AC7", { m1: 1000, m2: 900, stock: 0, salesOctober: 800, model: "LINEAR_REGRESSION" });
        const gross = async () => (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items[0]!.monthly_data[0]?.gross_forecast;

        expect(await gross()).toBe(1000);
        await pinSetting({ sales_history_months: 3, percentage: 50 });
        expect(await gross()).toBe(1000);
    });

    test("AC8: an FG Others gets no Toko, no Gudang, and Safety Stock 0, whatever its % Safety and M1 model", async () => {
        const lr = await createFixture("OTHERS-LR", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true, model: "LINEAR_REGRESSION", safetyPercentage: 20 });
        const pct = await createFixture("OTHERS-PCT", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true, safetyPercentage: 20 });
        await prisma.fGSafetyStock.create({ data: { item_id: lr.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: 0 } });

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
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: pct.id, item_type: "FG" } })).safety_percentage)).toBe(20);
        // The regular tab does not list an Others FG.
        expect((await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}OTHERS-` })).items).toHaveLength(0);
    });

    test("BR4: an FG Others reads no stored safety ratio in monthly_data; a regular FG keeps its stored ratios", async () => {
        const others = await createFixture("RATIO-OTHERS", { m1: 500, m2: 0, stock: 0, salesOctober: 0, isOthers: true, model: "LINEAR_REGRESSION" });
        const regular = await createFixture("RATIO-REGULAR", { m1: 500, m2: 0, stock: 0, salesOctober: 0, model: "LINEAR_REGRESSION" });
        for (const fg of [others, regular]) {
            await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 7, z_value_used: 1.65, additional_ratio: 3 } });
        }

        const othersRow = (await getForecast(prisma, { ...PERIOD, search: others.sku, is_others: true })).items.find((row) => row.item_id === others.id)!;
        const regularRow = (await getForecast(prisma, { ...PERIOD, search: regular.sku })).items.find((row) => row.item_id === regular.id)!;

        expect(othersRow.monthly_data[0]).toMatchObject({ safety_stock_ratio: 0, add_ss_ratio: 0 });
        expect(regularRow.monthly_data[0]).toMatchObject({ safety_stock_ratio: 7, add_ss_ratio: 3 });
    });

    test("BR4: an FG Others reads add_ss_ratio 0 at the top level; a regular FG keeps its stored anchor ratio", async () => {
        const others = await createFixture("TOP-OTHERS", { m1: 500, m2: 0, stock: 0, salesOctober: 0, isOthers: true, model: "LINEAR_REGRESSION" });
        const regular = await createFixture("TOP-REGULAR", { m1: 500, m2: 0, stock: 0, salesOctober: 0, model: "LINEAR_REGRESSION" });
        for (const fg of [others, regular]) {
            await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 100, safety_stock_ratio: 7, z_value_used: 1.65, additional_ratio: 3 } });
        }

        const othersRow = (await getForecast(prisma, { ...PERIOD, search: others.sku, is_others: true })).items.find((row) => row.item_id === others.id)!;
        const regularRow = (await getForecast(prisma, { ...PERIOD, search: regular.sku })).items.find((row) => row.item_id === regular.id)!;

        expect(othersRow.add_ss_ratio).toBe(0);
        expect(regularRow.add_ss_ratio).toBe(3);
    });

    test("the detail of an FG Others stays closed: GET /forecast/:fg_slug lists regular FG only", async () => {
        const fg = await createFixture("OTHERS-DETAIL", { m1: 500, m2: 0, stock: 0, salesOctober: 800, isOthers: true });
        await expect(getForecastDetail(prisma, fg.id, 11, 2026, 2)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("a January period reads Sales of December of the previous year for Gudang", async () => {
        const code = `${FG_PREFIX}JANUARY`;
        const fg = await createFgItem(code, { name: "FG safety addition January" });
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2027, model_used: "PERCENTAGE", status: "DRAFT",
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                is_actionable: true, forecast_for: monthDate(1, 2027), generated_in: monthDate(1, 2027),
            },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}JANUARY`, name: "FG safety addition", created_by: ACTOR } });
        // December 2026 is M−1. January 2026 and November 2026 must not be read as M−1.
        await prisma.itemIssuance.createMany({ data: [
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 12, qty: 805, created_by: ACTOR },
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 11, qty: 300, created_by: ACTOR },
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 9000, created_by: ACTOR },
        ] });
        await pinSetting({ sales_history_months: 3, percentage: 30 });
        const period = { start_month: 1, start_year: 2027, horizon: 1 };

        const list = (await getForecast(prisma, { ...period, search: code })).items[0]!;
        const detail = await getForecastDetail(prisma, fg.id, 1, 2027, 1);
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
        const before = (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items[0]!;
        await pinSetting({ sales_history_months: 3, percentage: 30 });
        const after = (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items[0]!;

        expect(before.safety_stock_warehouse).toBe(160);
        expect(after.safety_stock_warehouse).toBe(240);
        expect((after.monthly_data[0]?.gross_forecast ?? 0) - (before.monthly_data[0]?.gross_forecast ?? 0)).toBe(80);

        await pinSetting({ sales_history_months: 3, percentage: 0 });
        const off = (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items[0]!;
        expect(off.safety_stock_warehouse).toBe(0);
        expect(off.monthly_data[0]?.gross_forecast).toBe(1000 + off.safety_stock_outlet);
    });

    test("the screen read returns 13 Sales History months; reports keep the Forecast Settings months", async () => {
        const fg = await createFixture("HISTORY", { m1: 100, m2: 100, stock: 0, salesOctober: 800 });

        const screen = (await getForecast(prisma, { ...PERIOD, search: fg.sku })).items[0]!;
        expect(screen.sales_history).toHaveLength(13);
        expect(screen.sales_history[0]).toMatchObject({ month: 10, year: 2025 });
        expect(screen.sales_history.at(-1)).toEqual({ month: 10, year: 2026, actual_sales: 800 });
        expect((await getForecastDetail(prisma, fg.id, 11, 2026, 2)).sales_history).toHaveLength(13);

        const report = (await getForecast(prisma, { ...PERIOD, search: fg.sku }, undefined, { maxRows: 50_000 })).items[0]!;
        expect(report.sales_history.map((entry) => entry.month)).toEqual([8, 9, 10]);
        // Gudang reads Sales M−1 for any history length.
        expect(report.safety_stock_warehouse).toBe(160);
    });

    test("reports and exports show the months of the screen display filter when the request names them", async () => {
        const fg = await createFixture("VIEW", { m1: 100, m2: 100, stock: 0, salesOctober: 800 });
        const query = { ...PERIOD, search: fg.sku, sales_history_view: 6 };

        // Forecast Settings says 3 months; the screen shows 6, so the report shows 6.
        const read = (await getForecast(prisma, query, undefined, { maxRows: 50_000 })).items[0]!;
        expect(read.sales_history.map((entry) => entry.month)).toEqual([5, 6, 7, 8, 9, 10]);
        const exportRead = (await getForecast(prisma, query, 50_000, { maxRows: 50_000 })).items[0]!;
        expect(exportRead.sales_history).toHaveLength(6);
        // The screen read ignores it: it always returns the 13-month window.
        expect((await getForecast(prisma, query)).items[0]!.sales_history).toHaveLength(13);

        const report = await reportRows({ scope: "ALL", query: { ...PERIOD, search: fg.sku, sales_history_view: 6 }, columns: ["fg_code", "sales-history"] });
        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "ACT Mei 2026", "ACT Jun 2026", "ACT Jul 2026", "ACT Agu 2026", "ACT Sep 2026", "ACT Okt 2026"]);
        expect(report.history_periods).toHaveLength(6);
        expect(Object.values(report.rows[0] ?? {}).at(-1)).toBe(800);
        // Without the field the report keeps the Forecast Settings months.
        const settingsReport = await reportRows({ scope: "ALL", query: { ...PERIOD, search: fg.sku }, columns: ["fg_code", "sales-history"] });
        expect(settingsReport.columns.map((column) => column.label)).toEqual(["SKU", "ACT Agu 2026", "ACT Sep 2026", "ACT Okt 2026"]);
        const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD, search: fg.sku, sales_history_view: 12 }, columns: ["fg_code", "sales-history"] })).toString("utf8");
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
        const outletOf = (slug: string) => desc.items.find((row) => row.item_id === slug)!.safety_stock_outlet;
        // Without Outlet Sales in the environment: HIGH = 100 + 200 = 300, LOW = 250.
        expect(outletOf(high.id)).toBe(0);
        expect(outletOf(low.id)).toBe(0);
        expect(desc.items.map((row) => [row.sku, row.need_produce])).toEqual([[high.sku, 300], [low.sku, 250]]);
        expect(desc.total).toBe(2);

        const asc = await getForecast(prisma, { ...query, sortOrder: "asc" });
        expect(asc.items.map((row) => row.sku)).toEqual([low.sku, high.sku]);

        const paged = await getForecast(prisma, { ...query, sortOrder: "desc", take: 1, page: 2 });
        expect(paged.items.map((row) => row.sku)).toEqual([low.sku]);
        expect(paged.total).toBe(2);

        await pinSetting({ sales_history_months: 3, percentage: 0 });
        const off = await getForecast(prisma, { ...query, sortOrder: "desc" });
        expect(off.items.map((row) => [row.sku, row.need_produce])).toEqual([[low.sku, 250], [high.sku, 100]]);
    });

    test("N2: sortBy=need_produce applies the same addition decision as the list; the order flips when it is wrong", async () => {
        // Old rule (addition for every FG): HIGH = 100 + 200 = 300 > LOW = 250. Method rule: HIGH 100 < LOW 250.
        const high = await createFixture("DEC-HIGH", { m1: 100, m2: 0, stock: 0, salesOctober: 1000, model: "LINEAR_REGRESSION" });
        const low = await createFixture("DEC-LOW", { m1: 250, m2: 0, stock: 0, salesOctober: 0 });
        const query = { ...PERIOD, search: `${FG_PREFIX}DEC-`, sortBy: "need_produce" as const, sortOrder: "desc" as const };

        const sorted = await getForecast(prisma, query);
        expect(sorted.items.map((row) => [row.sku, row.need_produce])).toEqual([[low.sku, 250], [high.sku, 100]]);
        const listed = await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}DEC-` });
        for (const row of sorted.items) expect(listed.items.find((entry) => entry.sku === row.sku)?.need_produce).toBe(row.need_produce);
    });
});

type WindowRow = { month: number; year: number; model: "PERCENTAGE" | "LINEAR_REGRESSION"; base: number; status?: "DRAFT" | "FINALIZED"; snapshot?: boolean };
type SalesMonth = { year: number; month: number; qty: number };

/** An FG with one forecast row per entry of `rows` (the first row is actionable), opening stock, optional Sales per month, and an optional forecast group. */
async function createWindowFixture(suffix: string, rows: WindowRow[], options: { stock: number; sales?: SalesMonth | SalesMonth[]; isOthers?: boolean; groupId?: string; toko?: boolean }) {
    const code = `${FG_PREFIX}${suffix}`;
    // Toko 120 comes from a real Outlet Sales row of the FG (useToko), never from a stub.
    if (options.toko) await outletSales!.addProducts([code]);
    const fg = await createFgItem(code, { name: `FG safety addition ${suffix}`, isOthers: options.isOthers ?? false });
    if (options.groupId) await prisma.finishGoodForecastParam.create({ data: { item_id: fg.id, item_type: "FG", forecast_group_id: options.groupId } });
    for (const [index, row] of rows.entries()) {
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: row.month, year: row.year, model_used: row.model, status: row.status ?? "DRAFT",
                base_forecast: new Prisma.Decimal(row.base), final_forecast: new Prisma.Decimal(row.base), need_produce: new Prisma.Decimal(0),
                is_actionable: index === 0, forecast_for: monthDate(row.month, row.year), generated_in: monthDate(11, 2026),
                ...(row.snapshot === undefined ? {} : { is_others_snapshot: row.snapshot }),
            },
        });
    }
    if (options.stock > 0) await setStock(fg.id, options.stock);
    const sales = options.sales === undefined ? [] : Array.isArray(options.sales) ? options.sales : [options.sales];
    if (sales.length > 0) {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix.replaceAll("-", "_")}`, name: "FG safety addition", created_by: ACTOR } });
        await prisma.itemIssuance.createMany({ data: sales.map((entry) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: entry.year, month: entry.month, qty: entry.qty, created_by: ACTOR })) });
    }
    return fg;
}

const storedForecastRows = (fgId: string) => prisma.forecast.findMany({ where: { item_id: fgId, item_type: "FG" }, orderBy: [{ year: "asc" }, { month: "asc" }] });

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

        const list = (await getForecast(prisma, { ...THREE_MONTHS, search: fg.sku })).items.find((row) => row.item_id === fg.id)!;
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 3);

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
        const readMonths = async () => (await getForecast(prisma, { ...THREE_MONTHS, search: fg.sku })).items[0]!;
        const storedBefore = await storedForecastRows(fg.id);

        const before = await readMonths();
        await pinSetting({ sales_history_months: 3, percentage: 30 });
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

        const listed = (await getForecast(prisma, { ...PERIOD, search })).items.find((row) => row.item_id === mixed.id)!;
        expect(listed.safety_stock_outlet).toBe(0);
        expect(listed.safety_stock_warehouse).toBe(160);
        expect(listed.monthly_data.map((month) => month.safety_addition)).toEqual([0, 160]);
        expect(listed.monthly_data.map((month) => month.gross_forecast)).toEqual([1000, 1060]);
        expect(listed.monthly_data.map((month) => month.final_forecast)).toEqual([500, 1060]);
        expect(listed.need_produce).toBe(500);
        expect(listed.total_forecast).toBe(1560);
        expect(listed.total_demand).toBe(1560);

        const desc = await getForecast(prisma, { ...PERIOD, search, sortBy: "need_produce", sortOrder: "desc" });
        expect(desc.items.map((row) => [row.sku, row.need_produce])).toEqual([[sibling.sku, 600], [mixed.sku, 500]]);
        const asc = await getForecast(prisma, { ...PERIOD, search, sortBy: "need_produce", sortOrder: "asc" });
        expect(asc.items.map((row) => [row.sku, row.need_produce])).toEqual([[mixed.sku, 500], [sibling.sku, 600]]);
    });

    test("AC30: a window that starts in January 2027 adds Gudang 180 from December 2026 Sales to Jan and Feb (BR2, BR24)", async () => {
        // ROUND(Sales Dec 2026 900 × 20%) = 180. Toko 0: no Outlet Sales file for December.
        const fg = await createWindowFixture("AC30", [
            { month: 1, year: 2027, model: "PERCENTAGE", base: 900 },
            { month: 2, year: 2027, model: "PERCENTAGE", base: 950 },
        ], { stock: 0, sales: { year: 2026, month: 12, qty: 900 } });
        const period = { start_month: 1, start_year: 2027, horizon: 2 };

        const list = (await getForecast(prisma, { ...period, search: fg.sku })).items.find((row) => row.item_id === fg.id)!;
        const detail = await getForecastDetail(prisma, fg.id, 1, 2027, 2);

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

    const MONTHS = [[11, 2026, 300], [12, 2026, 90], [1, 2027, 95], [2, 2027, 95]] as const;
    const forecastData = (index: number, month: number, year: number, final: number, owner: { item_id: string; item_type: "FG" } | { fg_id: string }) => ({
        ...owner, month, year, model_used: "LINEAR_REGRESSION" as const, status: "DRAFT" as const,
        base_forecast: new Prisma.Decimal(index === 0 ? 200 : final), final_forecast: new Prisma.Decimal(final),
        additional_ratio: new Prisma.Decimal(index === 0 ? 10 : 0), is_actionable: index === 0,
        forecast_for: monthDate(month, year), generated_in: monthDate(11, 2026),
    });

    test("FG X keeps M1 300, Safety Stock FC 70, Total Demand 580, and Need Produce 300 on the list and the detail (unchanged by T6, on an FG item)", async () => {
        const code = `${FG_PREFIX}MS-AC11`;
        const fg = await createFgItem(code, { name: "FG safety addition AC11" });
        for (const [index, [month, year, final]] of MONTHS.entries()) {
            await prisma.forecast.create({ data: forecastData(index, month, year, final, { item_id: fg.id, item_type: "FG" }) });
        }
        await prisma.fGSafetyStock.create({
            data: { item_id: fg.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65, safety_stock_quantity: 70, safety_stock_ratio: 35, additional_ratio: 5 },
        });

        const item = (await getForecast(prisma, { ...NOV_PERIOD, search: code })).items.find((row) => row.item_id === fg.id)!;
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 4);

        for (const row of [item, detail]) {
            expect(row.monthly_data[0]?.final_forecast).toBe(300);
            expect(row).toMatchObject({ safety_stock: 70, total_forecast: 580, total_demand: 580, need_produce: 300 });
        }
    });

    // The BOM projection stays on the old FG rows until S3b (flow.md → Legacy helpers); it reads no item row.
    test("a BOM projection read of an old FG changes no stored row (legacy until S3b)", async () => {
        const code = `${FG_PREFIX}MS-AC11-OLD`;
        const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: "FG safety addition AC11 old", status: "ACTIVE", updated_by: ACTOR } });
        for (const [index, [month, year, final]] of MONTHS.entries()) {
            await prisma.forecast.create({ data: forecastData(index, month, year, final, { fg_id: fg.id }) });
        }
        await prisma.fGSafetyStock.create({
            data: { fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65, safety_stock_quantity: 70, safety_stock_ratio: 35, additional_ratio: 5 },
        });
        const storedRows = async () => ({
            forecasts: await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: [{ year: "asc" }, { month: "asc" }] }),
            safety: await prisma.fGSafetyStock.findMany({ where: { fg_id: fg.id } }),
        });
        const before = await storedRows();

        const projection = (await loadBomProjection(prisma, [fg.id], NOV_PERIOD, new Map(), undefined, new Set([fg.id]))).get(fg.id);

        expect(projection?.grossForecast?.[0]?.amount).toEqual({ available: true, value: 220 });
        expect(projection?.projection.safety_stock).toEqual({ available: true, value: 80 });
        expect(await storedRows()).toEqual(before);
    });
});

// percentage-settings (T8): the list and the detail read the Top 6 and Lainnya scopes (BR1, BR5–BR7, BR13).
describe("Forecast FG read: Safety Stock Gudang per scope (percentage-settings)", () => {
    const TOP6_SCOPE: ScopeValues = { percentage: 20, window: 1, months: 6 };
    const OTHERS_SCOPE: ScopeValues = { percentage: 10, window: 1, months: 1 };
    const pinScopes = (top6: ScopeValues, others: ScopeValues) => pinSetting({ sales_history_months: 3, percentage: 20, top6, others });
    // November 2026 start; month k of the window. An FG created with `toko: true` has a real Outlet Sales row: Toko 120; the others have Toko 0.
    beforeEach(useToko);
    const windowMonths = (count: number) => Array.from({ length: count }, (_, index) => ({ month: ((10 + index) % 12) + 1, year: 2026 + Math.floor((10 + index) / 12) }));
    const percentageRows = (bases: number[], extra: Partial<WindowRow> = {}): WindowRow[] =>
        windowMonths(bases.length).map((entry, index) => ({ ...entry, model: "PERCENTAGE" as const, base: bases[index]!, ...extra }));
    const readList = async (code: string, query: { start_month: number; start_year: number; horizon: number; is_others?: boolean }) =>
        (await getForecast(prisma, { ...query, search: code })).items.find((row) => row.sku === code)!;
    const additions = (row: { monthly_data: Array<{ safety_addition?: number }> }) => row.monthly_data.map((month) => month.safety_addition);
    const grossOf = (row: { monthly_data: Array<{ gross_forecast: number | null }> }) => row.monthly_data.map((month) => month.gross_forecast);

    /** A forecast group and one regular FG in it that sold `salesOctober` in M−1; the group's rank follows the sales. */
    async function createGroup(label: string, salesOctober: number) {
        const group = await prisma.forecastGroup.create({ data: { name: `Group ${label}`, name_key: `${GROUP_PREFIX}${label}` } });
        await createWindowFixture(`GRP-${label}`, [], { stock: 0, sales: { year: 2026, month: 10, qty: salesOctober }, groupId: group.id });
        return group;
    }

    test("AC1: a Top 6 FG with Sales Aug–Oct 900, 1,100, 1,000, N 3 and p 30 gets Gudang 300 in the list and the detail", async () => {
        await pinScopes({ percentage: 30, window: 3, months: 6 }, OTHERS_SCOPE);
        const group = await createGroup("AC1", 0);
        const fg = await createWindowFixture("AC1-TOP6", percentageRows([1000, 900, 800]), { stock: 0, groupId: group.id, sales: [
            { year: 2026, month: 8, qty: 900 }, { year: 2026, month: 9, qty: 1100 }, { year: 2026, month: 10, qty: 1000 },
        ] });
        const period = { start_month: 11, start_year: 2026, horizon: 3 };

        const list = await readList(fg.sku, period);
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 3);

        for (const row of [list, detail]) {
            expect(row.safety_stock_warehouse).toBe(300);
            expect(row.safety_stock_warehouse_percentage).toBe(30);
            expect(additions(row)).toEqual([300, 300, 300]);
            expect(grossOf(row)).toEqual([1300, 1200, 1100]);
        }
    });

    test("AC3: a January period with N 3 reads October–December of the previous year, and no older month", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 30, window: 3, months: 3 });
        const code = `${FG_PREFIX}AC3-JAN`;
        const fg = await createFgItem(code, { name: "FG safety addition AC3 January" });
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2027, model_used: "PERCENTAGE", status: "DRAFT",
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                is_actionable: true, forecast_for: monthDate(1, 2027), generated_in: monthDate(1, 2027),
            },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}AC3_JAN`, name: "FG safety addition", created_by: ACTOR } });
        // 131, 132, 132 → 395 × 30 ÷ 300 = 39.5 → 40. September 2026 (9000) is outside the window.
        await prisma.itemIssuance.createMany({ data: [
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 10, qty: 131, created_by: ACTOR },
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 11, qty: 132, created_by: ACTOR },
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 12, qty: 132, created_by: ACTOR },
            { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 9, qty: 9000, created_by: ACTOR },
        ] });

        const list = await readList(code, { start_month: 1, start_year: 2027, horizon: 1 });
        const detail = await getForecastDetail(prisma, fg.id, 1, 2027, 1);

        for (const row of [list, detail]) {
            expect(row.safety_stock_warehouse).toBe(40);
            expect(row.sales_history.at(-1)).toEqual({ month: 12, year: 2026, actual_sales: 132 });
        }
    });

    test("AC4: a Lainnya FG with n 3 and a window of 6 months has gross 1,280 in M1–M3 and 1,000 in M4–M6; Total Fc 6,840", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 3 });
        // Common data: Toko 120 from an Outlet Sales file, Gudang 160 = 20 % of Sales 800.
        const fg = await createWindowFixture("AC4", percentageRows(Array(6).fill(1000)), { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, toko: true });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 6 });

        expect([row.safety_stock_outlet, row.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
        expect(grossOf(row)).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
        expect(additions(row)).toEqual([280, 280, 280, 0, 0, 0]);
        expect(row.total_forecast).toBe(6840);
        expect(grossOf(await getForecastDetail(prisma, fg.id, 11, 2026, 6))).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
    });

    test("AC5: the same FG in a group of rank 4 with Top 6 n 6 gets 1,280 in every month; at rank 7 it takes the Lainnya values", async () => {
        await pinScopes({ percentage: 20, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
        const group = await createGroup("AC5-FG", 0);
        const fg = await createWindowFixture("AC5", percentageRows(Array(6).fill(1000)), { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, groupId: group.id, toko: true });
        for (const [label, qty] of [["AC5-A", 5000], ["AC5-B", 4000], ["AC5-C", 3000]] as const) await createGroup(label, qty);
        const period = { start_month: 11, start_year: 2026, horizon: 6 };

        const rank4 = await readList(fg.sku, period);
        expect(rank4.forecast_group_rank).toBe(4);
        expect([rank4.safety_stock_outlet, rank4.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
        expect(grossOf(rank4)).toEqual(Array(6).fill(1280));
        expect(rank4.total_forecast).toBe(7680);
        expect(grossOf(await getForecastDetail(prisma, fg.id, 11, 2026, 6))).toEqual(Array(6).fill(1280));

        for (const [label, qty] of [["AC5-D", 2900], ["AC5-E", 2800], ["AC5-F", 2700]] as const) await createGroup(label, qty);
        const rank7 = await readList(fg.sku, period);
        expect(rank7.forecast_group_rank).toBe(7);
        expect(grossOf(rank7)).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
        expect(rank7.total_forecast).toBe(6840);
        expect(grossOf(await getForecastDetail(prisma, fg.id, 11, 2026, 6))).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
    });

    test("AC6: a Top 6 FG with n 6 and a window of 4 months gets 280 in each of the 4 months", async () => {
        await pinScopes({ percentage: 20, window: 1, months: 6 }, OTHERS_SCOPE);
        const group = await createGroup("AC6", 0);
        const fg = await createWindowFixture("AC6", percentageRows(Array(4).fill(1000)), { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, groupId: group.id, toko: true });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 4 });

        expect([row.safety_stock_outlet, row.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
        expect(additions(row)).toEqual([280, 280, 280, 280]);
        expect(additions(await getForecastDetail(prisma, fg.id, 11, 2026, 4))).toEqual([280, 280, 280, 280]);
    });

    test("AC7: an FG without a forecast group takes the Lainnya percentage, sales window, and n", async () => {
        await pinScopes({ percentage: 50, window: 3, months: 12 }, { percentage: 20, window: 2, months: 2 });
        // Window 2 reads Sep and Oct: (1,000 + 800) × 20 ÷ 200 = 180 for n 2. Top 6 would give 50 % of 3 months.
        const fg = await createWindowFixture("AC7", percentageRows(Array(4).fill(1000)), { stock: 0, toko: true, sales: [
            { year: 2026, month: 9, qty: 1000 }, { year: 2026, month: 10, qty: 800 }, { year: 2026, month: 8, qty: 6000 },
        ] });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 4 });

        expect(row.forecast_group_rank).toBeNull();
        expect([row.safety_stock_outlet, row.safety_stock_warehouse]).toEqual([TOKO_120, 180]);
        expect(additions(row)).toEqual([300, 300, 0, 0]);
        expect(additions(await getForecastDetail(prisma, fg.id, 11, 2026, 4))).toEqual([300, 300, 0, 0]);
    });

    test("AC9: a FINALIZED period follows Lainnya n 3 → 2 on the next read; no forecast row changes", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("AC9", percentageRows(Array(6).fill(1000), { status: "FINALIZED", snapshot: false }), { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
        const storedBefore = await storedForecastRows(fg.id);
        const period = { start_month: 11, start_year: 2026, horizon: 6 };

        expect(grossOf(await readList(fg.sku, period))).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 2 });
        const after = await readList(fg.sku, period);

        expect(grossOf(after)).toEqual([1280, 1280, 1000, 1000, 1000, 1000]);
        expect(grossOf(await getForecastDetail(prisma, fg.id, 11, 2026, 6))).toEqual([1280, 1280, 1000, 1000, 1000, 1000]);
        expect(await storedForecastRows(fg.id)).toEqual(storedBefore);
    });

    test("AC27: Lainnya n 2 with M1 MODEL and M2–M3 PERCENTAGE: only M2 gets 280; M1 and M3 get 0", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 2 });
        const [m1, m2, m3] = percentageRows([1000, 1000, 1000]);
        const fg = await createWindowFixture("AC27", [{ ...m1!, model: "LINEAR_REGRESSION" }, m2!, m3!], { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, toko: true });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 3 });

        expect(additions(row)).toEqual([0, 280, 0]);
        expect(grossOf(row)).toEqual([1000, 1280, 1000]);
        expect(additions(await getForecastDetail(prisma, fg.id, 11, 2026, 3))).toEqual([0, 280, 0]);
    });

    test("BR6: an unfiltered list resolves a regular FG with no M1 row and PERCENTAGE M2–M3 at n 2: only M2 gets the addition", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 2 });
        const [, m2, m3] = percentageRows([1000, 1000, 1000]);
        // No M1 row: the gap still counts as month 1 toward n (flow: k counts every window month), so M3 is beyond n.
        const fg = await createWindowFixture("B3-NO-M1", [m2!, m3!], { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
        const period = { start_month: 11, start_year: 2026, horizon: 3 };

        // The unfiltered list (no search) is the branch under test; the detail needs an M1 row and answers 404 without one.
        const list = (await getForecast(prisma, period)).items.find((row) => row.sku === fg.sku)!;

        expect([list.safety_stock_outlet, list.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
        expect(additions(list)).toEqual([0, 280, 0]);
        expect(list.monthly_data[1]?.gross_forecast).toBe(1280);
        expect(list.monthly_data[2]?.gross_forecast).toBe(1000);
    });

    test("AC26: a Lainnya FG with Sales M−1 800 and a window of 4 months has Gudang 160, 160, 160, 0 (backfill defaults: n 3)", async () => {
        await pinScopes({ percentage: 20, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("AC26", percentageRows(Array(4).fill(1000)), { stock: 0, sales: { year: 2026, month: 10, qty: 800 } });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 4 });

        expect(additions(row)).toEqual([160, 160, 160, 0]);
        expect(additions(await getForecastDetail(prisma, fg.id, 11, 2026, 4))).toEqual([160, 160, 160, 0]);
    });

    test("AC18: M1 MODEL final 1,000 and M2 PERCENTAGE gross 900 with stock 500 and n 3: gross 1,000 and 1,180, Need Produce 500", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 3 });
        const [m1, m2, m3, m4] = percentageRows([1000, 900, 800, 700]);
        const fg = await createWindowFixture("AC18", [{ ...m1!, model: "LINEAR_REGRESSION" }, m2!, m3!, m4!], { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, toko: true });

        const row = await readList(fg.sku, { start_month: 11, start_year: 2026, horizon: 4 });

        expect(grossOf(row)).toEqual([1000, 1180, 1080, 700]);
        expect(row.monthly_data[0]?.final_forecast).toBe(500);
        expect(row.need_produce).toBe(500);
        expect(grossOf(await getForecastDetail(prisma, fg.id, 11, 2026, 4))).toEqual([1000, 1180, 1080, 700]);
    });

    test("AC17: a FINALIZED regular FG moved to Others keeps the AC8 additions 280, 280, 280, 0 and Need Produce 780 in the list and the detail", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("AC17-FWD", percentageRows(Array(4).fill(1000), { status: "FINALIZED", snapshot: false }), { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
        const period = { start_month: 11, start_year: 2026, horizon: 4 };
        const before = await readList(fg.sku, period);
        expect(before.need_produce).toBe(780);

        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        const list = await readList(fg.sku, period);
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 4);

        for (const row of [list, detail]) {
            // Toko 120 and Gudang 160 both stay: a reader that kept only one of them would show 660 or 620.
            expect([row.safety_stock_outlet, row.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
            // The four PERCENTAGE rows of AC8 with n 3: a reader that drops n after the move would give M4 an addition too.
            expect(additions(row)).toEqual([280, 280, 280, 0]);
            expect(row.need_produce).toBe(780);
            expect(row.monthly_data[0]).toMatchObject({ gross_forecast: 1280, final_forecast: 780 });
        }
    });

    test("AC17: a FINALIZED Others FG (snapshot true) moved to regular gets addition 0 in the detail and stays 0 in the Others list", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 1, months: 3 });
        // The FG has Toko 120 and Sales 800 (candidate addition 280 if it were regular): the detail must suppress both.
        const fg = await createWindowFixture("AC17-REV", percentageRows([1000, 900], { status: "FINALIZED", snapshot: true }), { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, isOthers: true, toko: true });
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: false } });
        const period = { start_month: 11, start_year: 2026, horizon: 2 };

        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 2);
        const list = await readList(fg.sku, { ...period, is_others: true });

        for (const row of [detail, list]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(0);
            expect(additions(row)).toEqual([0, 0]);
            expect(grossOf(row)).toEqual([1000, 900]);
        }
        expect(detail.need_produce).toBe(500);
    });

    test("AC19: a FINALIZED period reads the live group rank: a high-selling FG moved into a rank 7 group lifts it to Top 6", async () => {
        await pinScopes({ percentage: 20, window: 1, months: 6 }, { percentage: 10, window: 1, months: 1 });
        const group = await createGroup("AC19-G", 0);
        const fg = await createWindowFixture("AC19", percentageRows([1000, 900], { status: "FINALIZED", snapshot: false }), { stock: 0, sales: { year: 2026, month: 10, qty: 800 }, groupId: group.id });
        for (const [label, qty] of [["AC19-A", 9000], ["AC19-B", 8000], ["AC19-C", 2000], ["AC19-D", 1900], ["AC19-E", 1800], ["AC19-F", 1700]] as const) await createGroup(label, qty);
        const period = { start_month: 11, start_year: 2026, horizon: 2 };

        const before = await readList(fg.sku, period);
        expect(before.forecast_group_rank).toBe(7);
        expect(additions(before)).toEqual([80, 0]);

        const mover = await createWindowFixture("AC19-MOVER", [], { stock: 0, sales: { year: 2026, month: 10, qty: 3500 } });
        await prisma.finishGoodForecastParam.create({ data: { item_id: mover.id, item_type: "FG", forecast_group_id: group.id } });
        const after = await readList(fg.sku, period);

        expect(after.forecast_group_rank).toBe(3);
        expect(additions(after)).toEqual([160, 160]);
        expect(additions(await getForecastDetail(prisma, fg.id, 11, 2026, 2))).toEqual([160, 160]);
    });

    test("a report read keeps the months it shows and still loads the whole sales window of its scope (W 6, shown 3)", async () => {
        await pinScopes(TOP6_SCOPE, { percentage: 20, window: 6, months: 3 });
        // Window May–Oct 2026: 1,200 × 3 (May–Jul, not shown), 0, 0, 600 → sum 4,200, count 4 → 4,200 × 20 ÷ 400 = 210.
        const fg = await createWindowFixture("REPORT-W6", percentageRows([1000]), { stock: 0, sales: [
            { year: 2026, month: 5, qty: 1200 }, { year: 2026, month: 6, qty: 1200 }, { year: 2026, month: 7, qty: 1200 }, { year: 2026, month: 10, qty: 600 },
        ] });
        const query = { start_month: 11, start_year: 2026, horizon: 1, search: fg.sku };

        const report = (await getForecast(prisma, query, undefined, { maxRows: 50_000 })).items[0]!;

        expect(report.sales_history.map((entry) => entry.month)).toEqual([8, 9, 10]);
        expect(report.safety_stock_warehouse).toBe(210);
        expect(additions(report)).toEqual([210]);
    });
});

// percentage-settings (T9): the Need Produce sort reads the same scopes as the list (BR9, BR13, D09).
// The old global column is pinned to 0, so a sort that still reads it gives the wrong order.
describe("Need Produce sort per scope (percentage-settings)", () => {
    const PERIOD2 = { start_month: 11, start_year: 2026, horizon: 2 };
    const pinScopes = (top6: ScopeValues, others: ScopeValues) => pinSetting({ sales_history_months: 3, percentage: 0, top6, others });
    const TOP6: ScopeValues = { percentage: 50, window: 1, months: 6 };
    // Two months from November 2026. An FG created with `toko: true` has a real Outlet Sales row: Toko 120; the others have Toko 0.
    beforeEach(useToko);
    const pctRows = (bases: [number, number], extra: Partial<WindowRow> = {}): WindowRow[] => [
        { month: 11, year: 2026, model: "PERCENTAGE", base: bases[0], ...extra },
        { month: 12, year: 2026, model: "PERCENTAGE", base: bases[1], ...extra },
    ];
    const modelRow = (base: number, extra: Partial<WindowRow> = {}): WindowRow[] => [{ month: 11, year: 2026, model: "LINEAR_REGRESSION", base, ...extra }];
    const sortedNeed = async (search: string, extra: { is_others?: boolean } = {}) =>
        (await getForecast(prisma, { ...PERIOD2, search, sortBy: "need_produce", sortOrder: "desc", ...extra })).items.map((row) => [row.sku, row.need_produce]);
    const group = (label: string) => prisma.forecastGroup.create({ data: { name: `Group ${label}`, name_key: `${GROUP_PREFIX}${label}` } });
    /** A group of one FG with Sales M−1; it only fixes the rank of the other groups. */
    const rankFiller = async (label: string, qty: number) => {
        const filler = await group(label);
        await createWindowFixture(`FILL-${label}`, [], { stock: 0, sales: { year: 2026, month: 10, qty }, groupId: filler.id });
    };

    for (const months of [3, 1]) {
        test(`AC10: the AC4 FG with opening stock 500 has M1 final 780 and Need Produce 780 for n ${months}; the sort uses 780`, async () => {
            await pinScopes(TOP6, { percentage: 20, window: 1, months });
            // Toko 120 + Gudang 160: a sort that drops Toko reads 660 and lists the 700 sibling first, like a raw sort (500).
            const fg = await createWindowFixture(`S10-N${months}`, pctRows([1000, 1000]), { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
            const sibling = await createWindowFixture(`S10-N${months}-SIB`, modelRow(700), { stock: 0 });

            const listed = (await getForecast(prisma, { ...PERIOD2, search: fg.sku })).items[0]!;
            expect([listed.safety_stock_outlet, listed.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
            expect(listed.monthly_data[0]).toMatchObject({ gross_forecast: 1280, final_forecast: 780 });
            expect(listed.need_produce).toBe(780);
            expect(await sortedNeed(`${FG_PREFIX}S10-N${months}`)).toEqual([[fg.sku, 780], [sibling.sku, 700]]);
        });
    }

    test("the sort reads the sales window of its scope per batch: W 3 gives 300, a window of 1 month would give 450", async () => {
        await pinScopes({ percentage: 30, window: 3, months: 6 }, { percentage: 20, window: 1, months: 3 });
        const top = await group("S-WIN");
        // Aug–Oct 600, 900, 1,500 → 3,000 × 30 ÷ 300 = 300. Need Produce = 1,000 + 300.
        const fg = await createWindowFixture("SWIN", pctRows([1000, 1000]), { stock: 0, groupId: top.id, sales: [
            { year: 2026, month: 8, qty: 600 }, { year: 2026, month: 9, qty: 900 }, { year: 2026, month: 10, qty: 1500 },
        ] });
        // The siblings share the group: the grouped order puts a group before an FG without one, and the Need Produce sort decides inside it.
        const high = await createWindowFixture("SWIN-HIGH", modelRow(1400), { stock: 0, groupId: top.id });
        const mid = await createWindowFixture("SWIN-MID", modelRow(1100), { stock: 0, groupId: top.id });

        const listed = (await getForecast(prisma, { ...PERIOD2, search: fg.sku })).items[0]!;
        expect(listed.forecast_group_rank).toBe(1);
        expect(listed.need_produce).toBe(1300);
        expect(await sortedNeed(`${FG_PREFIX}SWIN`)).toEqual([[high.sku, 1400], [fg.sku, 1300], [mid.sku, 1100]]);
    });

    test("AC17: a FINALIZED regular FG moved to Others keeps Need Produce 780 in the regular sort", async () => {
        await pinScopes(TOP6, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("S17-FWD", pctRows([1000, 900], { status: "FINALIZED", snapshot: false }), { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
        const sibling = await createWindowFixture("S17-FWD-SIB", modelRow(700, { status: "FINALIZED", snapshot: false }), { stock: 0 });
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });

        expect(await sortedNeed(`${FG_PREFIX}S17-FWD`)).toEqual([[fg.sku, 780], [sibling.sku, 700]]);
    });

    test("AC17: a FINALIZED Others FG (snapshot true) moved to regular gets no addition in the Others sort", async () => {
        await pinScopes(TOP6, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("S17-REV", pctRows([1000, 900], { status: "FINALIZED", snapshot: true }), { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, isOthers: true, toko: true });
        const sibling = await createWindowFixture("S17-REV-SIB", modelRow(700, { status: "FINALIZED", snapshot: true }), { stock: 0, isOthers: true });
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: false } });

        // Need Produce 500 without the candidate addition 280: the 700 sibling comes first.
        expect(await sortedNeed(`${FG_PREFIX}S17-REV`, { is_others: true })).toEqual([[sibling.sku, 700], [fg.sku, 500]]);
    });

    test("AC18: M1 MODEL final 1,000 and M2 PERCENTAGE with stock 500 sorts by Need Produce 500", async () => {
        await pinScopes(TOP6, { percentage: 20, window: 1, months: 3 });
        const fg = await createWindowFixture("S18", [
            { month: 11, year: 2026, model: "LINEAR_REGRESSION", base: 1000 },
            { month: 12, year: 2026, model: "PERCENTAGE", base: 900 },
        ], { stock: 500, sales: { year: 2026, month: 10, qty: 800 }, toko: true });
        const sibling = await createWindowFixture("S18-SIB", modelRow(600), { stock: 0 });

        expect(await sortedNeed(`${FG_PREFIX}S18`)).toEqual([[sibling.sku, 600], [fg.sku, 500]]);
    });

    describe("AC29: the sort orders by the shown value of each scope", () => {
        /** X: stored gross 1,000, no sales. Y: stored gross 950, Sales M−1 800. Both PERCENTAGE in M1, stock 500. */
        const createPair = async (label: string, groupId?: string) => {
            const x = await createWindowFixture(`${label}-X`, pctRows([1000, 0]), { stock: 500, groupId });
            const y = await createWindowFixture(`${label}-Y`, pctRows([950, 0]), { stock: 500, groupId, sales: { year: 2026, month: 10, qty: 800 } });
            return { x, y };
        };

        test("a Lainnya group (rank 7), p 20 and N 1: Y has Need Produce 610 and comes before X with 500", async () => {
            await pinScopes({ percentage: 30, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
            for (const [label, qty] of [["A", 9000], ["B", 8000], ["C", 7000], ["D", 6000], ["E", 5000], ["F", 4000]] as const) await rankFiller(`S29-${label}`, qty);
            const shared = await group("S29-LAINNYA");
            const { x, y } = await createPair("S29A", shared.id);

            const listed = (await getForecast(prisma, { ...PERIOD2, search: `${FG_PREFIX}S29A-` })).items;
            expect(listed.every((row) => row.forecast_group_rank === 7)).toBe(true);
            expect(await sortedNeed(`${FG_PREFIX}S29A-`)).toEqual([[y.sku, 610], [x.sku, 500]]);
        });

        test("a Top 6 group with p 30: Y = 950 + 240 − 500 = 690 and the order is the same", async () => {
            await pinScopes({ percentage: 30, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
            const shared = await group("S29-TOP");
            const { x, y } = await createPair("S29B", shared.id);

            expect(await sortedNeed(`${FG_PREFIX}S29B-`)).toEqual([[y.sku, 690], [x.sku, 500]]);
        });

        test("an FG without a forecast param row takes Lainnya and sorts first; a fallback of 0 would put it last", async () => {
            await pinScopes({ percentage: 30, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
            const { x, y } = await createPair("S29C");
            // Y has no param row at all. X has a param row without a forecast group.
            await prisma.finishGoodForecastParam.create({ data: { item_id: x.id, item_type: "FG" } });

            expect(await sortedNeed(`${FG_PREFIX}S29C-`)).toEqual([[y.sku, 610], [x.sku, 500]]);
        });
    });

    test("D09: the sort runs the same number of raw queries, issuance groupBy calls, settings reads, and Outlet lookups for 1 FG and for 8 FG", async () => {
        await pinScopes(TOP6, { percentage: 20, window: 3, months: 3 });
        // Four measured query families of the safety context: the rank and period SQL ($queryRaw), the issuance batches
        // (itemIssuance.groupBy), the settings singleton (forecastSetting reads), and the valid-Outlet lookups (outlet.findMany).
        const counted = () => {
            const calls = { raw_sql: 0, issuance_groups: 0, settings_reads: 0, outlet_lookups: 0 };
            const counting = <T extends object>(delegate: T, family: keyof typeof calls, methods: readonly string[]): T => new Proxy(delegate, {
                get: (target, property) => {
                    const value: unknown = Reflect.get(target, property);
                    if (typeof property !== "string" || !methods.includes(property) || typeof value !== "function") return value;
                    return (...args: unknown[]) => { calls[family] += 1; return Reflect.apply(value, target, args); };
                },
            });
            const db = new Proxy(prisma, {
                get: (target, property) => {
                    if (property === "itemIssuance") return counting(target.itemIssuance, "issuance_groups", ["groupBy"]);
                    if (property === "forecastSetting") return counting(target.forecastSetting, "settings_reads", ["findUnique", "findUniqueOrThrow", "findFirst", "findMany"]);
                    if (property === "outlet") return counting(target.outlet, "outlet_lookups", ["findMany"]);
                    const value: unknown = Reflect.get(target, property);
                    if (property !== "$queryRaw" || typeof value !== "function") return value;
                    return (...args: unknown[]) => { calls.raw_sql += 1; return Reflect.apply(value, target, args); };
                },
            });
            return { db, calls };
        };
        const run = async (search: string) => {
            const probe = counted();
            await getForecast(probe.db, { ...PERIOD2, search, sortBy: "need_produce", sortOrder: "desc" });
            return probe.calls;
        };
        for (let index = 0; index < 8; index += 1) {
            await createWindowFixture(`D09-${index}`, pctRows([1000, 900]), { stock: 0, toko: true, sales: { year: 2026, month: 10, qty: 100 + index } });
        }

        const one = await run(`${FG_PREFIX}D09-0`);
        const eight = await run(`${FG_PREFIX}D09-`);

        // Each family is live in the one-FG run, so an equal count is not an equal zero.
        expect(one.raw_sql).toBeGreaterThan(0);
        expect(one.issuance_groups).toBeGreaterThan(0);
        expect(one.settings_reads).toBeGreaterThan(0);
        expect(one.outlet_lookups).toBeGreaterThan(0);
        expect(eight).toEqual(one);
    });

    test("B1: a group edit between the candidate read and the page read leaves the screen list in one snapshot (BR1, BR8, BR9)", async () => {
        await pinScopes({ percentage: 30, window: 1, months: 6 }, { percentage: 20, window: 1, months: 3 });
        const top = await group("B1-TOP");
        await createWindowFixture("FILL-B1-TOP", [], { stock: 0, sales: { year: 2026, month: 10, qty: 9000 }, groupId: top.id });
        for (const [label, qty] of [["B", 8000], ["C", 7000], ["D", 6000], ["E", 5000], ["F", 4000]] as const) await rankFiller(`B1-${label}`, qty);
        const shared = await group("B1-SHARED");
        // Y sits in a Lainnya group (rank 7): Need Produce 610. X has no group: Need Produce 500.
        const y = await createWindowFixture("B1-Y", pctRows([950, 0]), { stock: 500, groupId: shared.id, sales: { year: 2026, month: 10, qty: 800 } });
        const x = await createWindowFixture("B1-X", pctRows([1000, 0]), { stock: 500 });
        const query = { ...PERIOD2, search: `${FG_PREFIX}B1-`, sortBy: "need_produce" as const, sortOrder: "desc" as const, take: 1 };
        expect((await getForecastScreen(query)).items.map((row) => row.sku)).toEqual([y.sku]);

        // The edit commits after the candidate read, on its own connection: X moves into the Top 6 group.
        let edited = false;
        const afterCandidateRead = async (sql: unknown): Promise<void> => {
            const text = Array.isArray(sql) ? sql.join("") : "";
            if (edited || !text.includes("m1_status")) return;
            edited = true;
            await prisma.finishGoodForecastParam.upsert({ where: { item_id: x.id, item_type: "FG" }, create: { item_id: x.id, item_type: "FG", forecast_group_id: top.id }, update: { forecast_group_id: top.id } });
        };
        const hooked = <T extends object>(target: T): T => new Proxy(target, {
            get(source, key, receiver): unknown {
                const value: unknown = Reflect.get(source, key, receiver);
                if (key !== "$queryRaw" || typeof value !== "function") return value;
                return async (...args: unknown[]) => {
                    const rows: unknown = await Reflect.apply(value, source, args);
                    await afterCandidateRead(args[0]);
                    return rows;
                };
            },
        });
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
        // A list read that bypasses the transaction never reaches this hook: `edited` then stays false and the test fails.
        const originalTransaction = prisma.$transaction;
        const boundTransaction = prisma.$transaction.bind(prisma);
        Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof boundTransaction>[1]) =>
            boundTransaction((tx) => fn(hooked(tx)), options));
        try {
            const page = await getForecastScreen(query);

            expect(edited).toBe(true);
            // One snapshot: the page orders by the groups as the candidate read saw them, so Y (grouped) stays first.
            expect(page.items.map((row) => row.sku)).toEqual([y.sku]);
            expect(page.total).toBe(2);
        } finally {
            prisma.$transaction = originalTransaction;
        }
        const stored = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: x.id, item_type: "FG" } });
        expect(stored.forecast_group_id).toBe(top.id);
    });
});

// S8 BR9, AC13: Outlet Safety Stock matches the outlet sales code to the item SKU.
describe("loadForecastItemOutletSafetyStock — match on the item SKU (BR9, AC13)", () => {
    const itemFixture = itemForecastFixture({ prefix: "FGSAI-", extraSkus: ["GOR-30", "GOR-30X"] });
    beforeEach(itemFixture.cleanup);
    afterEach(async () => {
        await outletSales?.restore();
        outletSales = null;
        await itemFixture.cleanup();
    });

    test("AC13: item GOR-30 gets the value of code GOR-30; SKU GOR-30X gets 0", async () => {
        const exact = await itemFixture.createFgItem({ suffix: "x", sku: "GOR-30" });
        const near = await itemFixture.createFgItem({ suffix: "y", sku: "GOR-30X" });
        outletSales = await useOutletSales({ outletCode: "FGSAI-TOKO", months: [{ year: 2026, month: 10 }] });
        await outletSales.addProducts(["GOR-30"]);

        const map = await loadForecastItemOutletSafetyStock(prisma, 2026, 11, 80, [exact.sku, near.sku]);

        expect(map.get(exact.sku)).toBe(TOKO_120);
        expect(map.get(near.sku) ?? 0).toBe(0);
    });
});

describe("Forecast FG temporary view: temporary_view", () => {
    test("list, report, and Need Produce sort read the stored forecast without Toko and Gudang", async () => {
        const high = await createFixture("TMP-HIGH", { m1: 100, m2: 0, stock: 0, salesOctober: 1000 });
        const low = await createFixture("TMP-LOW", { m1: 1000, m2: 900, stock: 800, salesOctober: 0 });
        // Outlet Sales of M−1 matched to the item SKU (S8 BR9): a normal read shows Toko 120, so a flag that is ignored fails here.
        await useToko();
        await outletSales!.addProducts([high.sku, low.sku]);
        const query = { ...PERIOD, search: `${FG_PREFIX}TMP-`, temporary_view: true };

        const list = await getForecast(prisma, query);
        const highRow = list.items.find((row) => row.item_id === high.id)!;
        const lowRow = list.items.find((row) => row.item_id === low.id)!;
        for (const row of [highRow, lowRow]) {
            expect(row.safety_stock_outlet).toBe(0);
            expect(row.safety_stock_warehouse).toBe(0);
            expect(row.monthly_data.every((month) => month.safety_addition === 0)).toBe(true);
        }
        // HIGH without the flag gets Gudang ROUND(1000 × 20%) = 200; with the flag it keeps the stored 100.
        expect(highRow.monthly_data[0]).toMatchObject({ gross_forecast: 100, final_forecast: 100 });
        expect(highRow.need_produce).toBe(100);
        expect(lowRow.monthly_data.map((month) => month.final_forecast)).toEqual([200, 900]);
        expect(lowRow.total_forecast).toBe(1100);
        expect(lowRow.need_produce).toBe(200);

        // The sort follows the same values: LOW 200 before HIGH 100. Without the flag HIGH shows 100 + Toko 120 + Gudang 200 = 420
        // and LOW shows 320, so the order flips and a sort that ignores the flag fails.
        const sorted = await getForecast(prisma, { ...query, sortBy: "need_produce", sortOrder: "desc" });
        expect(sorted.items.map((row) => [row.sku, row.need_produce])).toEqual([[low.sku, 200], [high.sku, 100]]);
        const withSafety = (await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}TMP-` })).items.find((row) => row.item_id === high.id)!;
        expect(withSafety.safety_stock_warehouse).toBe(200);
        expect(withSafety.safety_stock_outlet).toBe(TOKO_120);
        expect(withSafety.monthly_data[0]).toMatchObject({ gross_forecast: 100 + TOKO_120 + 200 });

        // The report request carries the flag too: HIGH keeps 100, not 100 + Gudang 200.
        const csv = (await reportCsv({ scope: "ALL", query, columns: ["fg_code", "total_forecast"] })).toString("utf8");
        expect(csv).toContain(`${high.sku},9901 ml,FGSA-KATEGORI,100\r\n`);
        expect(csv).toContain(`${low.sku},9901 ml,FGSA-KATEGORI,1100\r\n`);
        // The read never stores the addition: the forecast rows keep their base and final values.
        const stored = await prisma.forecast.findMany({ where: { item_id: { in: [high.id, low.id] } }, orderBy: [{ item_id: "asc" }, { month: "asc" }] });
        const storedOf = (id: string) => stored.filter((row) => row.item_id === id).map((row) => [Number(row.base_forecast), Number(row.final_forecast)]);
        expect(storedOf(high.id)).toEqual([[100, 100], [0, 0]]);
        expect(storedOf(low.id)).toEqual([[1000, 1000], [900, 900]]);
    });
});

describe("Forecast FG temporary view: Top 6 safety boost", () => {
    /** One FG of a forecast group with a stored Safety Stock FC row for November 2026 (avg 400, %Safety 200 → 800). */
    async function createBoostFixture(suffix: string, role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE", groupId: string) {
        const fg = await createFixture(suffix, { m1: 1000, m2: 900, stock: 0, salesOctober: 500, safetyPercentage: 200 });
        await prisma.finishGoodForecastParam.update({ where: { item_id: fg.id, item_type: "FG" }, data: { forecast_group_id: groupId, forecast_role: role } });
        await prisma.fGSafetyStock.create({ data: {
            item_id: fg.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 800, safety_stock_ratio: 0,
            z_value_used: 0, avg_forecast: 400,
        } });
        return fg;
    }

    test("a Top 6 MAIN_BOTTLE, VIAL, or ATOMIZER FG reads %Safety + 100: Safety Stock FC = stored + avg, in the list and the CSV", async () => {
        const group = await prisma.forecastGroup.create({ data: { name: "Group BOOST", name_key: `${GROUP_PREFIX}boost` } });
        const main = await createBoostFixture("BST-MB", "MAIN_BOTTLE", group.id);
        const atomizer = await createBoostFixture("BST-ATM", "ATOMIZER", group.id);
        const vial = await createBoostFixture("BST-VIAL", "VIAL", group.id);
        const single = await createBoostFixture("BST-SGL", "SINGLE", group.id);
        const query = { ...PERIOD, search: `${FG_PREFIX}BST-`, temporary_view: true };

        const rows = (await getForecast(prisma, query)).items;
        const rowOf = (slug: string) => rows.find((row) => row.item_id === slug)!;
        for (const fg of [main, atomizer, vial]) {
            expect(rowOf(fg.id).forecast_group_rank).toBe(1);
            // 800 + 400 = 400 × (200 + 100) ÷ 100.
            expect(rowOf(fg.id)).toMatchObject({ safety_percentage: 300, safety_stock: 1200, total_demand: 1900 + 1200 });
        }
        expect(rowOf(single.id)).toMatchObject({ safety_percentage: 200, safety_stock: 800, total_demand: 1900 + 800 });

        // Without the flag Forecast FG keeps the stored values.
        const plain = (await getForecast(prisma, { ...PERIOD, search: `${FG_PREFIX}BST-` })).items.find((row) => row.item_id === main.id)!;
        expect(plain).toMatchObject({ safety_percentage: 200, safety_stock: 800 });

        const csv = (await reportCsv({ scope: "ALL", query, columns: ["fg_code", "safety_stock"] })).toString("utf8");
        expect(csv).toContain(`${main.sku},9901 ml,FGSA-KATEGORI,1200\r\n`);
        expect(csv).toContain(`${single.sku},9901 ml,FGSA-KATEGORI,800\r\n`);
        const stored = await prisma.fGSafetyStock.findMany({ where: { item_id: { in: [main.id, atomizer.id, vial.id] } } });
        expect(stored.map((row) => Number(row.safety_stock_quantity))).toEqual([800, 800, 800]);
    });

    test("a group outside the Top 6 gets no boost", async () => {
        // Seven groups with more sales take ranks 1–7; the boost group is rank 8.
        for (let index = 0; index < 7; index += 1) {
            const top = await prisma.forecastGroup.create({ data: { name: `Group TOP${index}`, name_key: `${GROUP_PREFIX}top${index}` } });
            const fg = await createFixture(`BST-TOP${index}`, { m1: 10, m2: 10, stock: 0, salesOctober: 10_000 });
            await prisma.finishGoodForecastParam.create({ data: { item_id: fg.id, item_type: "FG", forecast_group_id: top.id, forecast_role: "MAIN_BOTTLE" } });
        }
        const group = await prisma.forecastGroup.create({ data: { name: "Group LOW", name_key: `${GROUP_PREFIX}low` } });
        const main = await createBoostFixture("BST-LOW", "MAIN_BOTTLE", group.id);

        const row = (await getForecast(prisma, { ...PERIOD, search: main.sku, temporary_view: true })).items[0]!;
        expect(row.forecast_group_rank).toBe(8);
        expect(row).toMatchObject({ safety_percentage: 200, safety_stock: 800 });
    });
});
