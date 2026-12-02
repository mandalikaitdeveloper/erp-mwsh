import { describe, expect, test } from "bun:test";
import { RMIssuanceImportRowSchema } from "./import.schema.ts";

const qty = (value: string) => RMIssuanceImportRowSchema.safeParse({ BARCODE: "RM-001", QTY: value });
const messages = (value: string): string[] => {
  const result = qty(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("RM issuance import QTY cell", () => {
  test("1,5 reads as 1.5 (AC8)", () => {
    expect(RMIssuanceImportRowSchema.parse({ BARCODE: "RM-001", QTY: "1,5" }).QTY).toBe(1.5);
  });

  test("1.5 reads as 1.5 (AC9)", () => {
    expect(RMIssuanceImportRowSchema.parse({ BARCODE: "RM-001", QTY: "1.5" }).QTY).toBe(1.5);
  });

  test("1000,500 reads as 1000.5 (AC11c)", () => {
    expect(RMIssuanceImportRowSchema.parse({ BARCODE: "RM-001", QTY: "1000,500" }).QTY).toBe(1000.5);
  });

  test(" 2,5  with spaces around reads as 2.5 (AC12c)", () => {
    expect(RMIssuanceImportRowSchema.parse({ BARCODE: "RM-001", QTY: " 2,5 " }).QTY).toBe(2.5);
  });

  test("1,500 is ambiguous (AC11b)", () => {
    expect(messages("1,500")).toEqual(["Angka '1,500' ambigu. Tulis 1500 atau 1,5."]);
  });

  test("1.500,25 is refused with a message that states BR4 (AC12)", () => {
    expect(messages("1.500,25")).toEqual([
      "Angka '1.500,25' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("an empty QTY is refused because the column is required", () => {
    expect(qty("").success).toBe(false);
  });

  test("abc is refused with one issue", () => {
    expect(messages("abc")).toEqual([
      "Angka 'abc' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });
});
