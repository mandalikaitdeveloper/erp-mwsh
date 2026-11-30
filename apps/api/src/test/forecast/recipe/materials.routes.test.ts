import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponseRecipeMaterialSchema } from "@erp/shared/forecast/recipe/materials/materials.schema";

const RM_PREFIX = "bom-rt-rm-";
const FG_PREFIX = "BOM-RT-FG-";
const SUP_PREFIX = "bom-rt-sup-";
const UNIT_SLUG = "bom-rt-unit";
const CAT_SLUG = "bom-rt-cat";
const QUERY = "start_month=10&start_year=2026&horizon=1";

let superToken: string;
let noPermToken: string;
let recipeReadToken: string;
let recipeAndInventoryToken: string;

beforeAll(async () => {
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ["forecast:recipe:read", "forecast:recipe:write"],
    is_system: true, email: "superadmin@test.local",
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local",
  });
  recipeReadToken = await encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:read"], is_system: false, email: "staff@test.local",
  });
  recipeAndInventoryToken = await encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:read", "inventory:rm:read"], is_system: false, email: "staff@test.local",
  });
});

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SUP_PREFIX } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: CAT_SLUG } });
  await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createRM(suffix: string, options: { deleted?: boolean } = {}) {
  const unit = await prisma.unit.upsert({ where: { slug: UNIT_SLUG }, create: { name: "BOM RT Unit", slug: UNIT_SLUG }, update: {} });
  const category = await prisma.rawMatCategories.upsert({ where: { slug: CAT_SLUG }, create: { name: "BOM RT Category", slug: CAT_SLUG }, update: {} });
  return prisma.rawMaterial.create({
    data: {
      name: `BOM RT RM ${suffix}`,
      slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
      unit_id: unit.id,
      raw_mat_categories_id: category.id,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: "seed@test.local",
    },
  });
}

async function withPreferredSupplier(rmId: string, price: number, currency: "IDR" | "USD" = "IDR") {
  const suffix = Math.random().toString(36).slice(2, 8);
  const supplier = await prisma.supplier.create({
    data: { code: `BRT-${suffix}`, name: "BOM RT Supplier", slug: `${SUP_PREFIX}${suffix}`, source: "LOCAL", currency },
  });
  await prisma.supplierMaterial.create({
    data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rmId, unit_price: new Prisma.Decimal(price), is_preferred: true },
  });
}

describe("GET /api/app/forecast/recipe/materials/:rm_slug", () => {
  test("authorized response preserves native USD price and currency", async () => {
    const rm = await createRM("USD");
    await withPreferredSupplier(rm.id, 10, "USD");
    const res = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?${QUERY}`, {
      headers: { Authorization: `Bearer ${recipeAndInventoryToken}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    const parsed = ResponseRecipeMaterialSchema.parse(body.data);
    expect(parsed.commercial_access).toBe(true);
    if (parsed.commercial_access) {
      expect(parsed.commercial.price).toBe(10);
      expect(parsed.commercial.currency).toBe("USD");
    }
  });
  test("401 without a token and 403 without forecast:recipe:read", async () => {
    const rm = await createRM("AUTH");
    expect((await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?${QUERY}`)).status).toBe(401);
    const forbidden = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?${QUERY}`, {
      headers: { Authorization: `Bearer ${noPermToken}` },
    });
    expect(forbidden.status).toBe(403);
  });

  test("recipe-read actor gets the detail without commercial metadata", async () => {
    const rm = await createRM("READ");
    await withPreferredSupplier(rm.id, 500);
    const res = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?${QUERY}`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.commercial_access).toBe(false);
    expect("commercial" in body.data).toBe(false);
    const parsed = ResponseRecipeMaterialSchema.parse(body.data);
    expect(parsed.commercial_access).toBe(false);
  });

  test("inventory-RM-read additionally unlocks commercial metadata", async () => {
    const rm = await createRM("COMMERCIAL");
    await withPreferredSupplier(rm.id, 750);
    const res = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?${QUERY}`, {
      headers: { Authorization: `Bearer ${recipeAndInventoryToken}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.commercial_access).toBe(true);
    expect(body.data.commercial).toMatchObject({ supplier: "BOM RT Supplier", category: "BOM RT Category", source: "LOCAL", price: 750, currency: "IDR" });
    const parsed = ResponseRecipeMaterialSchema.parse(body.data);
    if (parsed.commercial_access) expect(parsed.commercial.price).toBe(750);
  });

  test("422 on an invalid or missing period", async () => {
    const rm = await createRM("PERIOD");
    const invalid = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?start_month=10&start_year=2026&horizon=0`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(invalid.status).toBe(422);
    const missing = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(missing.status).toBe(422);
  });

  test("404 for a missing or deleted RM", async () => {
    const missing = await app.request(`/api/app/forecast/recipe/materials/does-not-exist?${QUERY}`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(missing.status).toBe(404);
    const deleted = await createRM("DELETED", { deleted: true });
    const res = await app.request(`/api/app/forecast/recipe/materials/${deleted.slug}?${QUERY}`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(res.status).toBe(404);
  });

  test("keeps existing recipe subroutes working", async () => {
    const fg = await prisma.finishGood.create({
      data: { code: `${FG_PREFIX}MAT`, slug: "materials", name: "BOM RT FG materials", updated_by: "seed@test.local" },
    });
    const lookup = await app.request("/api/app/forecast/recipe/lookup/materials?take=1", {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(lookup.status).toBe(200);
    const detail = await app.request("/api/app/forecast/recipe/materials", {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(detail.status).toBe(200);
    expect((await detail.json()).data.fg_slug).toBe(fg.slug);
    const csv = await app.request("/api/app/forecast/recipe/export/csv?recipe_state=with_recipe", {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(csv.status).toBe(200);
  });

  test("serializes exact-period stock, minimum horizon and missing Forecast as zero", async () => {
    const rm = await createRM("PROOF");
    const fg = await prisma.finishGood.create({
      data: { code: `${FG_PREFIX}PROOF`, slug: `${FG_PREFIX}PROOF`.toLowerCase(), name: "BOM RT FG PROOF", updated_by: "seed@test.local" },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: "seed@test.local" } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(0.5) } });
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 10, year: 2026,
        base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100),
        forecast_for: new Date(Date.UTC(2026, 9, 1)), generated_in: new Date(Date.UTC(2026, 9, 1)),
      },
    });
    await prisma.rMStock.create({
      data: { rm_id: rm.id, location_id: "BOM-RT-LOC", period_month: new Date(Date.UTC(2026, 9, 1)), qty: new Prisma.Decimal(15) },
    });

    const res = await app.request(`/api/app/forecast/recipe/materials/${rm.slug}?start_month=10&start_year=2026&horizon=2`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });
    expect(res.status).toBe(200);
    const parsed = ResponseRecipeMaterialSchema.parse((await res.json()).data);
    expect(parsed.period.horizon).toBe(4);
    expect(parsed.allocations[0]?.monthly).toHaveLength(4);
    expect(parsed.stock).toBe(15);
    expect(parsed.total_requirement).toBe(50);
    expect(parsed.stock_gap).toBe(-35);
    expect(parsed.complete).toBe(true);
    expect(parsed.allocations).toHaveLength(1);
    expect(parsed.allocations[0]?.monthly[0]?.amount).toEqual({ available: true, value: 50 });
    expect(parsed.allocations[0]?.monthly[1]?.amount).toEqual({ available: true, value: 0 });
    expect(parsed.totals.monthly[1]).toEqual({ month: 11, year: 2026, value: 0, complete: true });
  });
});

describe("GET /api/app/forecast/recipe/materials/:rm_slug — BOM bound on the Model safety line (rm-model-safety BR11, AC18 b)", () => {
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

  async function seedModelMaterial(suffix: string, { base, final, ratio, manualRatio }: {
    base: number; final: number; ratio: number; manualRatio: string;
  }) {
    const nov = new Date(Date.UTC(2026, 10, 1));
    const rm = await createRM(suffix);
    const fgCode = `${FG_PREFIX}${suffix}`;
    const fg = await prisma.finishGood.create({
      data: { code: fgCode, slug: fgCode.toLowerCase(), name: `BOM RT FG ${suffix}`, status: "ACTIVE", updated_by: "seed@test.local" },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: "seed@test.local" } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal("999999999999") } });
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, base_forecast: new Prisma.Decimal(base), final_forecast: new Prisma.Decimal(final),
        model_used: "LINEAR_REGRESSION", is_actionable: true, forecast_for: nov, generated_in: nov,
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65,
        safety_stock_quantity: 1, safety_stock_ratio: ratio, additional_ratio: new Prisma.Decimal(manualRatio),
      },
    });

    return rm;
  }

  const requestMaterial = (slug: string) =>
    app.request(`/api/app/forecast/recipe/materials/${slug}?start_month=11&start_year=2026&horizon=4`, {
      headers: { Authorization: `Bearer ${recipeReadToken}` },
    });

  test("answers 400 with the BOM bound message when the safety line × recipe is above the safe integer (before T6: 200 with safety line 0)", async () => {
    // AC18 b: S = 10,349.9. The rounded safety line × recipe is 10,349,999,999,989,650; M1 read is 0.
    const rm = await seedModelMaterial("AC18B", { base: 1000, final: 1, ratio: 35, manualRatio: "999.99" });

    const res = await requestMaterial(rm.slug);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, code: "BAD_REQUEST", message: "Hasil perhitungan BOM melebihi batas angka yang didukung" });
  });

  test("answers 400 when M1 need and safety fit the bound but their sum exceeds it", async () => {
    // M1 read and safety line are both 5,000. Each converts to 4,999,999,999,995,000.
    // Only their sum, 9,999,999,999,990,000, exceeds the bound.
    const rm = await seedModelMaterial("TOTAL-BOUND", { base: 5000, final: 10000, ratio: 100, manualRatio: "0" });

    const res = await requestMaterial(rm.slug);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, code: "BAD_REQUEST", message: "Hasil perhitungan BOM melebihi batas angka yang didukung" });
  });
});
