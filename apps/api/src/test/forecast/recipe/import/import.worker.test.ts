import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { FGRecipeImportJobPayloadSchema } from "../../../../modules/application/forecast/recipe/import/import.schema.js";
import { processFGRecipeImportJob } from "../../../../modules/application/forecast/recipe/import/queue/recipe-import.worker.js";
import { applyRecipeImportChunk } from "../../../../modules/application/forecast/recipe/import/bulk/bulk.upsert.js";
import prisma from "../../../../config/prisma.js";
import * as importService from "../../../../modules/application/forecast/recipe/import/import.service.js";
import {
  cleanupImportFixtures,
  createImportFG,
  createImportRM,
  makeRecipeCsv,
  trackImportId,
} from "./fixtures.shared.js";

const ACTOR = "recipe.worker@test.local";

beforeEach(cleanupImportFixtures);
afterEach(cleanupImportFixtures);

describe("recipe import worker", () => {
  test("retry counts only newly applied groups in progress", async () => {
    const fgs = await Promise.all(["A", "B", "C"].map(suffix => createImportFG(`PROGRESS-${suffix}`)));
    const rm = await createImportRM("PROGRESS", "PROGRESS");
    const preview = await importService.preview(makeRecipeCsv(fgs.flatMap(fg => Array.from({ length: 500 }, () => [fg.code, "R", rm.barcode ?? "", "1", "FALSE"] as const))), ACTOR);
    trackImportId(preview.import_id);
    const first = preview.groups[0]; if (!first) throw new Error("Missing first group");
    await applyRecipeImportChunk(preview.import_id, [first], "append", ACTOR);
    const payload = FGRecipeImportJobPayloadSchema.parse({ import_id: preview.import_id, actor_email: ACTOR, mode: "append", payload_hash: preview.payload_hash, total_fg: 3, total_rows: 1500, orphan_rows: 0, orphan_errors: [] });
    const progress: number[] = [];
    await processFGRecipeImportJob({ data: payload, updateProgress: async value => { if (typeof value === "number") progress.push(value); } });
    expect(progress).toEqual([66, 99, 100]);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: { in: fgs.map(fg => fg.id) } } })).toBe(1500);
  });
  test("applies all groups and replays committed checkpoints after cache expiry", async () => {
    const fg = await createImportFG("WORKER-REPLAY");
    const rm = await createImportRM("WORKER-REPLAY", "WORKER-REPLAY");
    const preview = await importService.preview(makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "TRUE"]]), ACTOR);
    trackImportId(preview.import_id);
    const payload = FGRecipeImportJobPayloadSchema.parse({
      import_id: preview.import_id,
      actor_email: ACTOR,
      mode: "append",
      payload_hash: preview.payload_hash,
      total_fg: preview.total_fg,
      total_rows: preview.total_rows,
      orphan_rows: preview.orphan_rows,
      orphan_errors: preview.orphan_errors,
    });
    const progress: Array<number | object> = [];
    const job = { data: payload, updateProgress: async (value: number | object) => { progress.push(value); } };

    const first = await processFGRecipeImportJob(job);
    await ImportCacheService.remove("recipe:import", preview.import_id);
    const second = await processFGRecipeImportJob(job);

    expect(first).toEqual(second);
    expect(second.created).toBe(1);
    expect(second.appended).toBe(0);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(1);
    expect(progress.at(-1)).toBe(100);
  });

  test("rejects a cached preview whose immutable hash differs from the job", async () => {
    const fg = await createImportFG("WORKER-HASH");
    const rm = await createImportRM("WORKER-HASH", "WORKER-HASH");
    const preview = await importService.preview(makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
    trackImportId(preview.import_id);
    const payload = FGRecipeImportJobPayloadSchema.parse({
      import_id: preview.import_id, actor_email: ACTOR, mode: "replace", payload_hash: "f".repeat(64),
      total_fg: preview.total_fg, total_rows: preview.total_rows, orphan_rows: 0, orphan_errors: [],
    });
    await expect(processFGRecipeImportJob({ data: payload, updateProgress: async () => {} })).rejects.toThrow();
  });

  test("retains partial progress when cache expires between committed chunks", async () => {
    const fgA = await createImportFG("WORKER-PARTIAL-A");
    const fgB = await createImportFG("WORKER-PARTIAL-B");
    const rm = await createImportRM("WORKER-PARTIAL", "WORKER-PARTIAL");
    const preview = await importService.preview(makeRecipeCsv([
      [fgA.code, "A", rm.barcode ?? "", "1", "FALSE"],
      [fgB.code, "B", rm.barcode ?? "", "2", "TRUE"],
    ]), ACTOR);
    trackImportId(preview.import_id);
    const payload = FGRecipeImportJobPayloadSchema.parse({
      import_id: preview.import_id, actor_email: ACTOR, mode: "append", payload_hash: preview.payload_hash,
      total_fg: preview.total_fg, total_rows: preview.total_rows, orphan_rows: preview.orphan_rows, orphan_errors: preview.orphan_errors,
    });
    const firstGroup = preview.groups.find((group) => group.fg_code === fgA.code);
    if (!firstGroup) throw new Error("Expected first preview group");
    await applyRecipeImportChunk(preview.import_id, [firstGroup], "append", ACTOR);
    await ImportCacheService.remove("recipe:import", preview.import_id);

    await expect(processFGRecipeImportJob({ data: payload, updateProgress: async () => {} })).rejects.toThrow("kedaluwarsa");
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fgA.id } })).toBe(1);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fgB.id } })).toBe(0);

    await ImportCacheService.save("recipe:import", preview.import_id, preview, ACTOR, 300);
    const result = await processFGRecipeImportJob({ data: payload, updateProgress: async () => {} });
    expect(result.created).toBe(2);
    expect(result.appended).toBe(0);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fgA.id } })).toBe(1);
    expect(await prisma.fGRecipeItem.count({ where: { fg_id: fgB.id } })).toBe(1);
  });
});
