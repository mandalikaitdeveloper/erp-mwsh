import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { DEFAULT_RM_PLANNING_COLUMNS } from "../../../modules/application/forecast/rm/internal/rm-planning.report.shared.js";
import { resetDatabase } from "../../setup.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// Forecast paired-fg-stock AC7 (backend part) and AC7a (plan T5): exports and reports show the sum in the
// stock column with no new column; a Master RM adjust stores need_produce on the RM stock only.
const ACTOR = "rm-paired-stock-report@test.local";
const RM_CODE = "PFSRPT-GIF";
const QUERY = { search: "PFSRPT-", start_month: 10, start_year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

beforeEach(async () => {
    await resetDatabase();
    // percentage-settings (T10): Gudang off in both scopes.
    const data = {
        fg_forecast_active: true, safety_window_months: 4,
        warehouse_safety_top6_percentage: 0, warehouse_safety_others_percentage: 0,
    };
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
});
afterAll(async () => {
    await resetDatabase();
});

/** RM stock 10 and paired FG stock 30 with the setting on: the stock column must read 40. */
async function seedPairedRm() {
    const fg = await prisma.finishGood.create({
        data: { code: "PFSRPTFG-GIF", slug: "pfsrptfg-gif", name: "PFS report FG", status: "ACTIVE", count_fg_stock_in_rm_planning: true, updated_by: ACTOR },
    });
    const rm = await prisma.rawMaterial.create({
        data: { barcode: RM_CODE, slug: RM_CODE.toLowerCase(), name: "PFS report RM", is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(1) } });
    await prisma.forecast.create({
        data: {
            fg_id: fg.id, month: 10, year: 2026, base_forecast: 100, final_forecast: 100, model_used: "LINEAR_REGRESSION", status: "DRAFT",
            forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
        },
    });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "PFSRPT-LOC", period_month: monthDate(10, 2026), qty: 30 } });
    await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: "PFSRPT-LOC", period_month: monthDate(10, 2026), qty: 10 } });
    return { fg, rm };
}

const csvRows = (buffer: Buffer): string[][] =>
    buffer.toString("utf8").replace(/^﻿/, "").trimEnd().split("\r\n").map((line) => line.split(","));

describe("AC7: exports and reports show the summed stock, no new column", () => {
    test("legacy GET /export: CURRENT_STOCK is the sum; the header is unchanged", async () => {
        await seedPairedRm();

        const [header, ...rows] = csvRows(await rmForecastService.exportCsv(QUERY));

        expect(header).toEqual(["RM_SLUG", "RM_CODE", "RM_NAME", "MONTH", "YEAR", "BASE_FORECAST", "FINAL_FORECAST", "STATUS", "NEED_BUY", "NEED_PURCHASE", "CURRENT_STOCK", "OPEN_PO_QUANTITY", "RECOMMENDATION_QUANTITY"]);
        const stockIndex = header!.indexOf("CURRENT_STOCK");
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((row) => row[stockIndex] === "40")).toBe(true);
    });

    test("table GET /export: the stock and net stock columns hold the sum only", async () => {
        await seedPairedRm();

        const rows = csvRows(await rmForecastService.exportCsv({ ...QUERY, export_mode: "table", export_columns: "rm_code,current_stock,net_stock" }));

        expect(rows).toEqual([["RM_CODE", "CURRENT_STOCK", "NET_STOCK"], [RM_CODE, "40", "40"]]);
    });

    test("GET /planning/report: the row stock is the sum", async () => {
        await seedPairedRm();

        const rows = await rmForecastService.planningReport(QUERY);

        expect(rows.map((row) => [row.rm_code, row.current_stock])).toEqual([[RM_CODE, 40]]);
    });

    test("POST /report/print: the default columns get no new key and the Stok cell is the sum", async () => {
        const { rm } = await seedPairedRm();

        const report = await rmForecastService.reportRows({ scope: "SELECTED", selected_ids: [rm.slug], query: QUERY });
        const recommendation = await rmForecastService.reportRows({
            scope: "ALL", query: QUERY, columns: [...DEFAULT_RM_PLANNING_COLUMNS],
        });

        expect(report.columns.map((column) => String(column.key)).filter((key) => !key.includes(":"))).toEqual(
            ["rm_code", "rm_name", "total_forecast", "safety_stock", "total_demand", "current_stock", "need_produce"],
        );
        expect(report.rows[0]?.current_stock).toBe(40);
        expect(recommendation.columns.map((column) => String(column.key)).filter((key) => !key.includes(":"))).toEqual(
            DEFAULT_RM_PLANNING_COLUMNS.filter((key) => key !== "forecast-values"),
        );
        expect(recommendation.rows[0]).toMatchObject({ current_stock: 40, net_stock: 40, current_stock_open_po: 40 });
    });

    test("POST /report/csv: the Stok column is the sum, with no RM + FG text", async () => {
        const { rm } = await seedPairedRm();

        const [header, row] = csvRows(await rmForecastService.reportCsv({ scope: "SELECTED", selected_ids: [rm.slug], query: QUERY, columns: ["rm_code", "current_stock"] }));

        expect(header).toEqual(["Kode RM", "Stok"]);
        expect(row).toEqual([RM_CODE, "40"]);
    });
});

describe("AC7a: Master RM", () => {
    test("the row current_stock is the sum, and an adjust stores need_produce on the RM stock only", async () => {
        const { rm } = await seedPairedRm();
        await prisma.rMForecast.create({
            data: {
                rm_id: rm.id, month: 10, year: 2026, base_forecast: 300, final_forecast: 300, is_actionable: true, status: "DRAFT",
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });

        const before = await rmForecastService.get(QUERY);
        await rmForecastService.updateManual({ rm_slug: rm.slug, month: 10, year: 2026, final_forecast: 500 }, ACTOR);
        const stored = await prisma.rMForecast.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: rm.id, month: 10, year: 2026 } } });

        expect(before.items.map((row) => [row.rm_code, row.current_stock, row.paired_fg_stock])).toEqual([
            [RM_CODE, 40, { fg_code: "PFSRPTFG-GIF", rm_stock: 10, fg_stock: 30 }],
        ]);
        // 500 − RM stock 10; not 500 − 40 (paired-fg-stock README Scope, out of scope list).
        expect(Number(stored.need_produce)).toBe(490);
    });
});
