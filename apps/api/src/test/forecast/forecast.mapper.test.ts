import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { buildForecastResponse } from "../../modules/application/forecast/internal/forecast.mapper.utils.js";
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
