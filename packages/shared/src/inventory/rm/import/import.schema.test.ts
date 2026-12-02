import { describe, expect, test } from "bun:test";
import { RMImportRowSchema } from "./import.schema.ts";

const base = {
  SLUG: "", BARCODE: "RM-001", "MATERIAL NAME": "Alcohol", CATEGORY: "Solvent", UOM: "L",
  MOQ: "", "MIN STOCK": "", "LEAD TIME": "", SUPPLIER: "", PRICE: "",
};

const messages = (patch: Record<string, unknown>): string[] => {
  const result = RMImportRowSchema.safeParse({ ...base, ...patch });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("RM import row number cells", () => {
  test("PRICE 10000 stays 10000 (AC10)", () => {
    expect(RMImportRowSchema.parse({ ...base, PRICE: "10000" }).PRICE).toBe(10000);
  });

  test("PRICE reads a comma and a dot as the decimal mark (BR4)", () => {
    expect(RMImportRowSchema.parse({ ...base, PRICE: "12,5" }).PRICE).toBe(12.5);
    expect(RMImportRowSchema.parse({ ...base, PRICE: "12.5" }).PRICE).toBe(12.5);
  });

  test("PRICE 10.000 is ambiguous and names 10000 and 10 (AC11)", () => {
    expect(messages({ PRICE: "10.000" })).toEqual(["Angka '10.000' ambigu. Tulis 10000 atau 10."]);
  });

  test("MOQ 1 000 is refused with a message that states BR4 (AC12b)", () => {
    expect(messages({ MOQ: "1 000" })).toEqual([
      "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("PRICE 1.500,25 is refused with a message that states BR4 (BR5)", () => {
    expect(messages({ PRICE: "1.500,25" })).toEqual([
      "Angka '1.500,25' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("an optional column refuses bad text and does not fall back to 0 (MOQ abc)", () => {
    expect(RMImportRowSchema.safeParse({ ...base, MOQ: "abc" }).success).toBe(false);
    expect(messages({ MOQ: "abc" })).toEqual([
      "Angka 'abc' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("an empty optional column keeps its default", () => {
    expect(RMImportRowSchema.parse(base).MOQ).toBe(0);
  });
});
