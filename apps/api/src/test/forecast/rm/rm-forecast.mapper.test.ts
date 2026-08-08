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
            30,
        );
        expect(response.z_value).toBe(1.65);
        expect(response.lead_time).toBeNull();
        expect(response.recipe_safety_stock_avg).toBe(30);
    });

    test("carries the recipe_safety_stock_avg (BOM 4-month avg) into the response", () => {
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
            55.5,
        );
        expect(response.recipe_safety_stock_avg).toBe(55.5);
    });
});
