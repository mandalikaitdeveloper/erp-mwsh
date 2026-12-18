import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import prisma from "../../../config/prisma.js";
import { QueryOutletSafetyStockSchema, type QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { detail, summary } from "../../../modules/application/outlet/safety-stock/safety-stock.service.js";
import { jakartaToday } from "../../../modules/application/outlet/safety-stock/safety-stock.utils.js";

const prefix = "OSS-";
const otherCategorySlug = "oss-other";
const itemRefSlug = "oss-item";
const ITEM_SIZE = 9931;
let root = "";
const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;

// November 2026 owns four weeks (2–8, 9–15, 16–22, 23–29 Nov) and needs no neighbor files.
const novRows = [
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-03", quantity: 11 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-10", quantity: 9 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-17", quantity: 15 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-24", quantity: 10 },
    { outlet_code: `${prefix}B`, product_code: `${prefix}FG-1`, date: "2026-11-05", quantity: 0 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-2`, date: "2026-11-04", quantity: 7 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-3`, date: "2026-11-04", quantity: 3 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-4`, date: "2026-11-04", quantity: 5 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-30", quantity: 4 },
];

const query = (overrides: Record<string, string> = {}): QueryOutletSafetyStockDTO =>
    QueryOutletSafetyStockSchema.parse({ month: "11", year: "2026", ...overrides });

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "outlet-safety-"));
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    await mkdir(join(root, "sales"));
    await writeFile(join(root, "sales/2026-11.json"), JSON.stringify(novRows));
    await prisma.outlet.createMany({ data: [
        { code: `${prefix}A`, slug: "oss-a", name: "Toko A" },
        { code: `${prefix}B`, slug: "oss-b", name: "Toko B" },
        { code: `${prefix}DEL`, slug: "oss-del", name: "Toko Tutup", deleted_at: new Date() },
    ] });
    // S10 BR4: Safety Stock reads FG items. The outlet sales code is the item SKU.
    const [itemCategory, otherCategory, itemUnit, itemSize] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: itemRefSlug }, update: {}, create: { slug: itemRefSlug, name: "OSS ITEM" } }),
        prisma.itemCategory.upsert({ where: { slug: otherCategorySlug }, update: {}, create: { slug: otherCategorySlug, name: "OSS OTHER" } }),
        prisma.unit.upsert({ where: { slug: itemRefSlug }, update: {}, create: { slug: itemRefSlug, name: "OSS ITEM UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: ITEM_SIZE }, update: {}, create: { size: ITEM_SIZE } }),
    ]);
    const fg = (code: string, name: string, extra: object = {}) => ({
        sku: `${prefix}${code}`, type: "FG" as const, name, category_id: itemCategory.id, unit_id: itemUnit.id, size_id: itemSize.id, gender: "WOMEN" as const, updated_by: prefix, ...extra,
    });
    await prisma.item.createMany({ data: [
        fg("FG-1", "FG Satu"),
        fg("FG-2", "FG Dua", { status: "DISCONTINUE", category_id: otherCategory.id }),
        fg("FG-3", "FG Tiga", { is_others: true, deleted_at: new Date() }),
        fg("FG-4", "FG Empat", { status: "NEW_LAUNCHING", is_others: true, category_id: otherCategory.id }),
        // An RM item and a legacy finish_goods row never match a sales code (BR4).
        { sku: `${prefix}RM-1`, type: "RM" as const, name: "RM Satu", category_id: itemCategory.id, unit_id: itemUnit.id, updated_by: prefix },
    ] });
    await prisma.finishGood.create({ data: { code: `${prefix}FG-LEGACY`, slug: "oss-fg-legacy", name: "FG Legacy" } });
    const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${prefix}FG-1` } });
    await prisma.finishGoodForecastParam.create({ data: { item_id: item.id, item_type: "FG" } });
});

afterAll(async () => {
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await prisma.outlet.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.itemCategory.deleteMany({ where: { slug: itemRefSlug } });
    await prisma.unit.deleteMany({ where: { slug: itemRefSlug } });
    await prisma.finishGoodSize.deleteMany({ where: { size: ITEM_SIZE } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.itemCategory.deleteMany({ where: { slug: otherCategorySlug } });
    await rm(root, { recursive: true, force: true });
});

test("detail computes SS per outlet × FG, keeps zero-quantity pairs, and reconciles boundary sales", async () => {
    const result = await detail(query());
    expect(result.has_data).toBe(true);
    expect(result.weeks.map((week) => week.start)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
    // Weeks ending after today (Jakarta) are incomplete by design; the flag must follow the clock, not a fixed date.
    const today = jakartaToday(new Date());
    expect(result.weeks.map((week) => week.incomplete)).toEqual(result.weeks.map((week) => week.end > today));
    // FG-1 is ACTIVE and in default scope. FG-2 (DISCONTINUE) and FG-3 (soft-deleted) are excluded by default.
    expect(result.data.map((row) => `${row.product_code}|${row.outlet_code}`)).toEqual([`${prefix}FG-1|${prefix}A`, `${prefix}FG-1|${prefix}B`]);
    const first = result.data[0]!;
    expect(first.weeks).toEqual([11, 9, 15, 10]);
    expect(first.safety_stock).toBe(2);
    expect(first.insufficient_history).toBe(false);
    const zero = result.data[1]!;
    expect(zero.safety_stock).toBe(0);
    expect(zero.buffer_weeks).toBeNull();
    expect(zero.insufficient_history).toBe(true);
    // 30 Nov belongs to the December week, so it is in the calendar file total but not in November's weeks.
    expect(result.reconciliation).toEqual({ calendar_month_sales: 49, counted_week_sales: 45, delta: -4 });
    // FG-3 is soft-deleted in master, so it is excluded and counted as unknown.
    expect(result.excluded_unknown_products).toBe(1);
    expect(result.z_value).toBeCloseTo(0.8416212335729143, 12);
});

test("detail includes discontinued FG only when the status filter asks for it", async () => {
    const result = await detail(query({ status: "DISCONTINUE" }));
    expect(result.data.map((row) => row.product_code)).toEqual([`${prefix}FG-2`]);
    expect(result.data[0]!.product_status).toBe("DISCONTINUE");
});

test("category and outlet filters apply to detail, while summary ignores the outlet filter explicitly", async () => {
    const byCategory = await detail(query({ category_slug: itemRefSlug }));
    expect(new Set(byCategory.data.map((row) => row.product_code))).toEqual(new Set([`${prefix}FG-1`]));
    const byOutlet = await detail(query({ outlet_code: `${prefix}B` }));
    expect(byOutlet.data.map((row) => row.outlet_code)).toEqual([`${prefix}B`]);
    const aggregated = await summary(query({ outlet_code: `${prefix}B` }));
    expect(aggregated.query.outlet_code).toBeUndefined();
    const fg1 = aggregated.data.find((row) => row.product_code === `${prefix}FG-1`)!;
    expect(fg1.outlet_count).toBe(2);
});

test("summary sums per-outlet ROUND values and derives ratios from the totals", async () => {
    const result = await summary(query());
    const fg1 = result.data.find((row) => row.product_code === `${prefix}FG-1`)!;
    expect(fg1.total_sales).toBe(45);
    expect(fg1.safety_stock).toBe(2);
    expect(fg1.sales_to_stock_ratio).toBe(22.5);
    expect(fg1.buffer_percentage).toBeCloseTo(4.4444, 3);
    expect(fg1.outlet_count).toBe(2);
});

test("unknown and soft-deleted FG codes are excluded and counted", async () => {
    const orphanDir = join(root, "sales");
    const extra = [...novRows, { outlet_code: `${prefix}A`, product_code: `${prefix}MISSING`, date: "2026-11-06", quantity: 1 }];
    await writeFile(join(orphanDir, "2026-11.json"), JSON.stringify(extra));
    try {
        const result = await detail(query({ status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE", include_others: "true" }));
        expect(result.excluded_unknown_products).toBe(2);
        expect(result.data.some((row) => row.product_code === `${prefix}MISSING`)).toBe(false);
        expect(result.data.some((row) => row.product_code === `${prefix}FG-3`)).toBe(false);
    } finally {
        await writeFile(join(orphanDir, "2026-11.json"), JSON.stringify(novRows));
    }
});

test("AC6: an RM item SKU and a finish_goods row without an item are excluded and counted", async () => {
    const extra = [...novRows,
        { outlet_code: `${prefix}A`, product_code: `${prefix}RM-1`, date: "2026-11-06", quantity: 1 },
        { outlet_code: `${prefix}A`, product_code: `${prefix}FG-LEGACY`, date: "2026-11-06", quantity: 1 },
    ];
    await writeFile(join(root, "sales", "2026-11.json"), JSON.stringify(extra));
    try {
        const result = await detail(query({ status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE" }));
        // FG-3 (Trash), RM-1, and FG-LEGACY.
        expect(result.excluded_unknown_products).toBe(3);
        expect(result.data.map((row) => row.product_code)).not.toContain(`${prefix}RM-1`);
        expect(result.data.map((row) => row.product_code)).not.toContain(`${prefix}FG-LEGACY`);
    } finally {
        await writeFile(join(root, "sales", "2026-11.json"), JSON.stringify(novRows));
    }
});

test("AC7: the default shows ACTIVE only; the status groups come first before a desc product code sort", async () => {
    expect((await detail(query())).data.map((row) => row.product_code)).toEqual([`${prefix}FG-1`, `${prefix}FG-1`]);
    const all = await detail(query({ status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE", sortBy: "product_code", order: "desc" }));
    // By code alone the desc order would be FG-4, FG-2, FG-1.
    expect([...new Set(all.data.map((row) => row.product_code))]).toEqual([`${prefix}FG-1`, `${prefix}FG-4`, `${prefix}FG-2`]);
    const grouped = await summary(query({ status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE", sortBy: "product_code", order: "desc" }));
    expect(grouped.data.map((row) => row.product_status)).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
});

test("AC9: the category filter uses the item category slug", async () => {
    const status = "ACTIVE,NEW_LAUNCHING,DISCONTINUE";
    const first = await detail(query({ status, category_slug: itemRefSlug }));
    expect(new Set(first.data.map((row) => row.product_code))).toEqual(new Set([`${prefix}FG-1`]));
    const second = await detail(query({ status, category_slug: otherCategorySlug }));
    expect(new Set(second.data.map((row) => row.product_code))).toEqual(new Set([`${prefix}FG-2`, `${prefix}FG-4`]));
});

test("AC10: include_others=false hides items with is_others", async () => {
    const status = "ACTIVE,NEW_LAUNCHING,DISCONTINUE";
    const shown = await detail(query({ status, include_others: "true" }));
    expect(shown.data.map((row) => row.product_code)).toContain(`${prefix}FG-4`);
    const hidden = await detail(query({ status, include_others: "false" }));
    expect(hidden.data.map((row) => row.product_code)).not.toContain(`${prefix}FG-4`);
    expect(hidden.data.map((row) => row.product_code)).toContain(`${prefix}FG-2`);
});

test("D09: master lookups use one batch per 1000 codes, not one query per code", async () => {
    // The delegate keeps `findMany` as a plain property, so a wrapper counts the calls that the service makes.
    const delegate = prisma.item as unknown as { findMany: (...args: unknown[]) => unknown };
    const original = delegate.findMany;
    let calls = 0;
    delegate.findMany = (...args) => { calls += 1; return original.apply(delegate, args); };
    try {
        await detail(query());
        expect(calls).toBe(1);
    } finally {
        delegate.findMany = original;
    }
});

test("D09: more than 1000 distinct codes use ceil(n / 1000) item lookups", async () => {
    // March 2026 has its own file, so the November fixture stays untouched.
    const rows = Array.from({ length: 2501 }, (_, index) => ({
        outlet_code: `${prefix}A`, product_code: `${prefix}BULK-${index}`, date: "2026-03-10", quantity: 1,
    }));
    await writeFile(join(root, "sales", "2026-03.json"), JSON.stringify(rows));
    const delegate = prisma.item as unknown as { findMany: (...args: unknown[]) => unknown };
    const original = delegate.findMany;
    let calls = 0;
    delegate.findMany = (...args) => { calls += 1; return original.apply(delegate, args); };
    try {
        await detail(query({ month: "3", year: "2026" }));
        expect(calls).toBe(3);
    } finally {
        delegate.findMany = original;
        await rm(join(root, "sales", "2026-03.json"), { force: true });
    }
});

test("an absent selected month reports no data without touching neighbors", async () => {
    const result = await detail(query({ month: "5", year: "2026" }));
    expect(result.has_data).toBe(false);
    expect(result.data).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.revisions.every((item) => item.revision === null)).toBe(true);
});

test("a missing neighbor marks the boundary week incomplete instead of failing", async () => {
    // January 2026 starts with 29 Dec 2025 (needs December) and ends with 1 Feb 2026 (needs February); neither file exists.
    await writeFile(join(root, "sales", "2026-01.json"), JSON.stringify([{ outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-01-06", quantity: 2 }]));
    const result = await detail(query({ month: "1", year: "2026" }));
    expect(result.weeks[0]!.incomplete).toBe(true);
    expect(result.weeks.at(-1)!.incomplete).toBe(true);
    expect(result.weeks.slice(1, -1).every((week) => !week.incomplete)).toBe(true);
    expect(result.revisions.map((item) => item.period)).toEqual(["2026-01", "2025-12", "2026-02"]);
});

test("a corrupt selected file fails closed instead of being skipped", async () => {
    await writeFile(join(root, "sales", "2026-10.json"), "{");
    try {
        await expect(detail(query({ month: "10", year: "2026" }))).rejects.toThrow();
    } finally {
        await rm(join(root, "sales", "2026-10.json"));
    }
});

test("detail drops a summary-only sort key from its echo and falls back to product order", async () => {
    const result = await detail(query({ sortBy: "sales_to_stock_ratio" }));
    expect(result.query.sortBy).toBeUndefined();
    expect(result.data.map((row) => `${row.product_code}|${row.outlet_code}`)).toEqual([`${prefix}FG-1|${prefix}A`, `${prefix}FG-1|${prefix}B`]);
});


/** The M1 forecast row (December 2026) of `${prefix}FG-1`. Method scope BR3 gives Toko only to an FG whose M1 row is PERCENTAGE. */
async function seedM1Row(model: "PERCENTAGE" | "LINEAR_REGRESSION") {
    const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${prefix}FG-1` } });
    const forecastFor = new Date(Date.UTC(2026, 11, 1));
    await prisma.forecast.create({
        data: {
            item_id: item.id, item_type: "FG", month: 12, year: 2026, model_used: model, status: "DRAFT",
            base_forecast: 1000, final_forecast: 1000, is_actionable: true, forecast_for: forecastFor, generated_in: forecastFor,
        },
    });
}

const clearM1Row = () => prisma.forecast.deleteMany({ where: { item: { sku: `${prefix}FG-1` } } });

test("Forecast FG reads M−1 Outlet SS consistently in list, selected report and CSV", async () => {
    const { get, reportRows, reportCsv } = await import("../../../modules/application/forecast/forecast.service.js");
    const { QueryForecastSchema } = await import("@erp/shared/forecast/forecast.schema");
    await seedM1Row("PERCENTAGE");
    try {
        const forecastQuery = QueryForecastSchema.parse({ start_month: "12", start_year: "2026", search: `${prefix}FG-1`, take: "1" });
        const list = await get(forecastQuery);
        const fg = list.items.find(row => row.sku === `${prefix}FG-1`)!;
        // Start Des reads the Nov file: weeks [11, 9, 15, 10] → SD 2.63 × Z80 = 2.21 → ROUND 2; outlet B stays 0.
        expect(fg.safety_stock_outlet).toBe(2);
        const request: import("@erp/shared/forecast/forecast.schema").RequestForecastReportDTO = { scope: "SELECTED", selected_ids: [fg.item_id],
            columns: ["fg_code", "safety_stock", "safety_stock_outlet"],
            query: { start_month: 12, start_year: 2026, search: `${prefix}FG-1` } };
        // Toko is inside Forecast M1: it has its own report column and never adds to FC Safety.
        expect(fg.monthly_data[0]?.safety_addition).toBe(2 + fg.safety_stock_warehouse);
        const report = await reportRows(request);
        expect(report.rows).toEqual([{ fg_code: `${prefix}FG-1`, safety_stock: fg.safety_stock, safety_stock_outlet: 2 }]);
        const csv = (await reportCsv(request)).toString("utf8");
        expect(csv).toContain("SKU,SIZE,TYPE,SAFETY STOCK FC,SS TOKO (PER BULAN)");
        expect(csv).toContain(`,${fg.safety_stock},2\r\n`);
        expect(csv).not.toContain("(FC ");
    } finally {
        await clearM1Row();
    }
});

test("AC16: the Lainnya sales window changes Gudang but Safety Stock Toko stays on the weekly Outlet Sales of M−1 only (BR5)", async () => {
    const { get } = await import("../../../modules/application/forecast/forecast.service.js");
    const { QueryForecastSchema } = await import("@erp/shared/forecast/forecast.schema");
    const columns = {
        warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
        outlet_service_level: true,
    } as const;
    const previous = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: columns });
    // The service level feeds Z of Toko: pin it to 80 and restore it below.
    const pinOthers = (window: number) => prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, outlet_service_level: 80, warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: window, warehouse_safety_others_application_months: 3 },
        update: { outlet_service_level: 80, warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: window, warehouse_safety_others_application_months: 3 },
    });
    // Every fixture write sits inside the try, and `channelId` records the channel once it exists, so the finally removes what was written (T06).
    let channelId: number | undefined;
    try {
        // The October file has weekly totals [200, 0, 300, 50, 100] for FG-1. A reader that folds October into Toko moves Toko away from 2.
        await writeFile(join(root, "sales/2026-10.json"), JSON.stringify([
            ["2026-10-01", 200], ["2026-10-15", 300], ["2026-10-22", 50], ["2026-10-29", 100],
        ].map(([date, quantity]) => ({ outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date, quantity }))));
        // Issuance Nov 500, Oct 1,000, Sep 600: window 1 → 500 × 20 ÷ 100 = 100; windows 3 and 12 → 2,100 × 20 ÷ 300 = 140.
        const channel = await prisma.issuanceChannel.create({ data: { code: `${prefix}CH`, name: "Outlet safety AC16", created_by: prefix } });
        channelId = channel.id;
        const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${prefix}FG-1` } });
        await prisma.itemIssuance.createMany({ data: [[9, 600], [10, 1000], [11, 500]].map(([month, qty]) => ({ item_id: item.id, item_type: "FG" as const, channel_id: channel.id, year: 2026, month: month!, qty: qty!, created_by: prefix })) });
        await seedM1Row("PERCENTAGE");
        const read = async () => {
            const list = await get(QueryForecastSchema.parse({ start_month: "12", start_year: "2026", search: `${prefix}FG-1`, take: "1" }));
            const row = list.items.find(item => item.sku === `${prefix}FG-1`)!;
            return { toko: row.safety_stock_outlet, gudang: row.safety_stock_warehouse };
        };
        // Weekly totals [11, 9, 15, 10] of November give Toko 2 (the first Forecast FG test); no window changes them.
        for (const [window, gudang] of [[1, 100], [3, 140], [12, 140]] as const) {
            await pinOthers(window);
            expect(await read()).toEqual({ toko: 2, gudang });
        }
    } finally {
        await clearM1Row();
        if (channelId !== undefined) {
            await prisma.itemIssuance.deleteMany({ where: { channel_id: channelId } });
            await prisma.issuanceChannel.deleteMany({ where: { id: channelId } });
        }
        await rm(join(root, "sales/2026-10.json"), { force: true });
        if (previous) await prisma.forecastSetting.update({ where: { id: 1 }, data: previous });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
});

test("Forecast FG reads no Outlet SS when its M1 row is LINEAR_REGRESSION (BR3, AC5)", async () => {
    const { get } = await import("../../../modules/application/forecast/forecast.service.js");
    const { QueryForecastSchema } = await import("@erp/shared/forecast/forecast.schema");
    await seedM1Row("LINEAR_REGRESSION");
    try {
        const list = await get(QueryForecastSchema.parse({ start_month: "12", start_year: "2026", search: `${prefix}FG-1`, take: "1" }));
        const fg = list.items.find(row => row.sku === `${prefix}FG-1`)!;
        // The Nov file still gives outlet SS 2, so 0 proves the model gate and not missing sales.
        expect(fg.safety_stock_outlet).toBe(0);
    } finally {
        await clearM1Row();
    }
});

test("Forecast Outlet SS reads the weekly Sales of M−1 (year rollover) and follows the service level", async () => {
    const { loadForecastOutletSafetyStock } = await import("../../../modules/application/forecast/internal/forecast.outlet-safety-stock.shared.js");
    const rows = [1, 2, 3, 4, 5].map((quantity, index) => ({
        outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`,
        date: `2026-12-${String(3 + index * 7).padStart(2, "0")}`, quantity,
    }));
    await writeFile(join(root, "sales/2026-12.json"), JSON.stringify(rows));
    const { loadForecastItemSafetyContext } = await import("../../../modules/application/forecast/internal/forecast.safety-scope.shared.js");
    const previousLevel = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.outlet_service_level ?? null;
    try {
        // Start Jan 2027 → Des 2026. Week 0 (30 Nov–6 Des) = Nov 30 (4, from the Nov file) + Dec 3 (1) = 5,
        // so weeks [5,2,3,4,5] → SD 1.30 × Z80 = 1.10 → ROUND 1.
        expect((await loadForecastOutletSafetyStock(prisma, 2027, 1, 80)).get(`${prefix}FG-1`)).toBe(1);
        // No file for M−1 (Aug) → empty map.
        expect((await loadForecastOutletSafetyStock(prisma, 2026, 9, 80)).size).toBe(0);
        // Z follows the service level: 95% → 1.30 × 1.645 = 2.14 → ROUND 2.
        expect((await loadForecastOutletSafetyStock(prisma, 2027, 1, 95)).get(`${prefix}FG-1`)).toBe(2);
        // The safety context reads forecast_settings.outlet_service_level once and passes it on.
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, outlet_service_level: 95 }, update: { outlet_service_level: 95 } });
        const context = await loadForecastItemSafetyContext(prisma, { year: 2027, month: 1 }, [`${prefix}FG-1`]);
        expect(context.outletServiceLevel).toBe(95);
        expect(context.outletSafetyStock.get(`${prefix}FG-1`)).toBe(2);
    } finally {
        if (previousLevel === null) await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        else await prisma.forecastSetting.update({ where: { id: 1 }, data: { outlet_service_level: previousLevel } });
        await rm(join(root, "sales/2026-12.json"));
    }
});
