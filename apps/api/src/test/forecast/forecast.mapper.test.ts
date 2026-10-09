import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { buildForecastResponse } from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
import type { ForecastRow } from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
import type { SelectedFG } from "../../modules/application/forecast/internal/forecast.types.shared.js";

function product(edar: number, acuan: number | null, safety: number): SelectedFG {
    return {
        id: "fg-parameter-columns", slug: "fg-parameter-columns", code: "FG-PCT",
        name: "Percentage fixture", category: null, size: null, unit: null,
        forecast_param: {
            z_value: new Prisma.Decimal(1.65), lead_time: 30,
            distribution_percentage: new Prisma.Decimal(edar),
            reference_distribution_percentage: acuan === null ? null : new Prisma.Decimal(acuan),
            safety_percentage: new Prisma.Decimal(safety),
            forecast_role: null, forecast_group: null,
        },
    };
}

function response(fg: SelectedFG) {
    return buildForecastResponse(fg, [{ month: 10, year: 2026 }], [], new Map(),
        [{ month: 9, year: 2026, actual_sales: 0 }], 0);
}

describe("Forecast FG percentage parameter response", () => {
    test.each([
        [60.25, 50.5, 25],
        [0, 0, 0],
        [100, null, 17.5],
    ] as const)("preserves stored points edar=%s acuan=%s safety=%s", (edar, acuan, safety) => {
        const actual = response(product(edar, acuan, safety));
        expect(actual).toMatchObject({ distribution_percentage: edar,
            reference_distribution_percentage: acuan, safety_percentage: safety });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });

    test("defaults absent FG parameters to zero EDAR/safety and null Acuan", () => {
        const actual = response({ ...product(10, 5, 25), forecast_param: null });
        expect(actual).toMatchObject({ distribution_percentage: 0,
            reference_distribution_percentage: null, safety_percentage: 0 });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });
});

function forecastRow(month: number, gross: number): ForecastRow {
    return {
        id: month,
        fg_id: "fg-parameter-columns",
        month,
        year: 2026,
        trend: "STABLE",
        model_used: "LINEAR_REGRESSION",
        status: "DRAFT",
        base_forecast: new Prisma.Decimal(gross),
        final_forecast: new Prisma.Decimal(gross),
        reference_distribution_percentage_snapshot: null,
        distribution_percentage_snapshot: null,
        safety_percentage_snapshot: null,
        is_others_snapshot: null,
        system_ratio: null,
        additional_ratio: null,
        absolute_error: null,
        mape: null,
        need_produce: new Prisma.Decimal(0),
        is_actionable: month === 1,
        forecast_for: new Date("2026-01-01T00:00:00.000Z"),
        generated_in: new Date("2026-01-01T00:00:00.000Z"),
        adjusted_at: null,
        updated_by: null,
        created_at: new Date("2026-01-01T00:00:00.000Z"),
        updated_at: new Date("2026-01-01T00:00:00.000Z"),
    };
}

describe("Forecast FG read-time stock allocation", () => {
    const months = [1, 2, 3, 4].map((month) => ({ month, year: 2026 }));
    const rows = [500, 300, 200, 500].map((gross, index) =>
        forecastRow(index + 1, gross),
    );
    const history = [{ month: 12, year: 2025, actual_sales: 0 }];

    test.each(["DRAFT", "FINALIZED"] as const)("uses Percentage gross base for historical net %s rows", (status) => {
        const row: ForecastRow = {
            ...forecastRow(1, 1000), model_used: "PERCENTAGE", status,
            final_forecast: new Prisma.Decimal(200),
        };
        const actual = buildForecastResponse(product(60, 50, 25), [months[0]!], [row], new Map(), history, 800);
        expect(actual.monthly_data[0]?.gross_forecast).toBe(1000);
        expect(actual.monthly_data[0]?.final_forecast).toBe(200);
        expect(actual.need_produce).toBe(200);
        expect(actual.stock_surplus).toBe(0);
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
        expect(Number(row.final_forecast)).toBe(200);
    });

    test("mixed historical/new Percentage periods share one gross allocation", () => {
        const mixed: ForecastRow[] = [
            { ...forecastRow(1, 500), model_used: "PERCENTAGE", status: "FINALIZED", final_forecast: new Prisma.Decimal(0) },
            { ...forecastRow(2, 300), model_used: "PERCENTAGE" },
            { ...forecastRow(3, 200), model_used: "PERCENTAGE", final_forecast: new Prisma.Decimal(0) },
            { ...forecastRow(4, 500), model_used: "PERCENTAGE" },
        ];
        const actual = buildForecastResponse(product(60, 50, 25), months, mixed, new Map(), history, 1500);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([500, 300, 200, 500]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([0, 0, 0, 0]);
        expect(actual.stock_surplus).toBe(1000);
        expect(actual.stock_covered_until).toEqual({ month: 4, year: 2026 });
    });

    test("MODEL preserves manual gross overrides rather than replacing them with base", () => {
        const row = { ...forecastRow(1, 1000), final_forecast: new Prisma.Decimal(1200) };
        const actual = buildForecastResponse(product(60, 50, 25), [months[0]!], [row], new Map(), history, 800);
        expect(actual.monthly_data[0]?.gross_forecast).toBe(1200);
        expect(actual.need_produce).toBe(400);
    });

    test("projects gross, allocated final, need, surplus and coverage", () => {
        const actual = buildForecastResponse(
            product(60, 50, 25), months, rows, new Map(), history, 1500,
        );
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([500, 300, 200, 500]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([0, 0, 0, 0]);
        expect(actual.need_produce).toBe(0);
        expect(actual.stock_surplus).toBe(1000);
        expect(actual.stock_covered_until).toEqual({ month: 4, year: 2026 });
        expect(actual.total_forecast).toBe(0);
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });

    test("need produce when stock is short, M2..Mn stay gross", () => {
        const actual = buildForecastResponse(
            product(60, 50, 25), months, rows, new Map(), history, 300,
        );
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([200, 300, 200, 500]);
        expect(actual.need_produce).toBe(200);
        expect(actual.stock_surplus).toBe(0);
        expect(actual.stock_covered_until).toBeNull();
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });
});


describe("Percentage historical parameter snapshots", () => {
    test("preserves snapshot zero and nullable Acuan after master edits", () => {
        const row: ForecastRow = { ...forecastRow(1, 1000), model_used: "PERCENTAGE", status: "FINALIZED",
            distribution_percentage_snapshot: new Prisma.Decimal(0),
            reference_distribution_percentage_snapshot: null,
            safety_percentage_snapshot: new Prisma.Decimal(0) };
        const actual = buildForecastResponse(product(70, 55, 15), [{ month: 1, year: 2026 }], [row], new Map(), [{ month: 12, year: 2025, actual_sales: 0 }], 0);
        expect(actual).toMatchObject({ percentage_snapshot_available: true,
            distribution_percentage: 0, reference_distribution_percentage: null, safety_percentage: 0 });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });
    test("marks legacy Percentage snapshots unavailable without affecting MODEL responses", () => {
        for (const model_used of ["PERCENTAGE", "LINEAR_REGRESSION"] as const) {
            const row = { ...forecastRow(1, 1000), status: "FINALIZED" as const, model_used };
            const actual = buildForecastResponse(product(70, 55, 15), [{ month: 1, year: 2026 }], [row], new Map(), [{ month: 12, year: 2025, actual_sales: 0 }], 0);
            expect(actual.percentage_snapshot_available).toBe(model_used === "PERCENTAGE" ? false : undefined);
        }
    });
});


test.each(["DRAFT", "ADJUSTED"] as const)("%s Percentage rows use current master with or without captured parameters", (status) => {
    for (const captured of [true, false]) {
        const row: ForecastRow = { ...forecastRow(1, 1000), status, model_used: "PERCENTAGE",
            distribution_percentage_snapshot: captured ? new Prisma.Decimal(60) : null,
            reference_distribution_percentage_snapshot: captured ? new Prisma.Decimal(50) : null,
            safety_percentage_snapshot: captured ? new Prisma.Decimal(25) : null };
        const actual = buildForecastResponse(product(70, 55, 15), [{ month: 1, year: 2026 }], [row], new Map(), [{ month: 12, year: 2025, actual_sales: 0 }], 0);
        expect(actual).toMatchObject({ distribution_percentage: 70, reference_distribution_percentage: 55, safety_percentage: 15 });
        expect(actual.percentage_snapshot_available).toBeUndefined();
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    }
});


test("outlet reserve is a separate display value and does not change production", () => {
    const fg = product(60, 50, 25);
    const base = response(fg);
    const actual = buildForecastResponse(fg, [{ month: 10, year: 2026 }], [], new Map(),
        [{ month: 9, year: 2026, actual_sales: 0 }], 0, 6);
    expect(actual.safety_stock_outlet).toBe(6);
    expect(actual.total_demand).toBe(base.total_demand);
    expect(actual.need_produce).toBe(base.need_produce);
});
