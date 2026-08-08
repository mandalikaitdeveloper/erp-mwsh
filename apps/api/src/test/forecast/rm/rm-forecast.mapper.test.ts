import { describe, test, expect } from "bun:test";
import {
    buildSalesHistoryMap,
    buildForecastRmResponse,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mapper.utils.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";

describe("buildSalesHistoryMap", () => {
    test("fills zeros for periods with no issuance row", () => {
        const periods: [
            { month: number; year: number },
            { month: number; year: number },
            { month: number; year: number },
        ] = [
            { month: 11, year: 2025 },
            { month: 12, year: 2025 },
            { month: 1, year: 2026 },
        ];
        const map = buildSalesHistoryMap(["rm-1"], periods, []);
        expect(map.get("rm-1")).toEqual([
            { month: 11, year: 2025, actual_sales: 0 },
            { month: 12, year: 2025, actual_sales: 0 },
            { month: 1, year: 2026, actual_sales: 0 },
        ]);
    });
});

describe("buildForecastRmResponse", () => {
    test("falls back to z_value 1.65 when no forecast_param row exists", () => {
        const rm: SelectedRM = {
            id: "rm-1",
            slug: "kain-katun",
            barcode: null,
            name: "Kain Katun",
            forecast_param: null,
        };
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            [
                { month: 11, year: 2025, actual_sales: 0 },
                { month: 12, year: 2025, actual_sales: 0 },
                { month: 1, year: 2026, actual_sales: 0 },
            ],
            0,
            null,
            { forecast_needed: 0, source_fg_count: 0 },
            0,
        );
        expect(response.z_value).toBe(1.65);
        expect(response.lead_time).toBeNull();
        expect(response.recipe_forecast_needed).toBe(0);
        expect(response.recipe_recommendation_qty).toBe(0);
        expect(response.recipe_source_fg_count).toBe(0);
    });

    test("recipe_recommendation_qty floors at 0 when current_stock exceeds forecast_needed", () => {
        const rm: SelectedRM = {
            id: "rm-2",
            slug: "kain-linen",
            barcode: null,
            name: "Kain Linen",
            forecast_param: null,
        };
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            [
                { month: 11, year: 2025, actual_sales: 0 },
                { month: 12, year: 2025, actual_sales: 0 },
                { month: 1, year: 2026, actual_sales: 0 },
            ],
            500,
            null,
            { forecast_needed: 100, source_fg_count: 2 },
            30,
        );
        expect(response.recipe_forecast_needed).toBe(100);
        expect(response.recipe_recommendation_qty).toBe(0);
        expect(response.recipe_safety_stock_avg).toBe(30);
        expect(response.recipe_source_fg_count).toBe(2);
    });
});
