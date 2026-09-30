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

  test("includes is_others FG independently of recipe composition", async () => {
    await createFG("OTH", true);
    const result = await recipeService.list({ search: FG_PREFIX });
    expect(result.items.find((i) => i.fg_code === `${FG_PREFIX}OTH`)).toBeDefined();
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

  test("returns an empty recipe when FG is is_others", async () => {
    const fg = await createFG("OTH2", true);
    expect((await recipeService.detail(fg.slug)).items).toEqual([]);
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

  test("rejects missing FG and supports multi-RM recipes for Others FG", async () => {
    const rm = await createRM("E1");
    await expect(
      recipeService.upsert("missing-fg", { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();

    const fgOthers = await createFG("E-OTH", true);
    const rm2 = await createRM("E2");
    const saved = await recipeService.upsert(fgOthers.slug, {
      items: [{ rm_slug: rm.slug, quantity: 1 }, { rm_slug: rm2.slug, quantity: 2 }],
    }, ACTOR);
    expect(saved.item_count).toBe(2);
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
    expect(r1.items).toMatchObject([{ rm_slug: rmA.slug, quantity: 1 }]);
    expect(r2.items).toMatchObject([{ rm_slug: rmB.slug, quantity: 2 }]);
    const final = await recipeService.detail(fg.slug);
    expect(final.item_count).toBe(1);
    expect([rmA.slug, rmB.slug].includes(final.items[0]?.rm_slug ?? "")).toBe(true);
  });

  test.each(["FG", "RM"])("rejects a concurrent %s soft deletion without persisting a recipe", async (target) => {
    const fg = await createFG(`RACE-${target}`);
    const rm = await createRM(`RACE-${target}`);
    let release!: () => void;
    let ready!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const deletion = prisma.$transaction(async (tx) => {
      if (target === "FG") {
        await tx.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
      } else {
        await tx.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });
      }
      ready();
      await released;
    }, { timeout: 10000 });
    await locked;
    let settled = false;
    const saving = recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR)
      .then((value) => ({ value, error: undefined }), (error: unknown) => ({ value: undefined, error }))
      .finally(() => { settled = true; });
    try {
      // Wait for the writer to finish or block on a database lock before committing deletion.
      for (let attempt = 0; attempt < 200 && !settled; attempt++) {
        const [state] = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
          ) AS waiting
        `;
        if (state?.waiting) break;
        await Bun.sleep(5);
      }
    } finally {
      release();
      await deletion;
    }
    const result = await saving;
    expect(result.error).toBeDefined();
    expect(await prisma.fGRecipe.findUnique({ where: { fg_id: fg.id } })).toBeNull();
  });
});

describe("recipeService.materialOptions", () => {
  test("returns paginated searchable active normal RM without supplier fields", async () => {
    const active = await createRM("OPT-A");
    await createRM("OPT-OTH", true);
    const deleted = await createRM("OPT-DEL");
    await prisma.rawMaterial.update({ where: { id: deleted.id }, data: { deleted_at: new Date() } });
    const result = await recipeService.materialOptions({ search: "Recipe Svc RM OPT-", take: 1 });
    expect(result.total).toBe(1);
    expect(result.items).toEqual([{ slug: active.slug, name: active.name, barcode: active.barcode }]);
    expect(result.query).toEqual({ search: "Recipe Svc RM OPT-", take: 1 });
  });
});

describe("recipeService.destroy", () => {
  test("does not delete the recipe of a soft-deleted FG", async () => {
    const fg = await createFG("DEL-INACTIVE");
    const rm = await createRM("DEL-INACTIVE");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await prisma.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
    await expect(recipeService.destroy(fg.slug)).rejects.toThrow();
    expect(await prisma.fGRecipe.count({ where: { fg_id: fg.id } })).toBe(1);
  });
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
