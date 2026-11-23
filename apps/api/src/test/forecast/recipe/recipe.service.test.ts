import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";
import { Client } from "pg";

const ACTOR = "recipe.svc@test.local";
const FG_PREFIX = "RCP-SVC-FG-";
const RM_PREFIX = "RCP-SVC-RM-";

const FG_CATEGORY_SLUGS = ["rcp-svc-fg-cat-a", "rcp-svc-fg-cat-b"];
const FG_SIZES = [7331, 7332];

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX.toLowerCase() } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-svc-cat" } });
  await prisma.unit.deleteMany({ where: { slug: { in: ["rcp-svc-unit-fg", "rcp-svc-unit-rm"] } } });
  await prisma.finishGoodCategory.deleteMany({ where: { slug: { in: FG_CATEGORY_SLUGS } } });
  await prisma.finishGoodSize.deleteMany({ where: { size: { in: FG_SIZES } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, isOthers = false, product?: { category_slug?: string; size?: number }) {
  const category = product?.category_slug
    ? await prisma.finishGoodCategory.upsert({ where: { slug: product.category_slug }, create: { slug: product.category_slug, name: product.category_slug.toUpperCase() }, update: {} })
    : null;
  const size = product?.size !== undefined
    ? await prisma.finishGoodSize.upsert({ where: { size: product.size }, create: { size: product.size }, update: {} })
    : null;
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Recipe Svc FG ${suffix}`,
      is_others: isOthers,
      updated_by: ACTOR,
      ...(category ? { category_id: category.id } : {}),
      ...(size ? { size_id: size.id } : {}),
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
  test("shows Discontinue FG in every recipe scope, hides New Launching, and counts both", async () => {
    const visible = await createFG("STATUS-VISIBLE");
    const discontinued = await createFG("STATUS-DISCONTINUE");
    const discontinuedEmpty = await createFG("STATUS-DISCONTINUE-EMPTY");
    const launching = await createFG("STATUS-NEW-LAUNCHING");
    const launchingEmpty = await createFG("STATUS-NEW-LAUNCHING-EMPTY");
    const rm = await createRM("STATUS");
    await recipeService.upsert(visible.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await recipeService.upsert(discontinued.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await recipeService.upsert(launching.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await prisma.finishGood.update({ where: { id: visible.id }, data: { status: "ACTIVE" } });
    await prisma.finishGood.updateMany({
      where: { id: { in: [discontinued.id, discontinuedEmpty.id] } },
      data: { status: "DISCONTINUE" },
    });
    await prisma.finishGood.updateMany({
      where: { id: { in: [launching.id, launchingEmpty.id] } },
      data: { status: "NEW_LAUNCHING" },
    });

    const expected = {
      all: [visible.code, discontinued.code, discontinuedEmpty.code],
      with_recipe: [visible.code, discontinued.code],
      without_recipe: [discontinuedEmpty.code],
    } as const;
    for (const recipe_state of ["all", "with_recipe", "without_recipe"] as const) {
      const result = await recipeService.list({ search: `${FG_PREFIX}STATUS-`, recipe_state, take: 50 });
      expect(result.total).toBe(expected[recipe_state].length);
      expect(result.items.map((row) => row.fg_code).sort()).toEqual([...expected[recipe_state]].sort());
    }
    // AC1, AC2: a Discontinue FG shows with and without a recipe, each with its items.
    expect((await recipeService.list({ search: discontinuedEmpty.code })).items.map((row) => row.fg_code)).toEqual([discontinuedEmpty.code]);
    // The code of one FG is a prefix of the other: pick the row by its full code.
    const withRecipeRow = (await recipeService.list({ search: discontinued.code })).items.find((row) => row.fg_code === discontinued.code);
    expect(withRecipeRow?.item_count).toBe(1);
    expect(withRecipeRow?.items.map((item) => item.rm_slug)).toEqual([rm.slug]);
    // AC3: New Launching stays hidden and keeps its recipe.
    expect((await recipeService.list({ search: launching.code })).total).toBe(0);
    expect((await recipeService.list({ search: launchingEmpty.code })).total).toBe(0);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: launching.id } })).toBe(1);
  });

  test("hides a deleted Discontinue FG in both tabs", async () => {
    const deleted = await createFG("DELETED-DISCONTINUE");
    await prisma.finishGood.update({ where: { id: deleted.id }, data: { status: "DISCONTINUE", deleted_at: new Date() } });
    for (const recipe_state of ["all", "with_recipe", "without_recipe"] as const) {
      expect((await recipeService.list({ search: deleted.code, recipe_state })).total).toBe(0);
    }
  });

  test("every list row carries its fg_status and the Discontinue row has no BOM amounts", async () => {
    const active = await createFG("FGSTATUS-ACTIVE");
    const discontinued = await createFG("FGSTATUS-DISCONTINUE");
    await prisma.finishGood.update({ where: { id: active.id }, data: { status: "ACTIVE" } });
    await prisma.finishGood.update({ where: { id: discontinued.id }, data: { status: "DISCONTINUE" } });
    const rm = await createRM("FGSTATUS");
    await recipeService.upsert(discontinued.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

    const result = await recipeService.list({ search: `${FG_PREFIX}FGSTATUS-`, take: 50 });
    const byCode = new Map(result.items.map((row) => [row.fg_code, row]));
    expect(result.items.every((row) => row.fg_status !== undefined)).toBe(true);
    expect(byCode.get(active.code)?.fg_status).toBe("ACTIVE");
    expect(byCode.get(discontinued.code)?.fg_status).toBe("DISCONTINUE");
    expect((await recipeService.list({ search: discontinued.code, recipe_state: "without_recipe" })).items).toEqual([]);
    expect((await recipeService.list({ search: active.code, recipe_state: "without_recipe" })).items[0]?.fg_status).toBe("ACTIVE");

    // AC9 (BR4): the Discontinue row is not BOM eligible, so every amount is "not available".
    const calculation = byCode.get(discontinued.code)?.calculation;
    expect(calculation?.eligible).toBe(false);
    expect(calculation?.history.every((month) => !month.amount.available)).toBe(true);
    expect(calculation?.forecast.every((month) => !month.amount.available)).toBe(true);
    expect(calculation?.safety_stock.available).toBe(false);
    expect(calculation?.ingredients.every((line) => !line.safety_stock.available && line.monthly.every((month) => !month.amount.available))).toBe(true);
  });

  test("fg_status filter keeps only that status in each recipe scope and total", async () => {
    const active = await createFG("FILTER-STATUS-ACTIVE");
    const discontinued = await createFG("FILTER-STATUS-DISCONTINUE");
    const pending = await createFG("FILTER-STATUS-PENDING");
    await prisma.finishGood.update({ where: { id: active.id }, data: { status: "ACTIVE" } });
    await prisma.finishGood.update({ where: { id: discontinued.id }, data: { status: "DISCONTINUE" } });
    await prisma.finishGood.update({ where: { id: pending.id }, data: { status: "PENDING" } });
    const search = `${FG_PREFIX}FILTER-STATUS-`;

    const onlyDiscontinue = await recipeService.list({ search, fg_status: "DISCONTINUE", recipe_state: "without_recipe", take: 50 });
    expect(onlyDiscontinue.total).toBe(1);
    expect(onlyDiscontinue.items.map((row) => row.fg_code)).toEqual([discontinued.code]);
    const onlyActive = await recipeService.list({ search, fg_status: "ACTIVE", take: 50 });
    expect(onlyActive.items.map((row) => row.fg_code)).toEqual([active.code]);
    const noFilter = await recipeService.list({ search, take: 50 });
    expect(noFilter.items.map((row) => row.fg_code).sort()).toEqual([active.code, discontinued.code, pending.code].sort());
  });

  test("keeps Pending, Active and Favourite FG visible", async () => {
    for (const status of ["PENDING", "ACTIVE", "FAVOURITE"] as const) {
      const fg = await createFG(`VISIBLE-${status}`);
      await prisma.finishGood.update({ where: { id: fg.id }, data: { status } });
      const result = await recipeService.list({ search: fg.code });
      expect(result.items.map((row) => row.fg_code)).toEqual([fg.code]);
      expect((await recipeService.detail(fg.slug)).fg_code).toBe(fg.code);
    }
  });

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

  test("recipe scopes partition non-deleted FG including empty headers and Others", async () => {
    const empty = await createFG("SCOPE-EMPTY");
    const has = await createFG("SCOPE-HAS");
    const others = await createFG("SCOPE-OTHERS", true);
    const deleted = await createFG("SCOPE-DELETED");
    const rm = await createRM("SCOPE");
    await prisma.fGRecipe.create({ data: { fg_id: empty.id } });
    await recipeService.upsert(has.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await recipeService.upsert(others.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await prisma.finishGood.update({ where: { id: deleted.id }, data: { deleted_at: new Date() } });

    const withRecipe = await recipeService.list({ search: `${FG_PREFIX}SCOPE`, recipe_state: "with_recipe" });
    const withoutRecipe = await recipeService.list({ search: `${FG_PREFIX}SCOPE`, recipe_state: "without_recipe" });
    const withCodes = withRecipe.items.map((row) => row.fg_code).sort();
    const withoutCodes = withoutRecipe.items.map((row) => row.fg_code).sort();

    expect(withCodes).toEqual([has.code, others.code].sort());
    expect(withoutCodes).toEqual([empty.code]);
    expect(withCodes).not.toContain(deleted.code);
    expect(withRecipe.query.recipe_state).toBe("with_recipe");
  });

  test("search matches FG code/name and the recipe's RM name/barcode", async () => {
    const target = await createFG("SEARCH-TARGET");
    const other = await createFG("SEARCH-OTHER");
    const rmHit = await createRM("SEARCH-HIT");
    const rmMiss = await createRM("SEARCH-MISS");
    await prisma.rawMaterial.update({ where: { id: rmHit.id }, data: { barcode: "RCPSVC-BAR-9901" } });
    await recipeService.upsert(target.slug, { items: [{ rm_slug: rmHit.slug, quantity: 1 }] }, ACTOR);
    await recipeService.upsert(other.slug, { items: [{ rm_slug: rmMiss.slug, quantity: 1 }] }, ACTOR);

    const codes = async (search: string) => (await recipeService.list({ search, take: 500 })).items.map((row) => row.fg_code).sort();
    expect(await codes(`${FG_PREFIX}SEARCH-TARGET`)).toEqual([target.code]);
    expect(await codes("recipe svc fg search-target")).toEqual([target.code]);
    expect(await codes("svc rm search-hit")).toEqual([target.code]);
    expect(await codes("bar-9901")).toEqual([target.code]);
    expect(await codes("svc rm search-")).toEqual([target.code, other.code].sort());
  });

  test("filters FG by category slug and size without affecting recipe scopes", async () => {
    const catA100 = await createFG("FILTER-A100", false, { category_slug: FG_CATEGORY_SLUGS[0], size: FG_SIZES[0] });
    const catA50 = await createFG("FILTER-A50", false, { category_slug: FG_CATEGORY_SLUGS[0], size: FG_SIZES[1] });
    const catB100 = await createFG("FILTER-B100", false, { category_slug: FG_CATEGORY_SLUGS[1], size: FG_SIZES[0] });
    await createFG("FILTER-NONE");
    const rm = await createRM("FILTER");
    await recipeService.upsert(catA100.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

    const codes = async (query: Parameters<typeof recipeService.list>[0]) =>
      (await recipeService.list({ search: `${FG_PREFIX}FILTER-`, take: 500, ...query })).items.map((row) => row.fg_code).sort();
    expect(await codes({ category_slug: FG_CATEGORY_SLUGS[0] })).toEqual([catA100.code, catA50.code].sort());
    expect(await codes({ size: FG_SIZES[0] })).toEqual([catA100.code, catB100.code].sort());
    expect(await codes({ category_slug: FG_CATEGORY_SLUGS[0], size: FG_SIZES[0] })).toEqual([catA100.code]);
    expect(await codes({ category_slug: FG_CATEGORY_SLUGS[0], recipe_state: "without_recipe" })).toEqual([catA50.code]);
    expect(await codes({ category_slug: "rcp-svc-fg-cat-missing" })).toEqual([]);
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
  test("hides New Launching BOM immediately without deleting its recipe", async () => {
    const fg = await createFG("DETAIL-NEW-LAUNCHING");
    const rm = await createRM("DETAIL-NEW-LAUNCHING");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    expect((await recipeService.detail(fg.slug)).item_count).toBe(1);
    await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
    await expect(recipeService.detail(fg.slug)).rejects.toThrow("FG tidak ditemukan");
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(1);
  });
  test("keeps an existing recipe readable after its FG becomes Discontinue, with fg_status", async () => {
    const fg = await createFG("DETAIL-DISCONTINUE");
    const rm = await createRM("DETAIL-DISCONTINUE");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
    const detail = await recipeService.detail(fg.slug);
    expect(detail.item_count).toBe(1);
    expect(detail.fg_status).toBe("DISCONTINUE");
  });

  test("detail row of an Active FG carries fg_status", async () => {
    const fg = await createFG("DETAIL-ACTIVE");
    await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "ACTIVE" } });
    expect((await recipeService.detail(fg.slug)).fg_status).toBe("ACTIVE");
  });

  test("requests deterministic item ordering while reading the real database", async () => {
    const fg = await createFG("ORDER");
    const rm = await createRM("ORDER");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    const query = spyOn(Client.prototype, "query");
    try {
      await recipeService.detail(fg.slug);
      const sqlQueries = query.mock.calls.map(([sql]) => {
        // The spy exposes pg's string overload, but Prisma passes QueryConfig at runtime.
        const input: unknown = sql;
        if (typeof input === "string") return input;
        if (input !== null && typeof input === "object" && "text" in input && typeof input.text === "string") {
          return input.text;
        }
        throw new Error("Unexpected pg query input");
      });
      expect(sqlQueries.length).toBeGreaterThan(0);
      const itemQuery = sqlQueries.find((sql) => sql.includes('"fg_recipe_items"'));
      expect(itemQuery).toBeDefined();
      expect(itemQuery).toMatch(/ORDER BY[^;]*"id" ASC/);
    } finally {
      query.mockRestore();
    }
  });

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
  test("uses non-unique material indexes on the migrated recipe table", async () => {
    const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = current_schema() AND tablename = 'fg_recipe_items'
    `;
    expect(indexes.map((index) => index.indexname)).not.toContain("fg_recipe_items_fg_id_rm_id_key");
    expect(indexes.find((index) => index.indexname === "fg_recipe_items_fg_id_rm_id_idx")?.indexdef)
      .toContain("USING btree (fg_id, rm_id)");
    expect(indexes.find((index) => index.indexname === "fg_recipe_items_fg_id_rm_id_idx")?.indexdef)
      .not.toContain("UNIQUE");
    expect(indexes.find((index) => index.indexname === "fg_recipe_items_rm_id_idx")?.indexdef)
      .toContain("USING btree (rm_id)");
  });

  test.each([false, true])("stores repeated material rows for is_others=%s", async (isOthers) => {
    const fg = await createFG("REPEATED", isOthers);
    const rm = await createRM("REPEATED");
    const items = [
      { rm_slug: rm.slug, quantity: 1, use_size_calc: true },
      { rm_slug: rm.slug, quantity: 1, use_size_calc: false },
      { rm_slug: rm.slug, quantity: 5, use_size_calc: false },
    ];
    const saved = await recipeService.upsert(fg.slug, { items }, ACTOR);
    expect(saved.item_count).toBe(3);
    const stored = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });
    expect(new Set(stored.map((item) => item.id)).size).toBe(3);
    expect(stored.map((item) => [item.rm_id, Number(item.quantity), item.use_size_calc]))
      .toEqual([[rm.id, 1, true], [rm.id, 1, false], [rm.id, 5, false]]);
  });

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
