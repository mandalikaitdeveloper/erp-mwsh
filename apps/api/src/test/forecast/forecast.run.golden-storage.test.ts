// BR8 of the golden fixtures (ADR 0019 Decision 4a): the FG run stores quantities and ratios
// with 2 decimals. Each case with `stored` values in the golden JSON runs through the exported
// processRunChunk on the test database; the written rows must equal the hand-computed text.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import fixture from "../golden/model-safety-stock.json" with { type: "json" };
import { resolveModelSafetyStock } from "../../lib/planning/forecast.formula.utils.js";
import {
    processRunChunk,
    type BatchRow,
    type SafetyStockSeed,
} from "../../modules/application/forecast/internal/forecast.run.shared.js";

const ACTOR = "forecast.golden-storage@test.local";
const PREFIX = "FC-GLD-";
const M1 = { month: 1, year: 2030 };
const M2 = { month: 2, year: 2030 };

type StoredCase = {
    id: string;
    subject: string;
    inputs: {
        engineMae: number;
        firstForecast: number;
        lastActual: number;
        zValue: number | null;
        leadTimeDays: number | null;
        useLeadTime: boolean;
    };
    stored?: Record<string, string>;
    storage_inputs?: { m2_base_forecast: number; m2_manual_ratio: number; opening_stock: number };
    retired?: unknown;
};

const storedCases = (fixture.cases as unknown as StoredCase[]).filter(
    (golden) => golden.stored && !golden.retired && golden.subject === "resolveModelSafetyStock",
);

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

const row = (fgId: string, period: { month: number; year: number }, base: number, isActionable: boolean, stock: number): BatchRow => ({
    fg_id: fgId,
    month: period.month,
    year: period.year,
    base_forecast: base,
    trend: "STABLE",
    model_used: "LINEAR_REGRESSION",
    system_ratio: 0,
    is_actionable: isActionable,
    absolute_error: null,
    mape: null,
    current_stock: stock,
});

async function storeCase(golden: StoredCase) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${PREFIX}${golden.id}`,
            slug: `${PREFIX}${golden.id}`.toLowerCase().replace(/\./g, "-"),
            name: `Golden ${golden.id}`,
            updated_by: ACTOR,
        },
    });
    const safety = resolveModelSafetyStock(golden.inputs);
    const extra = golden.storage_inputs;
    const stock = extra?.opening_stock ?? 0;
    const rows = [row(fg.id, M1, golden.inputs.firstForecast, true, stock)];
    if (extra) rows.push(row(fg.id, M2, extra.m2_base_forecast, false, stock));
    const seed: SafetyStockSeed = {
        fg_id: fg.id,
        mae: safety.mae,
        ss_qty: safety.safetyStockQuantity,
        ss_ratio: safety.safetyStockRatio,
        z_value: safety.zValue,
        lead_time_used: safety.leadTimeDays,
        total_forecast: rows.reduce((sum, r) => sum + r.base_forecast, 0),
        avg_forecast: golden.inputs.firstForecast,
    };
    const manual = new Map<string, number>();
    if (extra) manual.set(`${fg.id}|${M2.month}|${M2.year}`, extra.m2_manual_ratio);

    await prisma.$transaction((tx) =>
        processRunChunk({
            tx,
            chunkFgIds: [fg.id],
            isTargetedRun: true,
            rowsByFg: new Map([[fg.id, rows]]),
            safetyStockSeeds: new Map([[fg.id, seed]]),
            existingAdditionalRatios: manual,
            monthsRange: extra ? [M1, M2] : [M1],
            startMonth: M1.month,
            startYear: M1.year,
            generatedIn: "2029-12-01",
            actorEmail: ACTOR,
        }),
    );
    return fg.id;
}

async function readStored(fgId: string): Promise<Record<string, string>> {
    const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
        where: { fg_id_month_year: { fg_id: fgId, month: M1.month, year: M1.year } },
    });
    const forecasts = await prisma.forecast.findMany({
        where: { fg_id: fgId },
        orderBy: [{ year: "asc" }, { month: "asc" }],
    });
    return {
        safety_stock_quantity: safety.safety_stock_quantity.toFixed(2),
        safety_stock_ratio: safety.safety_stock_ratio.toFixed(2),
        need_produce: safety.need_produce.toFixed(2),
        final_forecast_m1: forecasts[0]?.final_forecast.toFixed(2) ?? "missing",
        final_forecast_m2: forecasts[1]?.final_forecast.toFixed(2) ?? "missing",
    };
}

describe("golden storage: the FG run keeps 2 decimals (BR8)", () => {
    test("the golden set has cases with stored values", () => {
        expect(storedCases.length).toBeGreaterThan(0);
    });

    test.each(storedCases.map((golden) => [golden.id, golden] as const))(
        "%s stores its hand-computed 2-decimal values",
        async (_id, golden) => {
            const fgId = await storeCase(golden);

            const stored = await readStored(fgId);

            for (const [column, text] of Object.entries(golden.stored ?? {})) {
                expect({ column, value: stored[column] }).toEqual({ column, value: text });
            }
        },
    );
});
