import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import prisma from "../../../config/prisma.js";
import { QueryOutletSafetyStockSchema, type QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { detail, summary } from "../../../modules/application/outlet/safety-stock/safety-stock.service.js";
import { jakartaToday } from "../../../modules/application/outlet/safety-stock/safety-stock.utils.js";

const prefix = "OSS-";
const categorySlug = "oss-category";
let root = "";
let categoryId = 0;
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
    const category = await prisma.finishGoodCategory.upsert({ where: { slug: categorySlug }, update: {}, create: { slug: categorySlug, name: "OSS Category" } });
    categoryId = category.id;
    await prisma.finishGood.createMany({ data: [
        { code: `${prefix}FG-1`, slug: "oss-fg-1", name: "FG Satu", status: "ACTIVE", category_id: categoryId },
        { code: `${prefix}FG-2`, slug: "oss-fg-2", name: "FG Dua", status: "DISCONTINUE" },
        { code: `${prefix}FG-3`, slug: "oss-fg-3", name: "FG Tiga", status: "ACTIVE", is_others: true, deleted_at: new Date() },
    ] });
});

afterAll(async () => {
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await prisma.outlet.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: categorySlug } });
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
    expect(first.safety_stock).toBe(3);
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
    const byCategory = await detail(query({ category_slug: categorySlug }));
    expect(new Set(byCategory.data.map((row) => row.product_code))).toEqual(new Set([`${prefix}FG-1`]));
    const byOutlet = await detail(query({ outlet_code: `${prefix}B` }));
    expect(byOutlet.data.map((row) => row.outlet_code)).toEqual([`${prefix}B`]);
    const aggregated = await summary(query({ outlet_code: `${prefix}B` }));
    expect(aggregated.query.outlet_code).toBeUndefined();
    const fg1 = aggregated.data.find((row) => row.product_code === `${prefix}FG-1`)!;
    expect(fg1.outlet_count).toBe(2);
});

test("summary sums per-outlet CEIL values and derives ratios from the totals", async () => {
    const result = await summary(query());
    const fg1 = result.data.find((row) => row.product_code === `${prefix}FG-1`)!;
    expect(fg1.total_sales).toBe(45);
    expect(fg1.safety_stock).toBe(3);
    expect(fg1.sales_to_stock_ratio).toBe(15);
    expect(fg1.buffer_percentage).toBeCloseTo(6.6667, 3);
    expect(fg1.outlet_count).toBe(2);
});

test("unknown and soft-deleted FG codes are excluded and counted", async () => {
    const orphanDir = join(root, "sales");
    const extra = [...novRows, { outlet_code: `${prefix}A`, product_code: `${prefix}MISSING`, date: "2026-11-06", quantity: 1 }];
    await writeFile(join(orphanDir, "2026-11.json"), JSON.stringify(extra));
    try {
        const result = await detail(query({ status: "ACTIVE,FAVOURITE,DISCONTINUE,NEW_LAUNCHING,PENDING", include_others: "true" }));
        expect(result.excluded_unknown_products).toBe(2);
        expect(result.data.some((row) => row.product_code === `${prefix}MISSING`)).toBe(false);
    } finally {
        await writeFile(join(orphanDir, "2026-11.json"), JSON.stringify(novRows));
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


test("Forecast FG reads M−1 Outlet SS consistently in list, selected report and CSV", async () => {
    const { get, reportRows, reportCsv } = await import("../../../modules/application/forecast/forecast.service.js");
    const { QueryForecastSchema } = await import("@erp/shared/forecast/forecast.schema");
    const forecastQuery = QueryForecastSchema.parse({ start_month: "12", start_year: "2026", search: `${prefix}FG-1`, take: "1" });
    const list = await get(forecastQuery);
    const fg = list.items.find(row => row.fg_code === `${prefix}FG-1`)!;
    // Only Nov has a file in the Sep–Nov window → one month, no variance → 0.
    expect(fg.safety_stock_outlet).toBe(0);
    const request: import("@erp/shared/forecast/forecast.schema").RequestForecastReportDTO = { scope: "SELECTED", selected_ids: [fg.fg_slug],
        columns: ["fg_code", "safety_stock"],
        query: { start_month: 12, start_year: 2026, search: `${prefix}FG-1` } };
    // One report column: the total with its Forecast + Outlet breakdown.
    const breakdown = `${fg.safety_stock} (FC ${fg.safety_stock} + Toko 0)`;
    const report = await reportRows(request);
    expect(report.rows).toEqual([{ fg_code: `${prefix}FG-1`, safety_stock: breakdown }]);
    const csv = (await reportCsv(request)).toString("utf8");
    expect(csv).toContain("TOTAL SAFETY STOCK");
    expect(csv).toContain(`${prefix}FG-1,${breakdown}`);
});

test("Forecast Outlet SS uses the Sales History window of monthly totals ending at M−1, skipping missing months", async () => {
    const { loadForecastOutletSafetyStock } = await import("../../../modules/application/forecast/internal/forecast.outlet-safety-stock.shared.js");
    const monthRows = (month: string, quantities: number[]) => quantities.map((quantity, index) => ({
        outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: `${month}-${String(2 + index).padStart(2, "0")}`, quantity,
    }));
    await writeFile(join(root, "sales/2026-10.json"), JSON.stringify(monthRows("2026-10", [10, 20])));
    await writeFile(join(root, "sales/2026-12.json"), JSON.stringify(monthRows("2026-12", [40])));
    try {
        // Start Jan 2027 → Okt 30, Nov 49 (fixture), Des 40 → SD 9.5 × Z80 → CEIL 8.
        expect((await loadForecastOutletSafetyStock(prisma, 2027, 1)).get(`${prefix}FG-1`)).toBe(8);
        // Start Des 2026 → Sep has no file and is skipped: Okt 30, Nov 49 → SD 13.44 × Z80 → CEIL 12.
        expect((await loadForecastOutletSafetyStock(prisma, 2026, 12)).get(`${prefix}FG-1`)).toBe(12);
        // No file in the whole window → empty map.
        expect((await loadForecastOutletSafetyStock(prisma, 2026, 9)).size).toBe(0);
        // Z follows forecast_settings.outlet_service_level: 95% → SD 9.5 × 1.645 → CEIL 16.
        const previousLevel = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.outlet_service_level ?? null;
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, outlet_service_level: 95 }, update: { outlet_service_level: 95 } });
        try {
            expect((await loadForecastOutletSafetyStock(prisma, 2027, 1)).get(`${prefix}FG-1`)).toBe(16);
        } finally {
            if (previousLevel === null) await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
            else await prisma.forecastSetting.update({ where: { id: 1 }, data: { outlet_service_level: previousLevel } });
        }
    } finally {
        await rm(join(root, "sales/2026-10.json"));
        await rm(join(root, "sales/2026-12.json"));
    }
});
