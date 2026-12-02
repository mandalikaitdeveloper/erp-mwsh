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
    await prisma.finishGood.update({ where: { id: deletedFg.id }, data: { deleted_at: new Date() } });
    await prisma.rawMaterial.update({ where: { id: deletedRm.id }, data: { deleted_at: new Date() } });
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
    expect(() => parseRecipeCsv(Buffer.from("FG CODE,FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\n", "utf8"))).toThrow("duplikat");
    expect(() => parseRecipeCsv(Buffer.from("FG CODE,DESCRIPTION\nFG-A,\n", "utf8"))).toThrow("Header wajib");
    expect(() => parseRecipeCsv(Buffer.alloc(10 * 1024 * 1024 + 1))).toThrow(PayloadTooLargeError);
  });

  test("rejects more than 50,000 non-empty CSV records", () => {
    const header = "FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC";
    const row = "FG-A,,001,1,FALSE";
    const csv = Buffer.from(`${header}\n${Array.from({ length: 50_001 }, () => row).join("\n")}`, "utf8");
    expect(() => parseRecipeCsv(csv)).toThrow(PayloadTooLargeError);
  });

  test("parses a semicolon recipe file to the same headers and rows as the comma file (N5)", () => {
    const comma = Buffer.from('FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\r\nFG-A,Recipe,001,"0,125",FALSE', "utf8");
    const semi = Buffer.from("FG CODE;DESCRIPTION;RM BARCODE;QUANTITY;USE SIZE CALC\r\nFG-A;Recipe;001;0,125;FALSE", "utf8");

    expect(parseRecipeCsv(semi)).toEqual(parseRecipeCsv(comma));
    expect(parseRecipeCsv(semi)).toEqual({
      headers: ["FG CODE", "DESCRIPTION", "RM BARCODE", "QUANTITY", "USE SIZE CALC"],
      rows: [{ row_number: 2, values: { "FG CODE": "FG-A", DESCRIPTION: "Recipe", "RM BARCODE": "001", QUANTITY: "0,125", "USE SIZE CALC": "FALSE" } }],
    });
  });

  test("previews a semicolon recipe file with QUANTITY 0,125 as 0.125 (AC14)", async () => {
    const fg = await createImportFG("SEMI-QTY");
    await createImportRM("SEMI-QTY", "SEMI-QTY-1");
    const file = Buffer.from(`FG CODE;DESCRIPTION;RM BARCODE;QUANTITY;USE SIZE CALC\r\n${fg.code};Recipe;SEMI-QTY-1;0,125;FALSE`, "utf8");

    const result = await importService.preview(file, ACTOR);
    trackImportId(result.import_id);

    expect(result.valid_fg).toBe(1);
    expect(result.groups.find((group) => group.fg_code === fg.code)?.items).toMatchObject([{ rm_barcode: "SEMI-QTY-1", quantity: 0.125 }]);
  });

  test("keeps a non-ASCII character of a Windows-1252 recipe file (BR2)", () => {
    // Byte 0xE8 is "è" in Windows-1252 and not valid UTF-8, so the file is read as Windows-1252.
    const file = Buffer.from("FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\r\nFG-A,Crème,001,1,FALSE", "latin1");

    expect(parseRecipeCsv(file).rows[0]?.values.DESCRIPTION).toBe("Crème");
  });

  test("reports the physical line of a row after a blank line (BR review r1 S1-F1)", () => {
    const file = Buffer.from("FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\nFG-A,Recipe,001,1,FALSE\n", "utf8");
    const withBlank = Buffer.from("FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\n\nFG-A,Recipe,001,1,FALSE\n", "utf8");

    expect(parseRecipeCsv(file).rows.map((row) => row.row_number)).toEqual([2]);
    expect(parseRecipeCsv(withBlank).rows.map((row) => row.row_number)).toEqual([3]);
  });

  test("reports the physical line of a row after a blank CRLF line (BR review r1 S1-F1)", () => {
    const withBlank = Buffer.from("FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\r\n\r\nFG-A,Recipe,001,1,FALSE\r\n", "utf8");

    expect(parseRecipeCsv(withBlank).rows.map((row) => row.row_number)).toEqual([3]);
  });

  test("counts the line breaks inside a quoted cell when it reports the next row (BR review r1 S1-F1)", () => {
    const file = Buffer.from(
      'FG CODE,DESCRIPTION,RM BARCODE,QUANTITY,USE SIZE CALC\nFG-A,"Line one\nLine two",001,1,FALSE\nFG-A,Recipe,002,1,FALSE\n',
      "utf8",
    );

    const rows = parseRecipeCsv(file).rows;
    expect(rows.map((row) => row.row_number)).toEqual([2, 4]);
    expect(rows[0]?.values.DESCRIPTION).toBe("Line one\nLine two");
  });
});
