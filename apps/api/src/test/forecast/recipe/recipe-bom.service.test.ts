import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";

const ACTOR = "bom.list@test.local";
const FG_PREFIX = "BOM-LS-FG-";
const RM_PREFIX = "bom-ls-rm-";
const UNIT_SLUG = "bom-ls-unit";
const CAT_SLUG = "bom-ls-cat";
const PERIOD = { start_month: 10, start_year: 2026, horizon: 4 };
const anchorDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: CAT_SLUG } });
  await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, options: { size?: number; isOthers?: boolean } = {}) {
  let sizeId: number | undefined;
  if (options.size !== undefined) {
    const size = await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
    sizeId = size.id;
  }
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `BOM LS FG ${suffix}`,
      is_others: options.isOthers ?? false,
      size_id: sizeId,
      updated_by: ACTOR,
    },
  });
}

async function createRM(suffix: string) {
  const unit = await prisma.unit.upsert({ where: { slug: UNIT_SLUG }, create: { name: "BOM LS Unit", slug: UNIT_SLUG }, update: {} });
  const category = await prisma.rawMatCategories.upsert({ where: { slug: CAT_SLUG }, create: { name: "BOM LS Category", slug: CAT_SLUG }, update: {} });
  return prisma.rawMaterial.create({
    data: {
      name: `BOM LS RM ${suffix}`,
      slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
      unit_id: unit.id,
      raw_mat_categories_id: category.id,
      updated_by: ACTOR,
    },
  });
}

async function setRecipe(fgId: string, lines: Array<{ rmId: string; quantity: number; useSize?: boolean }>) {
  await prisma.fGRecipe.create({ data: { fg_id: fgId, updated_by: ACTOR } });
  await prisma.fGRecipeItem.createMany({
    data: lines.map((line) => ({ fg_id: fgId, rm_id: line.rmId, quantity: new Prisma.Decimal(line.quantity), use_size_calc: line.useSize ?? false })),
  });
}

async function setForecast(fgId: string, month: number, year: number, value: number) {
  await prisma.forecast.create({
    data: {
      fg_id: fgId, month, year,
      base_forecast: new Prisma.Decimal(value),
      final_forecast: new Prisma.Decimal(value),
      forecast_for: anchorDate(month, year),
      generated_in: anchorDate(month, year),
    },
  });
}

async function setSafety(fgId: string, month: number, year: number, value: number) {
  await prisma.fGSafetyStock.create({
    data: {
      fg_id: fgId, month, year,
      mean_absolute_error: new Prisma.Decimal(0),
      safety_stock_quantity: new Prisma.Decimal(value),
      safety_stock_ratio: new Prisma.Decimal(0),
      z_value_used: new Prisma.Decimal(1.65),
    },
  });
}

describe("recipeService.list BOM enrichment", () => {
  test("enriches only the ordered page and preserves pagination", async () => {
    const rm = await createRM("PAGE");
    const fgA = await createFG("A");
    await setRecipe(fgA.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fgA.id, 10, 2026, 100);
    const fgB = await createFG("B");
    await setRecipe(fgB.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fgB.id, 10, 2026, 50);
    const fgC = await createFG("C");
    await setRecipe(fgC.id, [{ rmId: rm.id, quantity: 1 }]);

    const result = await recipeService.list({ search: FG_PREFIX, recipe_state: "with_recipe", take: 2, ...PERIOD });
    expect(result.total).toBe(3);
    expect(result.items).toHaveLength(2);
    for (const item of result.items) {
      expect(item.calculation).toBeDefined();
      expect(item.calculation?.period).toEqual(PERIOD);
    }
  });

  test("computes per-line requirements; a Model M1 row outside the first month of its run takes the Safety FC (rm-model-safety BR4)", async () => {
    const rm = await createRM("CALC");
    const fg = await createFG("CALC", { size: 2 });
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 0.125, useSize: true }]);
    await setForecast(fg.id, 10, 2026, 100);
    await setForecast(fg.id, 11, 2026, 200);
    await setSafety(fg.id, 10, 2026, 8);

    const result = await recipeService.list({ search: `${FG_PREFIX}CALC`, recipe_state: "with_recipe", ...PERIOD });
    const item = result.items.find((row) => row.fg_slug === fg.slug)!;
    expect(item.calculation?.eligible).toBe(true);
    expect(item.calculation?.forecast.map((entry) => entry.amount)).toEqual([
      { available: true, value: 100 },
      { available: true, value: 200 },
      { available: true, value: 0 },
      { available: true, value: 0 },
    ]);
    // The fixture row is Model and not actionable: S = 0, the FG safety line is ROUND(8) = 8.
    expect(item.calculation?.safety_stock).toEqual({ available: true, value: 8 });
    const ingredient = item.calculation?.ingredients[0];
    expect(ingredient?.line_index).toBe(0);
    expect(ingredient?.valid).toBe(true);
    expect(ingredient?.monthly.map((entry) => entry.amount)).toEqual([
      { available: true, value: 25 },
      { available: true, value: 50 },
      { available: true, value: 0 },
      { available: true, value: 0 },
    ]);
    // 8 × 0.125 × size 2 = 2.
    expect(ingredient?.safety_stock).toEqual({ available: true, value: 2 });
  });

  test("skips calculation for the without_recipe tab", async () => {
    const fg = await createFG("NONE");
    const result = await recipeService.list({ search: `${FG_PREFIX}NONE`, recipe_state: "without_recipe", ...PERIOD });
    const item = result.items.find((row) => row.fg_slug === fg.slug)!;
    expect(item.calculation).toBeUndefined();
  });

  test("marks a deleted-RM line invalid with missing amounts while keeping duplicates by line_index", async () => {
    const rm = await createRM("INVALID");
    const fg = await createFG("INVALID");
    await setRecipe(fg.id, [
      { rmId: rm.id, quantity: 1 },
      { rmId: rm.id, quantity: 2 },
    ]);
    await setForecast(fg.id, 10, 2026, 100);
    await prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });

    const result = await recipeService.list({ search: `${FG_PREFIX}INVALID`, recipe_state: "with_recipe", ...PERIOD });
    const item = result.items.find((row) => row.fg_slug === fg.slug)!;
    expect(item.calculation?.ingredients).toHaveLength(2);
    expect(item.calculation?.ingredients.map((entry) => entry.line_index)).toEqual([0, 1]);
    for (const ingredient of item.calculation?.ingredients ?? []) {
      expect(ingredient.valid).toBe(false);
      expect(ingredient.monthly.every((entry) => entry.amount.available === false)).toBe(true);
      expect(ingredient.safety_stock).toEqual({ available: false, value: null });
    }
  });

  test("a non-actionable Model M1 has safety 0 with a Safety FC of 0 or a missing row", async () => {
    const rm = await createRM("SAFETY");
    const zeroFg = await createFG("SAFETY-ZERO");
    await setRecipe(zeroFg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(zeroFg.id, 10, 2026, 10);
    await setSafety(zeroFg.id, 10, 2026, 0);
    const missingFg = await createFG("SAFETY-MISSING");
    await setRecipe(missingFg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(missingFg.id, 10, 2026, 10);

    const result = await recipeService.list({ search: `${FG_PREFIX}SAFETY`, recipe_state: "with_recipe", ...PERIOD });
    expect(result.items.find((row) => row.fg_slug === zeroFg.slug)?.calculation?.safety_stock).toEqual({ available: true, value: 0 });
    expect(result.items.find((row) => row.fg_slug === missingFg.slug)?.calculation?.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("list reads do not mutate FG or forecast timestamps", async () => {
    const rm = await createRM("READONLY");
    const fg = await createFG("READONLY");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 10);
    const before = {
      fg: (await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
    };
    await recipeService.list({ search: `${FG_PREFIX}READONLY`, recipe_state: "with_recipe", ...PERIOD });
    const after = {
      fg: (await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
    };
    expect(after).toEqual(before);
  });
});

// rm-model-safety (T9) AC5: the common data, horizon 4. FG X: period 11/2026, M1 row LINEAR_REGRESSION and the first
// month of its run, Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10, stored Final M1 300, M2 90,
// M3 95, M4 95, FG opening stock 0. RM R uses 2 per FG X. "Before T6" names the value before commit 8f48a95c6.
describe("recipeService.list Model safety line (rm-model-safety AC5)", () => {
  const NOV_PERIOD = { start_month: 11, start_year: 2026, horizon: 4 };
  const LATER_MONTHS = [{ month: 12, year: 2026, value: 90 }, { month: 1, year: 2027, value: 95 }, { month: 2, year: 2027, value: 95 }];
  let previousFgForecastActive: boolean | undefined;

  beforeEach(async () => {
    previousFgForecastActive = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.fg_forecast_active;
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: true }, update: { fg_forecast_active: true } });
  });
  afterEach(async () => {
    if (previousFgForecastActive !== undefined) {
      await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: previousFgForecastActive } });
    }
  });

  test("Recipe BOM of FG X: calculation.forecast M1 220 and safety_stock 80; Komposisi bahan of RM R: monthly M1 440 and safety_stock 160 (before T6: 300, 0, 600, 0)", async () => {
    const rm = await createRM("AC5");
    const fg = await createFG("AC5");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 2 }]);
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, base_forecast: new Prisma.Decimal(200), final_forecast: new Prisma.Decimal(300),
        additional_ratio: new Prisma.Decimal(10), model_used: "LINEAR_REGRESSION", is_actionable: true,
        forecast_for: anchorDate(11, 2026), generated_in: anchorDate(11, 2026),
      },
    });
    for (const later of LATER_MONTHS) await setForecast(fg.id, later.month, later.year, later.value);
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: new Prisma.Decimal(0), z_value_used: new Prisma.Decimal(1.65),
        safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(5),
      },
    });

    const result = await recipeService.list({ search: `${FG_PREFIX}AC5`, recipe_state: "with_recipe", ...NOV_PERIOD });

    const calculation = result.items.find((row) => row.fg_slug === fg.slug)?.calculation;
    // S = 200 × (35 + 5) ÷ 100 = 80; M1 read = 300 − 80 = 220; safety line ROUND(80) = 80.
    expect(calculation?.forecast).toEqual([
      { month: 11, year: 2026, amount: { available: true, value: 220 } },
      { month: 12, year: 2026, amount: { available: true, value: 90 } },
      { month: 1, year: 2027, amount: { available: true, value: 95 } },
      { month: 2, year: 2027, amount: { available: true, value: 95 } },
    ]);
    expect(calculation?.safety_stock).toEqual({ available: true, value: 80 });
    const ingredient = calculation?.ingredients[0];
    expect(ingredient?.rm_slug).toBe(rm.slug);
    expect(ingredient?.monthly).toEqual([
      { month: 11, year: 2026, amount: { available: true, value: 440 } },
      { month: 12, year: 2026, amount: { available: true, value: 180 } },
      { month: 1, year: 2027, amount: { available: true, value: 190 } },
      { month: 2, year: 2027, amount: { available: true, value: 190 } },
    ]);
    expect(ingredient?.safety_stock).toEqual({ available: true, value: 160 });
  });

  // CODE review be r1 BA2: the BOM product keeps every digit until the floor of each line.
  test("BA2: a later-month Model M1 with Safety FC 8,000,000,000,000,001 and recipe 0.999999 gives ingredient safety_stock 7,999,992,000,000,000 (BR4)", async () => {
    const rm = await createRM("BA2");
    const fg = await createFG("BA2");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal("0.999999"), use_size_calc: false } });
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, base_forecast: new Prisma.Decimal("10"), final_forecast: new Prisma.Decimal("10"),
        model_used: "LINEAR_REGRESSION", is_actionable: false,
        forecast_for: anchorDate(11, 2026), generated_in: anchorDate(10, 2026),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: new Prisma.Decimal("0"), z_value_used: new Prisma.Decimal("1.65"),
        safety_stock_quantity: new Prisma.Decimal("8000000000000001"), safety_stock_ratio: new Prisma.Decimal("35"), additional_ratio: new Prisma.Decimal("0"),
      },
    });

    const result = await recipeService.list({ search: `${FG_PREFIX}BA2`, recipe_state: "with_recipe", ...NOV_PERIOD });

    const calculation = result.items.find((row) => row.fg_slug === fg.slug)?.calculation;
    // Not the first month of its run: S = 0, the FG line is ROUND(Safety FC) = 8,000,000,000,000,001.
    expect(calculation?.safety_stock).toEqual({ available: true, value: 8000000000000001 });
    const ingredient = calculation?.ingredients[0];
    // 8,000,000,000,000,001 × 0.999999 = 7,999,992,000,000,000.999999; 20 digits round it to …001 before the floor.
    expect(ingredient?.safety_stock).toEqual({ available: true, value: 7999992000000000 });
    expect(ingredient?.monthly[0]?.amount).toEqual({ available: true, value: 9 });
  });
});
