import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as recipeService from "../../../../modules/application/forecast/recipe/recipe.service.js";
import { RecipeImportGroupSchema } from "@erp/shared/forecast/recipe/import/import.schema";
import * as importService from "../../../../modules/application/forecast/recipe/import/import.service.js";
import { applyRecipeImportChunk, chunkRecipeGroups } from "../../../../modules/application/forecast/recipe/import/bulk/bulk.upsert.js";
import {
  cleanupImportFixtures,
  createImportFG,
  createImportRM,
  makeRecipeCsv,
  trackImportId,
} from "./fixtures.shared.js";

const ACTOR = "recipe.bulk@test.local";

beforeEach(cleanupImportFixtures);
afterEach(cleanupImportFixtures);

describe("recipe import bulk apply", () => {
  for (const action of ["upsert", "delete"] as const) for (const first of ["import", "manual"] as const) {
    test(`serializes ${first} first against manual ${action} at the FG lock barrier`, async () => {
      const fg = await createImportFG(`BARRIER-${action}-${first}`);
      const rm = await createImportRM(`BARRIER-${action}-${first}`, `BARRIER-${action}-${first}`);
      await recipeService.upsert(fg.slug, { description: "Old", items: [{ rm_slug: rm.slug, quantity: 9 }] }, ACTOR);
      const preview = await importService.preview(makeRecipeCsv([[fg.code, "CSV", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
      trackImportId(preview.import_id);
      let release!: () => void; let ready!: () => void;
      const released = new Promise<void>(resolve => { release = resolve; });
      const locked = new Promise<void>(resolve => { ready = resolve; });
      const holder = prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fg.id} FOR UPDATE`;
        ready(); await released;
      }, { timeout: 10000 });
      await locked;
      const waitForBlocked = async (minimum: number) => {
        for (let attempt = 0; attempt < 200; attempt++) {
          const [state] = await prisma.$queryRaw<Array<{ count: number }>>`
            SELECT COUNT(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query ILIKE '%finish_goods%' AND query ILIKE '%FOR UPDATE%'
          `;
          if ((state?.count ?? 0) >= minimum) return;
          await Bun.sleep(5);
        }
        throw new Error(`Expected ${minimum} writers waiting at FG barrier`);
      };
      const runImport = () => applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
      const runManual = async () => {
        if (action === "delete") await recipeService.destroy(fg.slug);
        else await recipeService.upsert(fg.slug, { description: "Manual", items: [{ rm_slug: rm.slug, quantity: 5 }] }, ACTOR);
      };
      const tasks: Promise<void>[] = [];
      try {
        tasks.push((first === "import" ? runImport : runManual)());
        await waitForBlocked(1);
        tasks.push((first === "import" ? runManual : runImport)());
        await waitForBlocked(2);
      } finally { release(); await holder; await Promise.all(tasks); }
      const items = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });
      expect(items.map(item => Number(item.quantity))).toEqual(first === "import" ? action === "delete" ? [] : [5] : action === "delete" ? [1] : [5, 1]);
      const checkpoint = await prisma.fGRecipeImportCheckpoint.findUnique({ where: { import_id_fg_code: { import_id: preview.import_id, fg_code: fg.code } } });
      expect(checkpoint?.outcome).toBe(first === "manual" && action === "delete" ? "created" : "appended");
      await runImport();
      expect(await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } })).toEqual(items);
    });
  }
  for (const mode of ["replace", "append"] as const) {
    test(`reports created for new/empty recipes and ${mode} for populated recipes`, async () => {
      const fresh = await createImportFG(`OUTCOME-${mode}-NEW`);
      const empty = await createImportFG(`OUTCOME-${mode}-EMPTY`);
      const populated = await createImportFG(`OUTCOME-${mode}-OLD`);
      const rm = await createImportRM(`OUTCOME-${mode}`, `OUTCOME-${mode}`);
      await prisma.fGRecipe.createMany({ data: [{ fg_id: empty.id }, { fg_id: populated.id }] });
      await prisma.fGRecipeItem.create({ data: { fg_id: populated.id, rm_id: rm.id, quantity: 9 } });
      const preview = await importService.preview(makeRecipeCsv([fresh, empty, populated].map(fg => [fg.code, "Incoming", rm.barcode ?? "", "1", "FALSE"])), ACTOR);
      trackImportId(preview.import_id);
      await applyRecipeImportChunk(preview.import_id, preview.groups, mode, ACTOR);
      const checkpoints = await prisma.fGRecipeImportCheckpoint.findMany({ where: { import_id: preview.import_id } });
      const outcomes = new Map(checkpoints.map(row => [row.fg_code, row.outcome]));
      expect(outcomes.get(fresh.code)).toBe("created");
      expect(outcomes.get(empty.code)).toBe("created");
      expect(outcomes.get(populated.code)).toBe(mode === "replace" ? "replaced" : "appended");
    });
  }
  test("appends duplicate rows in source order and retry reuses its checkpoint", async () => {
    const fg = await createImportFG("BULK-RETRY");
    const rmA = await createImportRM("BULK-A", "BULK-A");
    const rmB = await createImportRM("BULK-B", "BULK-B");
    const preview = await importService.preview(makeRecipeCsv([
      [fg.code, "Recipe", rmB.barcode ?? "", "2", "TRUE"],
      [fg.code, "Recipe", rmA.barcode ?? "", "1", "FALSE"],
      [fg.code, "Recipe", rmB.barcode ?? "", "2", "TRUE"],
    ]), ACTOR);
    trackImportId(preview.import_id);

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    const first = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });
    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    const second = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });

    expect(second).toEqual(first);
    expect(first.map((item) => item.rm_id)).toEqual([rmB.id, rmA.id, rmB.id]);
    expect(first.map((item) => item.use_size_calc)).toEqual([true, false, true]);
    expect(await prisma.fGRecipeImportCheckpoint.count({ where: { import_id: preview.import_id } })).toBe(1);
  });

  test("replace affects only uploaded FG and chunking keeps each group intact", async () => {
    const fg = await createImportFG("BULK-REPLACE");
    const otherFg = await createImportFG("BULK-OTHER");
    const rm = await createImportRM("BULK-REPLACE", "BULK-REPLACE");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, description: "Old", updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 9 } });
    await prisma.fGRecipe.create({ data: { fg_id: otherFg.id, description: "Keep", updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: otherFg.id, rm_id: rm.id, quantity: 7 } });
    const preview = await importService.preview(makeRecipeCsv([[fg.code, "New", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
    trackImportId(preview.import_id);

    await applyRecipeImportChunk(preview.import_id, preview.groups, "replace", ACTOR);
    expect(await prisma.fGRecipe.findUnique({ where: { fg_id: fg.id } })).toMatchObject({ description: "New" });
    expect(await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id } })).toHaveLength(1);
    expect(await prisma.fGRecipe.findUnique({ where: { fg_id: otherFg.id } })).toMatchObject({ description: "Keep" });
    expect(await prisma.fGRecipeItem.findMany({ where: { fg_id: otherFg.id } })).toHaveLength(1);

    const groups = [
      RecipeImportGroupSchema.parse({ fg_code: "A", fg_id: null, description: null, row_numbers: [2, 3], items: [], errors: [] }),
      RecipeImportGroupSchema.parse({ fg_code: "B", fg_id: null, description: null, row_numbers: [4], items: [], errors: [] }),
    ];
    expect(chunkRecipeGroups(groups, 2).map((chunk) => chunk.map((group) => group.fg_code))).toEqual([["A"], ["B"]]);
  });

  test("append preserves a populated recipe description and applies source order across FG", async () => {
    const firstFg = await createImportFG("BULK-ORDER-A");
    const secondFg = await createImportFG("BULK-ORDER-B");
    const rmA = await createImportRM("BULK-ORDER-A", "BULK-ORDER-A");
    const rmB = await createImportRM("BULK-ORDER-B", "BULK-ORDER-B");
    await prisma.fGRecipe.create({ data: { fg_id: firstFg.id, description: "Existing", updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: firstFg.id, rm_id: rmA.id, quantity: 8 } });
    const preview = await importService.preview(makeRecipeCsv([
      [secondFg.code, "Second", rmB.barcode ?? "", "2", "FALSE"],
      [firstFg.code, "Incoming", rmA.barcode ?? "", "1", "TRUE"],
      [secondFg.code, "Second", rmA.barcode ?? "", "3", "TRUE"],
    ]), ACTOR);
    trackImportId(preview.import_id);

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    const firstItems = await prisma.fGRecipeItem.findMany({ where: { fg_id: firstFg.id }, orderBy: { id: "asc" } });
    const secondItems = await prisma.fGRecipeItem.findMany({ where: { fg_id: secondFg.id }, orderBy: { id: "asc" } });
    expect(await prisma.fGRecipe.findUnique({ where: { fg_id: firstFg.id } })).toMatchObject({ description: "Existing" });
    expect(firstItems).toHaveLength(2);
    expect(secondItems.map((item) => item.rm_id)).toEqual([rmB.id, rmA.id]);
    expect(secondItems[0]!.id).toBeLessThan(secondItems[1]!.id);
    expect(secondItems[0]!.id).toBeLessThan(firstItems[1]!.id);
    expect(firstItems[1]!.id).toBeLessThan(secondItems[1]!.id);
  });

  test("append updates an empty recipe header and records an FG invalidated after preview", async () => {
    const emptyFg = await createImportFG("BULK-EMPTY-HEADER");
    const removedFg = await createImportFG("BULK-FG-REMOVED");
    const rm = await createImportRM("BULK-EMPTY-HEADER", "BULK-EMPTY-HEADER");
    await prisma.fGRecipe.create({ data: { fg_id: emptyFg.id, description: "Old empty", updated_by: ACTOR } });
    const preview = await importService.preview(makeRecipeCsv([
      [emptyFg.code, "Incoming", rm.barcode ?? "", "1", "FALSE"],
      [removedFg.code, "Removed", rm.barcode ?? "", "2", "FALSE"],
    ]), ACTOR);
    trackImportId(preview.import_id);
    await prisma.finishGood.update({ where: { id: removedFg.id }, data: { deleted_at: new Date() } });

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    expect(await prisma.fGRecipe.findUnique({ where: { fg_id: emptyFg.id } })).toMatchObject({ description: "Incoming" });
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: emptyFg.id } })).toBe(1);
    const skipped = await prisma.fGRecipeImportCheckpoint.findUnique({
      where: { import_id_fg_code: { import_id: preview.import_id, fg_code: removedFg.code } },
    });
    expect(skipped).toMatchObject({ outcome: "skipped", row_count: 1 });
  });

  test("rolls back item writes when checkpoint insert fails, then retry applies once", async () => {
    const fg = await createImportFG("BULK-ROLLBACK");
    const rm = await createImportRM("BULK-ROLLBACK", "BULK-ROLLBACK");
    const preview = await importService.preview(makeRecipeCsv([[fg.code, "Rollback", rm.barcode ?? "", "3", "FALSE"]]), ACTOR);
    trackImportId(preview.import_id);

    await expect(applyRecipeImportChunk("not-a-uuid", preview.groups, "append", ACTOR)).rejects.toThrow();
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(0);
    expect(await prisma.fGRecipe.count({ where: { fg_id: fg.id } })).toBe(0);
    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(1);
    expect(await prisma.fGRecipeImportCheckpoint.count({ where: { import_id: preview.import_id } })).toBe(1);
  });

  test("inserts a group larger than 500 items in bounded statements", async () => {
    const fg = await createImportFG("BULK-501");
    const rm = await createImportRM("BULK-501", "BULK-501");
    const csvRows = Array.from({ length: 501 }, () => [fg.code, "Large", rm.barcode ?? "", "1", "FALSE"] as const);
    const preview = await importService.preview(makeRecipeCsv(csvRows), ACTOR);
    trackImportId(preview.import_id);

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    const items = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });
    expect(items).toHaveLength(501);
    expect(items.every((item) => item.rm_id === rm.id)).toBe(true);
    expect(items[500]!.id - items[0]!.id).toBe(500);
  });

  test("serializes concurrent retries and separate append imports for the same FG", async () => {
    const fg = await createImportFG("BULK-CONCURRENT");
    const rm = await createImportRM("BULK-CONCURRENT", "BULK-CONCURRENT");
    const row = [fg.code, "Concurrent", rm.barcode ?? "", "1", "FALSE"] as const;
    const first = await importService.preview(makeRecipeCsv([row]), ACTOR);
    const second = await importService.preview(makeRecipeCsv([row]), ACTOR);
    trackImportId(first.import_id);
    trackImportId(second.import_id);

    await Promise.all([
      applyRecipeImportChunk(first.import_id, first.groups, "append", ACTOR),
      applyRecipeImportChunk(first.import_id, first.groups, "append", ACTOR),
    ]);
    await Promise.all([
      applyRecipeImportChunk(first.import_id, first.groups, "append", ACTOR),
      applyRecipeImportChunk(second.import_id, second.groups, "append", ACTOR),
    ]);

    const items = await prisma.fGRecipeItem.findMany({ where: { fg_id: fg.id }, orderBy: { id: "asc" } });
    expect(items).toHaveLength(2);
    expect(await prisma.fGRecipeImportCheckpoint.count({ where: { import_id: first.import_id } })).toBe(1);
    expect(await prisma.fGRecipeImportCheckpoint.count({ where: { import_id: second.import_id } })).toBe(1);
  });

  test("skips an entire group when RM identity changes after preview", async () => {
    const fg = await createImportFG("BULK-RM-CHANGED");
    const rm = await createImportRM("BULK-RM-CHANGED", "BULK-RM-CHANGED");
    const preview = await importService.preview(makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
    trackImportId(preview.import_id);
    await prisma.rawMaterial.update({ where: { id: rm.id }, data: { barcode: "BULK-RM-REASSIGNED" } });

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    const checkpoint = await prisma.fGRecipeImportCheckpoint.findUnique({
      where: { import_id_fg_code: { import_id: preview.import_id, fg_code: fg.code } },
    });
    expect(checkpoint).toMatchObject({ outcome: "skipped", row_count: 1 });
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(0);
  });

  test("applies the full 50,000 item-row import boundary", async () => {
    const fg = await createImportFG("BULK-50000");
    const rm = await createImportRM("BULK-50000", "BULK-50000");
    const row = [fg.code, "Large boundary", rm.barcode ?? "", "1", "FALSE"] as const;
    const preview = await importService.preview(makeRecipeCsv(Array.from({ length: 50_000 }, () => row)), ACTOR);
    trackImportId(preview.import_id);

    await applyRecipeImportChunk(preview.import_id, preview.groups, "append", ACTOR);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(50_000);
  });
});
