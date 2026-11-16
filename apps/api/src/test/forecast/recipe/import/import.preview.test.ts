import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getRecipeImportSnapshot } from "../../../../modules/application/forecast/recipe/import/import-cache.shared.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import prisma from "../../../../config/prisma.js";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import * as importService from "../../../../modules/application/forecast/recipe/import/import.service.js";
import { parseRecipeCsv } from "../../../../modules/application/forecast/recipe/import/import-parse.shared.js";
import {
  cleanupImportFixtures,
  createImportFG,
  createImportRM,
  makeRecipeCsv,
  trackImportId,
} from "./fixtures.shared.js";

const ACTOR = "recipe.preview@test.local";

beforeEach(cleanupImportFixtures);
afterEach(cleanupImportFixtures);

describe("recipe import preview", () => {
  test("compresses the worker snapshot while preserving the public preview", async () => {
    const fg = await createImportFG("CACHE-SIZE");
    const rm = await createImportRM("CACHE-SIZE", "CACHE-SIZE");
    const result = await importService.preview(makeRecipeCsv(Array.from({ length: 1000 }, () => [fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"] as const)), ACTOR);
    trackImportId(result.import_id);
    const cached = await ImportCacheService.get<unknown>("recipe:import", result.import_id, ACTOR);
    expect(JSON.stringify(cached).length).toBeLessThan(JSON.stringify(result).length / 2);
    expect(await importService.getPreview(result.import_id, ACTOR)).toEqual(result);
  });

  test("reads a retained uncompressed worker snapshot during rollout", async () => {
    const fg = await createImportFG("LEGACY-CACHE");
    const rm = await createImportRM("LEGACY-CACHE", "LEGACY-CACHE");
    const result = await importService.preview(makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
    trackImportId(result.import_id);
    const snapshot = await getRecipeImportSnapshot(result.import_id, ACTOR);
    if (!snapshot) throw new Error("Missing snapshot");
    await ImportCacheService.save("recipe:import", result.import_id, snapshot, ACTOR);
    expect(await importService.getPreview(result.import_id, ACTOR)).toEqual(result);
    expect((await getRecipeImportSnapshot(result.import_id, ACTOR))?.groups[0]?.fg_id).toBe(fg.id);
  });

  test("one invalid material invalidates all rows of its FG", async () => {
    const a = await createImportFG("A");
    const b = await createImportFG("B");
    await createImportRM("R1", "00123");
    const file = makeRecipeCsv([
      [a.code, "", "00123", "1", "FALSE"],
      [b.code, "", "00123", "2", "TRUE"],
      [a.code, "", "missing", "3", "FALSE"],
    ]);

    const result = await importService.preview(file, ACTOR);
    trackImportId(result.import_id);
    expect(result.valid_fg).toBe(1);
    expect(result.groups.find((group) => group.fg_code === a.code)?.errors.length).toBeGreaterThan(0);
    expect(result.groups.find((group) => group.fg_code === b.code)?.items).toHaveLength(1);
  });

  test("preview cache is owner scoped", async () => {
    const fg = await createImportFG("OWNER");
    await createImportRM("OWNER", "OWNER-1");
    const result = await importService.preview(makeRecipeCsv([[fg.code, "", "OWNER-1", "1", "FALSE"]]), ACTOR);
    trackImportId(result.import_id);
    await expect(importService.getPreview(result.import_id, "other@test.local")).rejects.toThrow();
    await expect(importService.getPreview(result.import_id, ACTOR)).resolves.toMatchObject({ import_id: result.import_id });
  });

  test("preserves identical item rows and invalidates conflicting descriptions for the whole FG", async () => {
    const fg = await createImportFG("DUPLICATE");
    await createImportRM("DUPLICATE", "DUP-1");
    const result = await importService.preview(makeRecipeCsv([
      [fg.code, "Resep A", "DUP-1", "1", "FALSE"],
      [fg.code, "Resep A", "DUP-1", "1", "FALSE"],
    ]), ACTOR);
    trackImportId(result.import_id);
    const group = result.groups.find((candidate) => candidate.fg_code === fg.code);
    expect(result.valid_fg).toBe(1);
    expect(group?.items).toHaveLength(2);
    expect(group?.items.map((item) => item.row_number)).toEqual([2, 3]);

    const conflict = await importService.preview(makeRecipeCsv([
      [fg.code, "Resep A", "DUP-1", "1", "FALSE"],
      [fg.code, "Resep B", "DUP-1", "1", "FALSE"],
    ]), ACTOR);
    trackImportId(conflict.import_id);
    expect(conflict.valid_fg).toBe(0);
    expect(conflict.groups[0]?.errors.some((entry) => entry.message.includes("Deskripsi"))).toBe(true);
    expect(conflict.rows.every((row) => row.errors.some((entry) => entry.message.includes("Deskripsi")))).toBe(true);
  });

  test("does not group blank or overlong FG codes and keeps matching case exact", async () => {
    const fg = await createImportFG("CASE");
    await createImportRM("CASE", "CASE-1");
    const result = await importService.preview(makeRecipeCsv([
      [fg.code.toLowerCase(), "", "CASE-1", "1", "FALSE"],
      ["", "", "CASE-1", "1", "FALSE"],
      ["F".repeat(256), "", "CASE-1", "1", "FALSE"],
    ]), ACTOR);
    trackImportId(result.import_id);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.errors.some((entry) => entry.message.includes("tidak ditemukan"))).toBe(true);
    expect(result.orphan_rows).toBe(2);
    expect(result.orphan_errors[1]?.message).toContain("255");
  });

  test("accepts Others FG but rejects deleted FG, Others RM, and deleted RM", async () => {
    const othersFg = await createImportFG("OTHERS-FG", true);
    const deletedFg = await createImportFG("DELETED-FG");
    const regularRm = await createImportRM("ELIGIBLE", "ELIGIBLE-1");
    const othersRm = await createImportRM("OTHERS-RM", "OTHERS-1", true);
    const deletedRm = await createImportRM("DELETED-RM", "DELETED-1");
    await prisma.item.update({ where: { id: deletedFg.id }, data: { deleted_at: new Date() } });
    await prisma.item.update({ where: { id: deletedRm.id }, data: { deleted_at: new Date() } });
    const result = await importService.preview(makeRecipeCsv([
      [othersFg.code, "", regularRm.barcode ?? "", "1", "FALSE"],
      [othersFg.code, "", othersRm.barcode ?? "", "1", "FALSE"],
      [deletedFg.code, "", regularRm.barcode ?? "", "1", "FALSE"],
      [othersFg.code, "", deletedRm.barcode ?? "", "1", "FALSE"],
    ]), ACTOR);
    trackImportId(result.import_id);
    expect(result.valid_fg).toBe(0);
    expect(result.groups.find((group) => group.fg_code === othersFg.code)?.items).toHaveLength(1);
    expect(result.groups.find((group) => group.fg_code === othersFg.code)?.errors.length).toBeGreaterThan(0);
    expect(result.groups.find((group) => group.fg_code === deletedFg.code)?.errors.length).toBeGreaterThan(0);
  });

  test("rejects malformed, duplicate-header, missing-header, and oversized CSV", () => {
    expect(() => parseRecipeCsv(Buffer.from('"unterminated', "utf8"))).toThrow();
    expect(() => parseRecipeCsv(Buffer.from("FG SKU,FG SKU,DESCRIPTION,RM SKU,QUANTITY,USE SIZE CALC\n", "utf8"))).toThrow("duplikat");
    // An old header and its SKU header together are one duplicate column (IM1b).
    expect(() => parseRecipeCsv(Buffer.from("FG SKU,FG CODE,DESCRIPTION,RM SKU,QUANTITY,USE SIZE CALC\n", "utf8"))).toThrow("duplikat");
    expect(() => parseRecipeCsv(Buffer.from("FG SKU,DESCRIPTION\nFG-A,\n", "utf8"))).toThrow("Header wajib");
    expect(() => parseRecipeCsv(Buffer.alloc(10 * 1024 * 1024 + 1))).toThrow(PayloadTooLargeError);
  });

  test("rejects more than 50,000 non-empty CSV records", () => {
    // The old headers still parse: they are aliases of the SKU headers (IM1b).
    const header = "FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC";
    const row = "FG-A,,001,1,FALSE";
    const csv = Buffer.from(`${header}\n${Array.from({ length: 50_001 }, () => row).join("\n")}`, "utf8");
    expect(() => parseRecipeCsv(csv)).toThrow(PayloadTooLargeError);
  });
});
