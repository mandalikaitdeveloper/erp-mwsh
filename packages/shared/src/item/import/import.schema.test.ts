import { describe, expect, test } from "bun:test";
import {
  ITEM_CSV_COLUMNS, ITEM_CSV_TEXT_MARKER, decodeItemCsvText, encodeItemCsvText, ItemImportFgRowSchema, ItemImportPreviewResponseSchema, ItemImportRmRowSchema,
  ItemImportStatusSchema, RequestExecuteItemImportSchema,
} from "./import.schema.ts";

describe("item CSV columns (BR11)", () => {
  test("one column set per type", () => {
    expect(ITEM_CSV_COLUMNS.FG).toEqual(["SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "SIZE", "GENDER", "OTHERS", "DESCRIPTION"]);
    expect(ITEM_CSV_COLUMNS.RM).toEqual(["SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "MIN STOCK", "OTHERS", "DESCRIPTION"]);
  });
});

describe("item import rows", () => {
  const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "", DESCRIPTION: "" };
  const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "discontinue", "MIN STOCK": "1.5", OTHERS: "TRUE", DESCRIPTION: "x" };
  test("an FG row: blank status is ACTIVE, size is a number, gender is upper-cased", () => {
    expect(ItemImportFgRowSchema.parse(fg)).toMatchObject({ STATUS: "ACTIVE", SIZE: 30, GENDER: "MEN" });
  });
  test("an RM row: status, min stock, and Others are parsed", () => {
    expect(ItemImportRmRowSchema.parse(rm)).toMatchObject({ STATUS: "DISCONTINUE", "MIN STOCK": 1.5, OTHERS: true });
    expect(ItemImportRmRowSchema.parse({ ...rm, "MIN STOCK": "", OTHERS: "" })).toMatchObject({ "MIN STOCK": null, OTHERS: false });
  });
  test("the SKU rule applies to the import (BR4)", () => {
    expect(ItemImportFgRowSchema.safeParse({ ...fg, SKU: "=1+1" }).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse({ ...rm, SKU: "a".repeat(101) }).success).toBe(false);
  });
  test("AC2a: an FG row takes OTHERS; blank is false", () => {
    expect(ItemImportFgRowSchema.parse({ ...fg, OTHERS: "TRUE" }).OTHERS).toBe(true);
    expect(ItemImportFgRowSchema.parse({ ...fg, OTHERS: "" }).OTHERS).toBe(false);
    expect(ItemImportFgRowSchema.safeParse({ ...fg, OTHERS: "maybe" }).success).toBe(false);
  });
  test("a column of the other type is refused", () => {
    expect(ItemImportRmRowSchema.safeParse({ ...rm, SIZE: "30" }).success).toBe(false);
    expect(ItemImportFgRowSchema.safeParse({ ...fg, "MIN STOCK": "1" }).success).toBe(false);
  });
});

describe("item import preview, execute, and status", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  test("preview response", () => {
    const parsed = ItemImportPreviewResponseSchema.parse({
      import_id: id, total: 2, create: 1, update: 0, restore: 0, invalid: 1,
      rows: [
        { row: 2, sku: "A1", result: "create", errors: [] },
        { row: 3, sku: "", result: "error", errors: ["SKU wajib diisi"] },
      ],
    });
    expect(parsed.rows).toHaveLength(2);
  });
  test("BR23: execute takes an import id and a mode; the mode defaults to update", () => {
    expect(RequestExecuteItemImportSchema.parse({ import_id: id })).toEqual({ import_id: id, mode: "update" });
    expect(RequestExecuteItemImportSchema.parse({ import_id: id, mode: "skip" }).mode).toBe("skip");
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: id, mode: "replace" }).success).toBe(false);
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: id, extra: 1 }).success).toBe(false);
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: "x" }).success).toBe(false);
  });
  test("status: states, counts, at most 100 errors", () => {
    const base = { import_id: id, state: "running", total: 10, processed: 4, created: 2, updated: 1, restored: 0, failed: 1, errors: [{ row: 5, sku: "A", message: "m" }], failed_reason: null };
    expect(ItemImportStatusSchema.safeParse(base).success).toBe(true);
    expect(ItemImportStatusSchema.safeParse({ ...base, state: "done" }).success).toBe(false);
    const many = Array.from({ length: 101 }, (_, index) => ({ row: index + 2, sku: "A", message: "m" }));
    expect(ItemImportStatusSchema.safeParse({ ...base, errors: many }).success).toBe(false);
  });
});

describe("reversible CSV text marker (BR11, AB4)", () => {
  test("encode marks text that starts with a formula character, a tab, or a CR, and decode undoes it", () => {
    for (const value of ["=SUM(A1)", "+1", "-1", "@x", " =1", "\tx", "\rx", `${ITEM_CSV_TEXT_MARKER}x`]) {
      const encoded = encodeItemCsvText(value);
      expect(encoded).toBe(ITEM_CSV_TEXT_MARKER + value);
      expect(encoded.startsWith("'")).toBe(true);
      expect(decodeItemCsvText(encoded)).toBe(value);
    }
  });
  test("encode leaves safe text alone, decode leaves unmarked text alone", () => {
    for (const value of ["Gorgeous", "", "a=b", "1-2"]) {
      expect(encodeItemCsvText(value)).toBe(value);
      expect(decodeItemCsvText(value)).toBe(value);
    }
  });
  test("the FG and RM rows decode NAME, CATEGORY, and DESCRIPTION", () => {
    const marked = encodeItemCsvText("=SUM(A1)");
    const fg = { SKU: "A1", NAME: marked, CATEGORY: encodeItemCsvText("@c"), UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "MEN", OTHERS: "", DESCRIPTION: encodeItemCsvText("-d") };
    expect(ItemImportFgRowSchema.parse(fg)).toMatchObject({ NAME: "=SUM(A1)", CATEGORY: "@c", DESCRIPTION: "-d" });
    const rm = { SKU: "R1", NAME: marked, CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "", DESCRIPTION: "" };
    expect(ItemImportRmRowSchema.parse(rm)).toMatchObject({ NAME: "=SUM(A1)" });
  });
});
