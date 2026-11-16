import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import prisma from "../../../config/prisma.js";
import * as recipeExportService from "../../../modules/application/forecast/recipe/recipe-export.service.js";
import {
  FGRecipeImportRowSchema,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { ResponseFGRecipeReportSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { cleanupRecipeFixtures, fgItem, fixtureUnit, rmItem } from "./recipe-item.fixture.js";

const ACTOR = "recipe.export@test.local";
const FG_PREFIX = "RCP-EXP-FG-";
const RM_PREFIX = "RCP-EXP-RM-";
const DEFAULT_SORT = { sortBy: "updated_at" as const, sortOrder: "desc" as const };

async function cleanup() {
  await cleanupRecipeFixtures("RCP-EXP-");
  await prisma.unit.deleteMany({ where: { slug: "rcp-exp-unit-rm" } });
}
beforeEach(cleanup);
afterEach(cleanup);

// `code` is the SKU: the wire name of the recipe API keeps `fg_code` (IM1b value).
async function createFG(suffix: string) {
  const item = await fgItem(`${FG_PREFIX}${suffix}`, { name: `Recipe Export FG ${suffix}` });
  return { ...item, code: item.sku };
}

// The SKU is the RM identity and is never empty (IM1); `sku` carries the fixture prefix.
async function createRM(suffix: string, sku = `${RM_PREFIX}${suffix}`) {
  const unit = await fixtureUnit("rcp-exp-unit-rm", "RCP-EXP-Unit-RM");
  return rmItem(sku, { name: `Recipe Export RM ${suffix}`, unit_id: unit });
}

describe("recipe export", () => {
  test("excludes Discontinue and New Launching FG from recipe and no-recipe CSV and print reports", async () => {
    const visible = await createFG("STATUS-VISIBLE");
    const discontinued = await createFG("STATUS-DISCONTINUE");
    const discontinuedEmpty = await createFG("STATUS-DISCONTINUE-EMPTY");
    const launching = await createFG("STATUS-NEW-LAUNCHING");
    const launchingEmpty = await createFG("STATUS-NEW-LAUNCHING-EMPTY");
    const rm = await createRM("STATUS");
    for (const fg of [visible, discontinued, launching]) {
      await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
      await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
    }
    await prisma.item.updateMany({
      where: { id: { in: [discontinued.id, discontinuedEmpty.id] } },
      data: { status: "DISCONTINUE" },
    });
    await prisma.item.updateMany({
      where: { id: { in: [launching.id, launchingEmpty.id] } },
      data: { status: "NEW_LAUNCHING" },
    });
    for (const recipe_state of ["with_recipe", "without_recipe"] as const) {
      const query = { ...DEFAULT_SORT, recipe_state, search: `${FG_PREFIX}STATUS-` };
      const rows = await recipeExportService.exportRows(query);
      expect(rows.map((row) => row.fg_code)).toEqual(recipe_state === "with_recipe" ? [visible.code] : []);
      const csv = await recipeExportService.exportCsv(query);
      expect(csv.toString("utf8")).not.toContain(discontinued.code);
      expect(csv.toString("utf8")).not.toContain(discontinuedEmpty.code);
      expect(csv.toString("utf8")).not.toContain(launching.code);
      expect(csv.toString("utf8")).not.toContain(launchingEmpty.code);
    }
  });

  test("CSV round-trips duplicate item order, flags, SKU, and escaped text", async () => {
    const fg = await createFG("ROUNDTRIP");
    const rm = await createRM("ROUNDTRIP", `${RM_PREFIX}00123`);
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
    expect(values.map((row) => [row.QUANTITY, row["USE SIZE CALC"], row["RM SKU"]]))
      .toEqual([[1, true, rm.sku], [1, false, rm.sku], [5, false, rm.sku]]);
    expect(values[0]?.DESCRIPTION).toBe('=SUM(A1), "kutip"\nParfum Ä');
  });

  test("report rows parse and no-recipe export contains FG-only headers", async () => {
    const fg = await createFG("EMPTY");
    const rows = await recipeExportService.exportRows({ ...DEFAULT_SORT, recipe_state: "without_recipe", search: FG_PREFIX });
    expect(z.array(ResponseFGRecipeReportSchema).parse(rows)).toEqual([
      expect.objectContaining({ fg_code: fg.code, rm_barcode: null, quantity: null, use_size_calc: null }),
    ]);
    const csv = await recipeExportService.exportCsv({ ...DEFAULT_SORT, recipe_state: "without_recipe", search: FG_PREFIX });
    expect(csv.toString("utf8")).toContain("FG SKU,FG NAME,FG UNIT");
    expect(csv.toString("utf8")).not.toContain("RM SKU");
  });

  test("every exported RM line carries its SKU and passes the import row validation (IM1)", async () => {
    const fg = await createFG("WITH-SKU");
    const rm = await createRM("WITH-SKU");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
    const csv = await recipeExportService.exportCsv({ ...DEFAULT_SORT, recipe_state: "with_recipe", search: fg.code });
    const records: unknown = parse(csv, { columns: true, bom: true });
    const rows = z.array(FGRecipeImportRowSchema).parse(records);
    expect(rows.map((row) => [row["FG SKU"], row["RM SKU"]])).toEqual([[fg.sku, rm.sku]]);
  });

  test("checks the item row cap before materializing an oversized export", async () => {
    const fg = await createFG("OVER-CAP");
    const rm = await createRM("OVER-CAP");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.$executeRaw`
      INSERT INTO "fg_recipe_items" ("fg_id", "rm_id", "quantity", "use_size_calc", "created_at", "updated_at")
      SELECT ${fg.id}, ${rm.id}, 1, false, NOW(), NOW() FROM generate_series(1, 50001)
    `;
    await expect(recipeExportService.exportRows({ ...DEFAULT_SORT, recipe_state: "with_recipe", search: fg.code }))
      .rejects.toThrow("maksimal 50.000 baris");
  });
});
