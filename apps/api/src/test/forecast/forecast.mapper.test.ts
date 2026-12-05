import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { buildForecastResponse } from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
import {
    hasPercentageMonthWithin, NO_SAFETY_ADDITION, resolveScopedSafetyAddition,
    type SafetyScopeSettings,
} from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
import { effectiveIsOthers, resolveSafetyScope, type ForecastSafetyContext } from "../../modules/application/forecast/internal/forecast.safety-scope.shared.js";
import type { ForecastRow, SafetyStockRow } from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
import { positiveSalesWindow, warehouseSafetyStock } from "../../lib/planning/forecast.formula.utils.js";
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


describe("Safety Stock Toko and Gudang inside Forecast M1 (fg-safety-stock BR1, BR4, BR5, BR7)", () => {
    const months = [{ month: 11, year: 2026 }, { month: 12, year: 2026 }];
    const history = [{ month: 10, year: 2026, actual_sales: 800 }];
    // PERCENTAGE rows: gross = base_forecast; FC Safety stays outside M1.
    const rows = (): ForecastRow[] => [
        { ...forecastRow(11, 1000), model_used: "PERCENTAGE" },
        { ...forecastRow(12, 900), model_used: "PERCENTAGE" },
    ];
    const fcSafety = (quantity: number): Map<string, SafetyStockRow> => new Map([["11|2026", {
        id: 1, fg_id: "fg-parameter-columns", month: 11, year: 2026,
        mean_absolute_error: new Prisma.Decimal(0), safety_stock_quantity: new Prisma.Decimal(quantity),
        safety_stock_ratio: new Prisma.Decimal(0), z_value_used: new Prisma.Decimal(1.65), lead_time_used: null,
        additional_ratio: new Prisma.Decimal(0), avg_forecast: null, total_forecast: null,
        need_produce: new Prisma.Decimal(0),
        created_at: new Date("2026-11-01T00:00:00.000Z"), updated_at: new Date("2026-11-01T00:00:00.000Z"),
    }]]);
    // The scoped resolver adds to every PERCENTAGE month of the window here: n 12 covers every month of these windows.
    const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 12 };

    test("Gudang = sum × p ÷ (count × 100) half up; 0% and no positive month give 0", () => {
        expect(warehouseSafetyStock(800, 1, 20)).toBe(160);
        expect(warehouseSafetyStock(805, 1, 30)).toBe(242);
        expect(warehouseSafetyStock(800, 1, 0)).toBe(0);
        expect(warehouseSafetyStock(0, 0, 70)).toBe(0);
        expect(warehouseSafetyStock(800, 0, 20)).toBe(0);
        const regular = { isOthers: false, hasPercentageMonth: true };
        const scope: SafetyScopeSettings = { percentage: 20, salesWindowMonths: 1, applicationMonths: 12 };
        expect(resolveScopedSafetyAddition({ gate: regular, scope, fgCode: "FG-PCT", sales: [800], outletSafetyStock: new Map([["FG-PCT", 120]]) })).toEqual(addition);
        expect(resolveScopedSafetyAddition({ gate: regular, scope, fgCode: null, sales: [800], outletSafetyStock: new Map([["FG-PCT", 120]]) })).toEqual({ outlet: 0, warehouse: 160, warehousePercentage: 20, applicationMonths: 12 });
    });

    test("AC1: Top 6 Sales 900, 1,100, 1,000 with N 3 and p 30 gives Gudang 300", () => {
        const { sum, count } = positiveSalesWindow([900, 1100, 1000], 3);
        expect(sum).toBe(3000);
        expect(count).toBe(3);
        expect(warehouseSafetyStock(sum, count, 30)).toBe(300);
    });

    test("AC2: a month without Sales leaves the average; no positive month gives 0", () => {
        const window = positiveSalesWindow([900, 0, 600], 3);
        expect(window).toEqual({ sum: 1500, count: 2 });
        expect(warehouseSafetyStock(window.sum, window.count, 20)).toBe(150);
        const empty = positiveSalesWindow([0, 0, 0], 3);
        expect(empty).toEqual({ sum: 0, count: 0 });
        expect(warehouseSafetyStock(empty.sum, empty.count, 20)).toBe(0);
    });

    test("AC3: rounds half up in integers, with no float average", () => {
        expect(warehouseSafetyStock(805, 1, 30)).toBe(242);
        // 395 × 30 ÷ 300 = 39.5 exactly; a float average of 131.666… gives 39.4999… and 39.
        const exactHalf = positiveSalesWindow([131, 132, 132], 3);
        expect(exactHalf).toEqual({ sum: 395, count: 3 });
        expect(warehouseSafetyStock(exactHalf.sum, exactHalf.count, 30)).toBe(40);
        // 209 × 10 ÷ 200 = 10.45; an average rounded first to 105 would give 11.
        const belowHalf = positiveSalesWindow([104, 105, 0], 3);
        expect(belowHalf).toEqual({ sum: 209, count: 2 });
        expect(warehouseSafetyStock(belowHalf.sum, belowHalf.count, 10)).toBe(10);
    });

    test("positiveSalesWindow reads only the last n entries of the loaded months", () => {
        expect(positiveSalesWindow([700, 900, 0, 600], 3)).toEqual({ sum: 1500, count: 2 });
        expect(positiveSalesWindow([700, 900, 0, 600], 1)).toEqual({ sum: 600, count: 1 });
        expect(positiveSalesWindow([500], 3)).toEqual({ sum: 500, count: 1 });
        expect(positiveSalesWindow([], 3)).toEqual({ sum: 0, count: 0 });
    });

    test("AC23: adds Toko and Gudang to gross of every PERCENTAGE month before the stock allocation; FC Safety does not change", () => {
        const stored = rows();
        const actual = buildForecastResponse(product(60, 50, 25), months, stored, fcSafety(150), history, 500, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1280, 1180]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([280, 280]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([780, 1180]);
        expect(actual.monthly_data.map((m) => m.base_forecast)).toEqual([1000, 900]);
        expect(actual.need_produce).toBe(780);
        expect(actual.total_forecast).toBe(1960);
        expect(actual.safety_stock).toBe(150);
        expect(actual.total_demand).toBe(2110);
        expect(actual).toMatchObject({ safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20 });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
        // The read never writes the addition back to the stored rows.
        expect(stored.map((row) => [Number(row.base_forecast), Number(row.final_forecast)])).toEqual([[1000, 1000], [900, 900]]);
    });

    test("opening stock larger than M1 carries less stock to M2 than without the addition", () => {
        // AC24: M1 gross 1,280 leaves 720; M2 gross 1,180 then ends at 460 (before this change: 180).
        const withAddition = buildForecastResponse(product(60, 50, 25), months, rows(), fcSafety(150), history, 2000, addition);
        expect(withAddition.monthly_data.map((m) => m.final_forecast)).toEqual([0, 460]);
        expect(withAddition.need_produce).toBe(0);
        expect(withAddition.stock_surplus).toBe(720);
        expect(withAddition.stock_covered_until).toEqual({ month: 11, year: 2026 });

        const without = buildForecastResponse(product(60, 50, 25), months, rows(), fcSafety(150), history, 2000);
        expect(without.monthly_data.map((m) => m.final_forecast)).toEqual([0, 0]);
        expect(without.stock_surplus).toBe(1000);
        expect(without.stock_covered_until).toEqual({ month: 12, year: 2026 });
    });

    test("without Toko and Gudang the response equals the response before this feature", () => {
        const actual = buildForecastResponse(product(60, 50, 25), months, rows(), fcSafety(150), history, 500);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 900]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([0, 0]);
        expect(actual.need_produce).toBe(500);
        expect(actual).toMatchObject({ safety_stock_outlet: 0, safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0 });
    });

    test("a negative stored gross M1 starts from 0 when the addition applies", () => {
        const negative: ForecastRow[] = [{ ...forecastRow(11, 100), model_used: "PERCENTAGE", base_forecast: new Prisma.Decimal(-50) }];
        const actual = buildForecastResponse(product(60, 50, 25), [months[0]!], negative, new Map(), history, 0, addition);
        expect(actual.monthly_data[0]?.gross_forecast).toBe(280);
        expect(actual.need_produce).toBe(280);
    });

    // AC25: only the PERCENTAGE month gets the addition; a month without a row and a MODEL month keep their gross.
    test("AC25: M1 PERCENTAGE gets 280; M2 without a row and M3 MODEL keep their gross; a FG Others gets 0 in every month", () => {
        const threeMonths = [{ month: 11, year: 2026 }, { month: 12, year: 2026 }, { month: 1, year: 2027 }];
        const stored: ForecastRow[] = [
            { ...forecastRow(11, 1000), model_used: "PERCENTAGE" },
            { ...forecastRow(1, 500), year: 2027 },
        ];
        const actual = buildForecastResponse(product(60, 50, 25), threeMonths, stored, new Map(), history, 0, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1280, 0, 500]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([280, 0, 0]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([1280, 0, 500]);
        expect(actual.need_produce).toBe(1280);
        expect(actual.total_forecast).toBe(1780);
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);

        const others = buildForecastResponse(product(60, 50, 25), threeMonths, stored, new Map(), history, 0,
            resolveScopedSafetyAddition({ gate: { isOthers: true, hasPercentageMonth: true }, scope: { percentage: 20, salesWindowMonths: 1, applicationMonths: 12 }, fgCode: "FG-PCT", sales: [800], outletSafetyStock: new Map([["FG-PCT", 120]]) }), true);
        expect(others.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 0, 500]);
        expect(others.monthly_data.map((m) => m.safety_addition)).toEqual([0, 0, 0]);
        expect(others.safety_stock_outlet).toBe(0);
        expect(others.safety_stock_warehouse).toBe(0);
    });

    // AC29: a MODEL M1 gets no addition; a PERCENTAGE M2 gets 280. The FG fields still carry 120 and 160.
    test("AC29: mixed window from separate runs adds Toko and Gudang to the PERCENTAGE M2 only", () => {
        const window = [{ month: 11, year: 2026 }, { month: 12, year: 2026 }];
        const stored: ForecastRow[] = [forecastRow(11, 1000), { ...forecastRow(12, 900), model_used: "PERCENTAGE" }];
        const actual = buildForecastResponse(product(60, 50, 25), window, stored, new Map(), history, 500, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 1180]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([0, 280]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([500, 1180]);
        expect(actual.need_produce).toBe(500);
        expect(actual.total_forecast).toBe(1680);
        expect(actual.total_demand).toBe(1680);
        expect(actual).toMatchObject({ safety_stock_outlet: 120, safety_stock_warehouse: 160 });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });

    // ui.md example 1: four PERCENTAGE months, opening stock 1,500, FC Safety 150 on the anchor month.
    test("ui.md example 1: four PERCENTAGE months get Toko and Gudang; final 0, 960, 1,230, 1,380", () => {
        const window = [{ month: 11, year: 2026 }, { month: 12, year: 2026 }, { month: 1, year: 2027 }, { month: 2, year: 2027 }];
        const stored: ForecastRow[] = [
            { ...forecastRow(11, 1000), model_used: "PERCENTAGE" },
            { ...forecastRow(12, 900), model_used: "PERCENTAGE" },
            { ...forecastRow(1, 950), year: 2027, model_used: "PERCENTAGE" },
            { ...forecastRow(2, 1100), year: 2027, model_used: "PERCENTAGE" },
        ];
        const actual = buildForecastResponse(product(60, 50, 25), window, stored, fcSafety(150), history, 1500, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1280, 1180, 1230, 1380]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([280, 280, 280, 280]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([0, 960, 1230, 1380]);
        expect(actual.total_forecast).toBe(3570);
        expect(actual.safety_stock).toBe(150);
        expect(actual.total_demand).toBe(3720);
        expect(actual.need_produce).toBe(0);
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });

    // The engine stores a MODEL M1 with the safety ratio inside it, so FC Safety is already in Total Fc.
    test("MODEL counts FC Safety once: Total Demand = Total Fc", () => {
        const model: ForecastRow[] = [forecastRow(11, 1000), forecastRow(12, 900)];
        const actual = buildForecastResponse(product(60, 50, 25), months, model, fcSafety(150), history, 500);
        expect(actual.total_forecast).toBe(1400);
        expect(actual.safety_stock).toBe(150);
        expect(actual.total_demand).toBe(1400);
    });

    test("PERCENTAGE and a period without an M1 row keep FC Safety outside Total Fc", () => {
        const percentage = buildForecastResponse(product(60, 50, 25), months, rows(), fcSafety(150), history, 500);
        expect(percentage.total_demand).toBe(percentage.total_forecast + 150);
        const noRow = buildForecastResponse(product(60, 50, 25), months, [], fcSafety(150), history, 0);
        expect(noRow.total_demand).toBe(noRow.total_forecast + 150);
    });
});

describe("Safety addition decision (method-scope BR3, BR4)", () => {
    const outlet = new Map([["FG-PCT", 120]]);
    const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 12 };
    const none = NO_SAFETY_ADDITION;

    test.each([
        ["a regular FG with a PERCENTAGE month in the window", false, true, addition],
        ["a regular FG with no PERCENTAGE month in the window", false, false, none],
        ["a regular FG without any window row", false, false, none],
        ["an FG Others with a PERCENTAGE month in the window", true, true, none],
        ["an FG Others with no PERCENTAGE month in the window", true, false, none],
    ] as const)("%s", (_name, isOthers, hasPercentageMonth, expected) => {
        expect(resolveScopedSafetyAddition({ gate: { isOthers, hasPercentageMonth }, scope: { percentage: 20, salesWindowMonths: 1, applicationMonths: 12 }, fgCode: "FG-PCT", sales: [800], outletSafetyStock: outlet })).toEqual(expected);
    });

    test("an FG Others reads Safety Stock 0 and Total Demand = Total Fc, whatever FC Safety row exists", () => {
        const months = [{ month: 11, year: 2026 }];
        const stored: ForecastRow[] = [{ ...forecastRow(11, 500), model_used: "PERCENTAGE" }];
        const fcSafety = new Map<string, SafetyStockRow>([["11|2026", {
            id: 1, fg_id: "fg-parameter-columns", month: 11, year: 2026,
            mean_absolute_error: new Prisma.Decimal(0), safety_stock_quantity: new Prisma.Decimal(150),
            safety_stock_ratio: new Prisma.Decimal(0), z_value_used: new Prisma.Decimal(1.65), lead_time_used: null,
            additional_ratio: new Prisma.Decimal(0), avg_forecast: null, total_forecast: null,
            need_produce: new Prisma.Decimal(0),
            created_at: new Date("2026-11-01T00:00:00.000Z"), updated_at: new Date("2026-11-01T00:00:00.000Z"),
        }]]);
        const others = buildForecastResponse(product(60, 50, 20), months, stored, fcSafety, [{ month: 10, year: 2026, actual_sales: 800 }], 0, undefined, true);
        expect(others.safety_stock).toBe(0);
        expect(others.total_demand).toBe(others.total_forecast);
        expect(others.total_forecast).toBe(500);
        const regular = buildForecastResponse(product(60, 50, 20), months, stored, fcSafety, [{ month: 10, year: 2026, actual_sales: 800 }], 0);
        expect(regular.safety_stock).toBe(150);
    });
});


describe("Scoped Safety Stock addition (percentage-settings BR1, BR5–BR7, BR12, BR13)", () => {
    const scope = (percentage: number, salesWindowMonths: number, applicationMonths: number): SafetyScopeSettings => ({ percentage, salesWindowMonths, applicationMonths });
    const regular = { isOthers: false, hasPercentageMonth: true };
    const toko = new Map([["FG-PCT", 120]]);
    // Window of `count` months from November 2026; `models` and `bases` are per month, a null model means no row.
    const windowOf = (count: number) => Array.from({ length: count }, (_, index) => ({ month: ((10 + index) % 12) + 1, year: 2026 + Math.floor((10 + index) / 12) }));
    const rowsFor = (models: Array<ForecastRow["model_used"] | null>, base: number): ForecastRow[] =>
        windowOf(models.length).flatMap((m, index) => models[index] === null ? [] : [{ ...forecastRow(m.month, base), year: m.year, model_used: models[index]! }]);
    const sales = [{ month: 10, year: 2026, actual_sales: 1400 }];

    test("AC1: Top 6 with Sales 900, 1,100, 1,000, N 3 and p 30 gives Gudang 300 and carries n", () => {
        const actual = resolveScopedSafetyAddition({ gate: regular, scope: scope(30, 3, 3), fgCode: "FG-PCT", sales: [900, 1100, 1000], outletSafetyStock: toko });
        expect(actual).toEqual({ outlet: 120, warehouse: 300, warehousePercentage: 30, applicationMonths: 3 });
    });

    test("AC3: rounds half up in integers over the window; one month window keeps today's value", () => {
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(30, 1, 6), fgCode: null, sales: [805], outletSafetyStock: toko }).warehouse).toBe(242);
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(30, 3, 6), fgCode: null, sales: [131, 132, 132], outletSafetyStock: toko }).warehouse).toBe(40);
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(10, 3, 6), fgCode: null, sales: [104, 105, 0], outletSafetyStock: toko }).warehouse).toBe(10);
    });

    test("the window is the last N of the loaded months; older loaded months never count", () => {
        // 700 is outside N 3: (900 + 0 + 600) × 20 ÷ (2 × 100) = 150.
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(20, 3, 6), fgCode: null, sales: [9000, 700, 900, 0, 600].slice(-4), outletSafetyStock: toko }).warehouse).toBe(150);
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(20, 3, 6), fgCode: null, sales: [9000, 700, 900, 0, 600], outletSafetyStock: toko }).warehouse).toBe(150);
    });

    test("BR5: Toko comes from the Outlet Sales map whatever the sales window or n", () => {
        for (const settings of [scope(30, 1, 1), scope(30, 12, 12), scope(0, 5, 2)]) {
            expect(resolveScopedSafetyAddition({ gate: regular, scope: settings, fgCode: "FG-PCT", sales: [900, 1100, 1000], outletSafetyStock: toko }).outlet).toBe(120);
        }
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(30, 3, 3), fgCode: "FG-UNKNOWN", sales: [900], outletSafetyStock: toko }).outlet).toBe(0);
        expect(resolveScopedSafetyAddition({ gate: regular, scope: scope(30, 3, 3), fgCode: null, sales: [900], outletSafetyStock: toko }).outlet).toBe(0);
    });

    // AC11 is split: this test is the resolver subcase (unit). The FG Others read with PERCENTAGE rows and the MODEL month inside n are the service tests
    // in forecast.safety-addition.test.ts and the mapper test below that builds months from the resolver result.
    test("AC11 (unit subcase, resolver gate): an FG Others and a regular FG without a PERCENTAGE month in n get an explicit zero addition", () => {
        const others = resolveScopedSafetyAddition({ gate: { isOthers: true, hasPercentageMonth: true }, scope: scope(30, 3, 3), fgCode: "FG-PCT", sales: [900], outletSafetyStock: toko });
        expect(others).toEqual(NO_SAFETY_ADDITION);
        // The explicit zeros: Toko 0 although the map holds 120, Gudang 0 although Sales 900 × 30 % is 270, and no month receives it (n 0).
        expect([others.outlet, others.warehouse, others.warehousePercentage, others.applicationMonths]).toEqual([0, 0, 0, 0]);
        expect(resolveScopedSafetyAddition({ gate: { isOthers: false, hasPercentageMonth: false }, scope: scope(30, 3, 3), fgCode: "FG-PCT", sales: [900], outletSafetyStock: toko })).toEqual(NO_SAFETY_ADDITION);
    });

    test("AC11 (mapper subcase): the result for an FG Others gives 0 in every PERCENTAGE month and in a MODEL month inside n", () => {
        const resolved = resolveScopedSafetyAddition({ gate: { isOthers: true, hasPercentageMonth: true }, scope: scope(30, 3, 3), fgCode: "FG-PCT", sales: [900], outletSafetyStock: toko });
        const percentage = buildForecastResponse(product(60, 50, 25), windowOf(3), rowsFor(Array(3).fill("PERCENTAGE"), 1000), new Map(), sales, 0, resolved);
        const withModel = buildForecastResponse(product(60, 50, 25), windowOf(3), rowsFor(["LINEAR_REGRESSION", "PERCENTAGE", "PERCENTAGE"], 1000), new Map(), sales, 0, resolved);

        expect(percentage.monthly_data.map((m) => m.safety_addition)).toEqual([0, 0, 0]);
        expect(percentage.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 1000, 1000]);
        expect(withModel.monthly_data.map((m) => m.safety_addition)).toEqual([0, 0, 0]);
        expect(withModel.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 1000, 1000]);
    });

    test("hasPercentageMonthWithin counts window months k ≤ n only; a month without a row still counts as a month", () => {
        const window = windowOf(4);
        expect(hasPercentageMonthWithin(window, rowsFor(["LINEAR_REGRESSION", "PERCENTAGE", "PERCENTAGE", "PERCENTAGE"], 100), 1)).toBe(false);
        expect(hasPercentageMonthWithin(window, rowsFor(["LINEAR_REGRESSION", "PERCENTAGE", "PERCENTAGE", "PERCENTAGE"], 100), 2)).toBe(true);
        expect(hasPercentageMonthWithin(window, rowsFor([null, null, "PERCENTAGE", "PERCENTAGE"], 100), 2)).toBe(false);
        expect(hasPercentageMonthWithin(window, rowsFor([null, null, "PERCENTAGE", "PERCENTAGE"], 100), 3)).toBe(true);
        expect(hasPercentageMonthWithin(window, [], 4)).toBe(false);
    });

    test("AC4: n 3 with a window of 6 months adds 280 to M1–M3 only; Total Fc 6,840 (before: 7,680)", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 3 };
        const stored = rowsFor(Array(6).fill("PERCENTAGE"), 1000);
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(6), stored, new Map(), sales, 0, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([280, 280, 280, 0, 0, 0]);
        expect(actual.monthly_data.map((m) => m.final_forecast)).toEqual([1280, 1280, 1280, 1000, 1000, 1000]);
        expect(actual.total_forecast).toBe(6840);
        // The FG-level fields still show the addition (Toko and Gudang), not a per-month value.
        expect(actual).toMatchObject({ safety_stock_outlet: 120, safety_stock_warehouse: 160 });
        expect(ResponseForecastSchema.parse(actual)).toEqual(actual);
    });

    // AC5 is split: this test covers the n 6 arithmetic (unit subcase). Rank 4 → Top 6 and rank 7 → Lainnya are the `resolveSafetyScope` rank test below
    // and the AC5 service test in forecast.safety-addition.test.ts.
    test("AC5 (unit subcase, n 6 as resolved): n 6 over the same window adds 280 to every month; Total Fc 7,680", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 6 };
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(6), rowsFor(Array(6).fill("PERCENTAGE"), 1000), new Map(), sales, 0, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual(Array(6).fill(1280));
        expect(actual.total_forecast).toBe(7680);
    });

    test("AC6: n 6 with a window of 4 months adds 280 to each of the 4 months", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 6 };
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(4), rowsFor(Array(4).fill("PERCENTAGE"), 1000), new Map(), sales, 0, addition);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([280, 280, 280, 280]);
    });

    test("AC27: n 2, M1 MODEL, M2–M3 PERCENTAGE, addition 280: only M2 gets 280", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 2 };
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(3), rowsFor(["LINEAR_REGRESSION", "PERCENTAGE", "PERCENTAGE"], 1000), new Map(), sales, 0, addition);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([0, 280, 0]);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 1280, 1000]);
    });

    test("BR6: k counts a month without a row; n 2 with M1 missing leaves M3 without addition", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 2 };
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(3), rowsFor([null, "PERCENTAGE", "PERCENTAGE"], 1000), new Map(), sales, 0, addition);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([0, 280, 0]);
    });

    test("AC18: M1 MODEL final 1,000, M2 PERCENTAGE gross 900, Toko 120, Gudang 160, stock 500, n 3", () => {
        const addition = { outlet: 120, warehouse: 160, warehousePercentage: 20, applicationMonths: 3 };
        const stored: ForecastRow[] = [
            { ...forecastRow(11, 1000), model_used: "LINEAR_REGRESSION" },
            { ...forecastRow(12, 900), model_used: "PERCENTAGE" },
        ];
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(2), stored, new Map(), sales, 500, addition);
        expect(actual.monthly_data.map((m) => m.gross_forecast)).toEqual([1000, 1180]);
        expect(actual.need_produce).toBe(500);
    });

    test("NO_SAFETY_ADDITION applies to no month", () => {
        expect(NO_SAFETY_ADDITION.applicationMonths).toBe(0);
        const actual = buildForecastResponse(product(60, 50, 25), windowOf(2), rowsFor(["PERCENTAGE", "PERCENTAGE"], 1000), new Map(), sales, 0);
        expect(actual.monthly_data.map((m) => m.safety_addition)).toEqual([0, 0]);
    });

    test.each([
        ["live regular, no M1 row", false, null, false],
        ["live Others, no M1 row", true, null, true],
        ["DRAFT row follows the live flag (regular)", false, { status: "DRAFT", is_others_snapshot: true }, false],
        ["DRAFT row follows the live flag (Others)", true, { status: "ADJUSTED", is_others_snapshot: false }, true],
        ["FINALIZED snapshot regular, master moved to Others", true, { status: "FINALIZED", is_others_snapshot: false }, false],
        ["FINALIZED snapshot Others, master moved to regular", false, { status: "FINALIZED", is_others_snapshot: true }, true],
        ["FINALIZED without a snapshot falls back to the live flag", true, { status: "FINALIZED", is_others_snapshot: null }, true],
    ] as const)("BR13 effectiveIsOthers: %s", (_name, live, m1Row, expected) => {
        expect(effectiveIsOthers({ is_others: live }, m1Row)).toBe(expected);
    });

    test("BR1, AC5 (unit subcase, rank): group rank 1–6 is Top 6; rank 7, no rank, and no group are Lainnya", () => {
        const context: Pick<ForecastSafetyContext, "scopes" | "ranks"> = {
            scopes: { top6: scope(30, 3, 6), others: scope(10, 1, 3) },
            ranks: new Map([["g1", 1], ["g4", 4], ["g6", 6], ["g7", 7]]),
        };
        expect(resolveSafetyScope("g1", context)).toEqual(scope(30, 3, 6));
        expect(resolveSafetyScope("g4", context)).toEqual(scope(30, 3, 6));
        expect(resolveSafetyScope("g6", context)).toEqual(scope(30, 3, 6));
        expect(resolveSafetyScope("g7", context)).toEqual(scope(10, 1, 3));
        expect(resolveSafetyScope("unranked", context)).toEqual(scope(10, 1, 3));
        expect(resolveSafetyScope(null, context)).toEqual(scope(10, 1, 3));
        expect(resolveSafetyScope(undefined, context)).toEqual(scope(10, 1, 3));
    });
});
