// Golden fixtures for the BOM projection of a Model FG (rm-model-safety, ADR 0019, rule T13).
// The expected values live in rm-model-safety.json and were computed by hand from README BR2–BR5.
// This file seeds each case as items and calls the item readers (loadItemBomNeeds, resolveModelSafety); it never computes an expected value.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import fixture from "./rm-model-safety.json" with { type: "json" };
import prisma from "../../config/prisma.js";
import { loadItemBomNeeds } from "../../modules/application/forecast/recipe/recipe-bom.item.shared.js";
import { resolveModelSafety } from "../../modules/application/forecast/recipe/recipe-bom.shared.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";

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
const DEFAULT_PRECISION = 6;

const items = itemPlanningFixture(FG_PREFIX);

const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));
const shift = (start: { start_month: number; start_year: number }, offset: number) => {
    const index = start.start_year * 12 + start.start_month - 1 + offset;
    return { month: (index % 12) + 1, year: Math.floor(index / 12) };
};

// The fixture pins FG Forecast active (BR1) and restores the settings row after each case.
beforeAll(() => items.cleanup());
beforeEach(() => items.pinSetting());
afterEach(async () => {
    await items.cleanup();
    await items.restoreSetting();
});
afterAll(() => items.cleanup());

/**
 * Seeds one FG item with a one-line recipe to an RM item (line 1 × 1, no size). The RM need is the FG net forecast after
 * the stock allocation and the FG safety line; the unrounded M1 read comes from `resolveModelSafety` on the stored rows.
 */
async function runCase(golden: GoldenCase): Promise<Record<string, number>> {
    const { period, m1, later_finals: laterFinals, safety, opening_stock: openingStock } = golden.inputs;
    const fg = await items.createFg({ sku: `${FG_PREFIX}${golden.id}` });
    const rm = await items.createRm({ sku: `${FG_PREFIX}${golden.id}-RM` });
    await items.setRecipe(fg.id, [{ componentId: rm.id, quantity: 1 }]);
    const rows = [m1, ...laterFinals.map((final) => ({ model_used: m1.model_used, is_actionable: false, base: final, final }))];
    await prisma.forecast.createMany({
        data: rows.map((row, offset) => {
            const { month, year } = shift(period, offset);
            return {
                item_id: fg.id, item_type: "FG" as const, month, year,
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
                item_id: fg.id, item_type: "FG", month: period.start_month, year: period.start_year,
                mean_absolute_error: new Prisma.Decimal(0),
                safety_stock_quantity: new Prisma.Decimal(safety.safety_stock_quantity),
                safety_stock_ratio: new Prisma.Decimal(safety.safety_stock_ratio),
                additional_ratio: new Prisma.Decimal(safety.additional_ratio),
                z_value_used: new Prisma.Decimal(1.65),
            },
        });
    }
    if (openingStock > 0) await items.setStock(fg.id, "FG", openingStock);

    const need = (await loadItemBomNeeds(prisma, period)).get(rm.id);
    if (!need) throw new Error(`${golden.id}: the RM item has no need`);
    // The unrounded M1 read before the stock allocation (plan note N2): the item reader rounds it inside the allocation.
    const m1Row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, month: period.start_month, year: period.start_year } });
    const safetyRow = await prisma.fGSafetyStock.findFirst({ where: { item_id: fg.id, month: period.start_month, year: period.start_year } });
    const fields: Record<string, number> = { safety_line: need.safety, m1_read: resolveModelSafety(m1Row, safetyRow ?? undefined).m1Read };
    need.monthly.forEach((month, index) => {
        fields[`net.${index}`] = month.value;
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
                const value = field === "m1_read" ? Number(actual.toFixed(expected.precision ?? DEFAULT_PRECISION)) : actual;
                expect({ field, value }).toEqual({ field, value: expected.value });
            }
        },
    );
});
