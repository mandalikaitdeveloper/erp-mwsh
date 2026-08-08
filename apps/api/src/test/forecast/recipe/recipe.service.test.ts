import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";

const ACTOR = "recipe.svc@test.local";
const FG_PREFIX = "RCP-SVC-FG-";
const RM_PREFIX = "RCP-SVC-RM-";

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX.toLowerCase() } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-svc-cat" } });
  await prisma.unit.deleteMany({ where: { slug: { in: ["rcp-svc-unit-fg", "rcp-svc-unit-rm"] } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, isOthers = false) {
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Recipe Svc FG ${suffix}`,
      is_others: isOthers,
      updated_by: ACTOR,
    },
  });
}

async function createRM(suffix: string, isOthers = false) {
  const unit = await prisma.unit.upsert({
    where: { slug: "rcp-svc-unit-rm" },
    create: { name: "RCP-SVC-Unit-RM", slug: "rcp-svc-unit-rm" },
    update: {},
  });
  const cat = await prisma.rawMatCategories.upsert({
    where: { slug: "rcp-svc-cat" },
    create: { name: "RCP-SVC-Cat", slug: "rcp-svc-cat" },
    update: {},
  });
  return prisma.rawMaterial.create({
    data: {
      name: `Recipe Svc RM ${suffix}`,
      slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
      unit_id: unit.id,
      raw_mat_categories_id: cat.id,
      is_others: isOthers,
      updated_by: ACTOR,
    },
  });
}

describe("recipeService.list", () => {
  test("includes FG with no recipe yet, item_count 0", async () => {
    await createFG("A");
    const result = await recipeService.list({});
    const row = result.items.find((i) => i.fg_code === `${FG_PREFIX}A`);
    expect(row).toBeDefined();
    expect(row?.item_count).toBe(0);
    expect(row?.items).toEqual([]);
  });

  test("excludes is_others FG", async () => {
    await createFG("OTH", true);
    const result = await recipeService.list({ search: FG_PREFIX });
    expect(result.items.find((i) => i.fg_code === `${FG_PREFIX}OTH`)).toBeUndefined();
  });

  test("default sort (updated_at desc) puts a recently-edited recipe ahead of FG with no recipe yet", async () => {
    const fgNoRecipe = await createFG("NONE");
    const fgWithRecipe = await createFG("HAS");
    const rm = await createRM("SORT1");
    await recipeService.upsert(fgWithRecipe.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

    const result = await recipeService.list({ search: FG_PREFIX, take: 500 });
    const codes = result.items.map((i) => i.fg_code);
    const hasIdx = codes.indexOf(fgWithRecipe.code);
    const noneIdx = codes.indexOf(fgNoRecipe.code);
    expect(hasIdx).toBeGreaterThanOrEqual(0);
    expect(noneIdx).toBeGreaterThanOrEqual(0);
    expect(hasIdx).toBeLessThan(noneIdx); // recently-touched recipe sorts before the untouched FG
  });
});

describe("recipeService.detail", () => {
  test("FG without a recipe returns empty items, not 404", async () => {
    const fg = await createFG("B");
    const detail = await recipeService.detail(fg.slug);
    expect(detail.item_count).toBe(0);
    expect(detail.items).toEqual([]);
  });

  test("throws NotFoundError when FG slug does not exist", async () => {
    await expect(recipeService.detail("does-not-exist-slug")).rejects.toThrow();
  });

  test("throws NotFoundError when FG is is_others", async () => {
    const fg = await createFG("OTH2", true);
    await expect(recipeService.detail(fg.slug)).rejects.toThrow();
  });
});

describe("recipeService.upsert", () => {
  test("creates a new recipe with items", async () => {
    const fg = await createFG("C");
    const rm1 = await createRM("C1");
    const rm2 = await createRM("C2");

    const result = await recipeService.upsert(fg.slug, {
      description: "Resep C",
      items: [
        { rm_slug: rm1.slug, quantity: 2, use_size_calc: false },
        { rm_slug: rm2.slug, quantity: 0.5, use_size_calc: true },
      ],
    }, ACTOR);

    expect(result.item_count).toBe(2);
    expect(result.description).toBe("Resep C");
    expect(result.updated_by).toBe(ACTOR);
  });

  test("replaces items on second call (edit-in-place)", async () => {
    const fg = await createFG("D");
    const rm1 = await createRM("D1");
    const rm2 = await createRM("D2");

    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm1.slug, quantity: 1 }] }, ACTOR);
    const second = await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm2.slug, quantity: 3 }] }, ACTOR);

    expect(second.item_count).toBe(1);
    expect(second.items[0]?.rm_slug).toBe(rm2.slug);
  });

  test("throws NotFoundError when FG missing or is_others", async () => {
    const rm = await createRM("E1");
    await expect(
      recipeService.upsert("missing-fg", { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();

    const fgOthers = await createFG("E-OTH", true);
    await expect(
      recipeService.upsert(fgOthers.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();
  });

  test("throws BadRequestError when an rm_slug is missing or is_others", async () => {
    const fg = await createFG("F");
    await expect(
      recipeService.upsert(fg.slug, { items: [{ rm_slug: "does-not-exist", quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();

    const rmOthers = await createRM("F-OTH", true);
    await expect(
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmOthers.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();
  });

  test("two parallel upserts on the same fg_slug both succeed (idempotent, last-write-wins)", async () => {
    const fg = await createFG("G");
    const rmA = await createRM("G1");
    const rmB = await createRM("G2");

    const [r1, r2] = await Promise.all([
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmA.slug, quantity: 1 }] }, ACTOR),
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmB.slug, quantity: 2 }] }, ACTOR),
    ]);

    expect(r1.item_count).toBe(1);
    expect(r2.item_count).toBe(1);
    const final = await recipeService.detail(fg.slug);
    expect(final.item_count).toBe(1);
  });
});

describe("recipeService.destroy", () => {
  test("deletes the recipe and cascades items", async () => {
    const fg = await createFG("H");
    const rm = await createRM("H1");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

    const result = await recipeService.destroy(fg.slug);
    expect(result.message).toBeTruthy();

    const after = await recipeService.detail(fg.slug);
    expect(after.item_count).toBe(0);
  });

  test("throws NotFoundError when no recipe exists yet", async () => {
    const fg = await createFG("I");
    await expect(recipeService.destroy(fg.slug)).rejects.toThrow();
  });

  test("throws NotFoundError when FG slug does not exist", async () => {
    await expect(recipeService.destroy("does-not-exist-slug")).rejects.toThrow();
  });
});
