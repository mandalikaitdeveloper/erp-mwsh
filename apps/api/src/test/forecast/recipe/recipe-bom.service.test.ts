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

  test("missing actual history yields zero Safety regardless of persisted Safety", async () => {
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
