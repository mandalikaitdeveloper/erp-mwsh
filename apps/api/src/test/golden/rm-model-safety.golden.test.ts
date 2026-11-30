// Golden fixtures for the BOM projection of a Model FG (rm-model-safety, ADR 0019, rule T13).
// The expected values live in rm-model-safety.json and were computed by hand from README BR2–BR5.
// This file seeds each case and calls loadBomProjection; it never computes an expected value.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import fixture from "./rm-model-safety.json" with { type: "json" };
import prisma from "../../config/prisma.js";
import { loadBomProjection } from "../../modules/application/forecast/recipe/recipe-bom.shared.js";

type Expected = { value: number | boolean; precision?: number };
type GoldenInputs = {
    period: { start_month: number; start_year: number; horizon: number };
    m1: { model_used: "LINEAR_REGRESSION"; is_actionable: boolean; base: string; final: string };
    later_finals: string[];
    safety: { safety_stock_quantity: string; safety_stock_ratio: string; additional_ratio: string } | null;
    opening_stock: number;
};
type GoldenCase = {
    id: string;
    inputs: GoldenInputs;
    expected: Record<string, Expected>;
    retired?: { reason: string; approved_on: string };
};

const FG_PREFIX = "GOLD-RMS-";
const ACTOR = "golden.rm-model-safety@test.local";
const DEFAULT_PRECISION = 6;

const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));
const shift = (start: { start_month: number; start_year: number }, offset: number) => {
    const index = start.start_year * 12 + start.start_month - 1 + offset;
    return { month: (index % 12) + 1, year: Math.floor(index / 12) };
};

async function cleanup() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
}

let previousActive: boolean | null = null;
beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { fg_forecast_active: true } });
    previousActive = setting?.fg_forecast_active ?? null;
    // Every case is FG Forecast active (BR1).
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: true }, update: { fg_forecast_active: true } });
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    if (previousActive === null) await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    else await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: previousActive } });
});

/** Seeds one FG from the case inputs and returns the projection fields that the case expects. */
async function runCase(golden: GoldenCase): Promise<Record<string, number>> {
    const { period, m1, later_finals: laterFinals, safety, opening_stock: openingStock } = golden.inputs;
    const code = `${FG_PREFIX}${golden.id}`;
    const fg = await prisma.finishGood.create({
        data: { code, slug: code.toLowerCase(), name: `Golden ${golden.id}`, status: "ACTIVE", updated_by: ACTOR },
    });
    const rows = [m1, ...laterFinals.map((final) => ({ model_used: m1.model_used, is_actionable: false, base: final, final }))];
    await prisma.forecast.createMany({
        data: rows.map((row, offset) => {
            const { month, year } = shift(period, offset);
            return {
                fg_id: fg.id, month, year,
                base_forecast: new Prisma.Decimal(row.base),
                final_forecast: new Prisma.Decimal(row.final),
                model_used: row.model_used,
                is_actionable: row.is_actionable,
                forecast_for: monthDate(month, year),
                generated_in: monthDate(month, year),
            };
        }),
    });
    if (safety) {
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: period.start_month, year: period.start_year,
                mean_absolute_error: new Prisma.Decimal(0),
                safety_stock_quantity: new Prisma.Decimal(safety.safety_stock_quantity),
                safety_stock_ratio: new Prisma.Decimal(safety.safety_stock_ratio),
                additional_ratio: new Prisma.Decimal(safety.additional_ratio),
                z_value_used: new Prisma.Decimal(1.65),
            },
        });
    }
    if (openingStock > 0) {
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "GOLD-RMS-LOC", period_month: monthDate(period.start_month, period.start_year), qty: openingStock },
        });
    }

    // The PS1 set returns the unrounded M1 read before the stock allocation (plan note N2).
    const entry = (await loadBomProjection(prisma, [fg.id], period, new Map(), undefined, new Set([fg.id]))).get(fg.id);
    if (!entry) throw new Error(`${golden.id}: the FG has no projection`);
    const fields: Record<string, number> = { safety_line: entry.projection.safety_stock.value ?? Number.NaN };
    fields.m1_read = entry.grossForecast?.[0]?.amount.value ?? Number.NaN;
    entry.projection.forecast.forEach((month, index) => {
        fields[`net.${index}`] = month.amount.value ?? Number.NaN;
    });
    return fields;
}

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test.each(activeCases.map((golden) => [golden.id, golden] as const))(
        "%s matches its hand-computed values",
        async (_id, golden) => {
            const result = await runCase(golden);

            for (const [field, expected] of Object.entries(golden.expected)) {
                const actual = result[field];
                if (typeof expected.value === "boolean" || actual === undefined) throw new Error(`${golden.id}: ${field} has no numeric result`);
                // Rounded to the case precision; the field name shows in a failure.
                expect({ field, value: Number(actual.toFixed(expected.precision ?? DEFAULT_PRECISION)) })
                    .toEqual({ field, value: expected.value });
            }
        },
    );
});
