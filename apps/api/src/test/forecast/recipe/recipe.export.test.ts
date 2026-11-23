import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import prisma from "../../../config/prisma.js";
import * as recipeExportService from "../../../modules/application/forecast/recipe/recipe-export.service.js";
import {
  FGRecipeImportRowSchema,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { ResponseFGRecipeReportSchema } from "@erp/shared/forecast/recipe/recipe.schema";

const ACTOR = "recipe.export@test.local";
const FG_PREFIX = "RCP-EXP-FG-";
const RM_PREFIX = "rcp-exp-rm-";
const DEFAULT_SORT = { sortBy: "updated_at" as const, sortOrder: "desc" as const };

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-exp-cat" } });
  await prisma.unit.deleteMany({ where: { slug: { in: ["rcp-exp-unit-fg", "rcp-exp-unit-rm"] } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string) {
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Recipe Export FG ${suffix}`, updated_by: ACTOR,
    },
  });
}

async function createRM(suffix: string, barcode: string | null) {
  const unit = await prisma.unit.upsert({
    where: { slug: "rcp-exp-unit-rm" },
    create: { name: "RCP-EXP-Unit-RM", slug: "rcp-exp-unit-rm" },
    update: {},
  });
  const cat = await prisma.rawMatCategories.upsert({
    where: { slug: "rcp-exp-cat" },
    create: { name: "RCP-EXP-Cat", slug: "rcp-exp-cat" },
    update: {},
  });
  return prisma.rawMaterial.create({
    data: {
      name: `Recipe Export RM ${suffix}`, slug: `${RM_PREFIX}${suffix}`,
      barcode, unit_id: unit.id, raw_mat_categories_id: cat.id, updated_by: ACTOR,
    },
  });
}

describe("recipe export", () => {
  test("includes Discontinue and excludes New Launching FG in recipe and no-recipe CSV and print reports", async () => {
    const visible = await createFG("STATUS-VISIBLE");
    const discontinued = await createFG("STATUS-DISCONTINUE");
    const discontinuedEmpty = await createFG("STATUS-DISCONTINUE-EMPTY");
    const launching = await createFG("STATUS-NEW-LAUNCHING");
    const launchingEmpty = await createFG("STATUS-NEW-LAUNCHING-EMPTY");
    const rm = await createRM("STATUS", "RCP-EXP-STATUS");
    for (const fg of [visible, discontinued, launching]) {
      await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
      await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
    }
    await prisma.finishGood.updateMany({
      where: { id: { in: [discontinued.id, discontinuedEmpty.id] } },
      data: { status: "DISCONTINUE" },
    });
    await prisma.finishGood.updateMany({
      where: { id: { in: [launching.id, launchingEmpty.id] } },
      data: { status: "NEW_LAUNCHING" },
    });
    for (const recipe_state of ["with_recipe", "without_recipe"] as const) {
      const query = { ...DEFAULT_SORT, recipe_state, search: `${FG_PREFIX}STATUS-` };
      const rows = await recipeExportService.exportRows(query);
      const expectedCodes = recipe_state === "with_recipe" ? [visible.code, discontinued.code] : [discontinuedEmpty.code];
      expect(rows.map((row) => row.fg_code).sort()).toEqual([...expectedCodes].sort());
      const csv = (await recipeExportService.exportCsv(query)).toString("utf8");
      for (const code of expectedCodes) expect(csv).toContain(code);
      expect(csv).not.toContain(launching.code);
      expect(csv).not.toContain(launchingEmpty.code);
      // The code of one FG is a prefix of the other, so match whole CSV lines.
      const lines = csv.split("\r\n");
      const hasLine = (code: string) => lines.some((line) => line.includes(`${code},`));
      if (recipe_state === "with_recipe") expect(hasLine(discontinuedEmpty.code)).toBe(false);
      else expect(hasLine(discontinued.code)).toBe(false);
    }
  });

  test("fg_status filter exports only that status (AC12)", async () => {
    const active = await createFG("FILTER-ACTIVE");
    const discontinuedEmpty = await createFG("FILTER-DISCONTINUE-EMPTY");
    await prisma.finishGood.update({ where: { id: active.id }, data: { status: "ACTIVE" } });
    await prisma.finishGood.update({ where: { id: discontinuedEmpty.id }, data: { status: "DISCONTINUE" } });
    const query = { ...DEFAULT_SORT, recipe_state: "without_recipe" as const, search: `${FG_PREFIX}FILTER-` };

    expect((await recipeExportService.exportRows(query)).map((row) => row.fg_code).sort()).toEqual([active.code, discontinuedEmpty.code].sort());
    const filtered = { ...query, fg_status: "DISCONTINUE" as const };
    expect((await recipeExportService.exportRows(filtered)).map((row) => row.fg_code)).toEqual([discontinuedEmpty.code]);
    const csv = (await recipeExportService.exportCsv(filtered)).toString("utf8");
    expect(csv).toContain(discontinuedEmpty.code);
    expect(csv).not.toContain(active.code);
  });

  test("CSV round-trips duplicate item order, flags, barcode, and escaped text", async () => {
    const fg = await createFG("ROUNDTRIP");
    const rm = await createRM("ROUNDTRIP", "00123");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, description: '=SUM(A1), "kutip"\nParfum Ä' } });
    await prisma.fGRecipeItem.createMany({
      data: [
        { fg_id: fg.id, rm_id: rm.id, quantity: 1, use_size_calc: true },
        { fg_id: fg.id, rm_id: rm.id, quantity: 1, use_size_calc: false },
        { fg_id: fg.id, rm_id: rm.id, quantity: 5, use_size_calc: false },
      ],
    });

    const csv = await recipeExportService.exportCsv({ ...DEFAULT_SORT, recipe_state: "with_recipe", search: FG_PREFIX });
    expect(csv.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(csv.toString("utf8")).toContain("\r\n");
    const records: unknown = parse(csv, { columns: true, bom: true });
    const values = z.array(FGRecipeImportRowSchema).parse(records);
    expect(values.map((row) => [row.QUANTITY, row["USE SIZE CALC"], row["RM BARCODE"]]))
      .toEqual([[1, true, "00123"], [1, false, "00123"], [5, false, "00123"]]);
    expect(values[0]?.DESCRIPTION).toBe('=SUM(A1), "kutip"\nParfum Ä');
  });

  test("report rows parse and no-recipe export contains FG-only headers", async () => {
    const fg = await createFG("EMPTY");
    const rows = await recipeExportService.exportRows({ ...DEFAULT_SORT, recipe_state: "without_recipe", search: FG_PREFIX });
    expect(z.array(ResponseFGRecipeReportSchema).parse(rows)).toEqual([
      expect.objectContaining({ fg_code: fg.code, rm_barcode: null, quantity: null, use_size_calc: null }),
    ]);
    const csv = await recipeExportService.exportCsv({ ...DEFAULT_SORT, recipe_state: "without_recipe", search: FG_PREFIX });
    expect(csv.toString("utf8")).toContain("FG CODE,FG NAME,FG UNIT");
    expect(csv.toString("utf8")).not.toContain("RM BARCODE");
  });

  test("missing barcode remains visible in CSV and is rejected by import row validation", async () => {
    const fg = await createFG("NO-BARCODE");
    const rm = await createRM("NO-BARCODE", null);
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
    const csv = await recipeExportService.exportCsv({ ...DEFAULT_SORT, recipe_state: "with_recipe", search: fg.code });
    const records: unknown = parse(csv, { columns: true, bom: true });
    expect(z.array(FGRecipeImportRowSchema).safeParse(records).success).toBe(false);
  });

  test("checks the item row cap before materializing an oversized export", async () => {
    const fg = await createFG("OVER-CAP");
    const rm = await createRM("OVER-CAP", "OVER-CAP");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.$executeRaw`
      INSERT INTO "fg_recipe_items" ("fg_id", "rm_id", "quantity", "use_size_calc", "created_at", "updated_at")
      SELECT ${fg.id}, ${rm.id}, 1, false, NOW(), NOW() FROM generate_series(1, 50001)
    `;
    await expect(recipeExportService.exportRows({ ...DEFAULT_SORT, recipe_state: "with_recipe", search: fg.code }))
      .rejects.toThrow("maksimal 50.000 baris");
  });
});
