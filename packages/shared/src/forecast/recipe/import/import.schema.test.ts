import { describe, expect, test } from "bun:test";
import {
  decodeRecipeCsvText,
  encodeRecipeCsvText,
  FG_RECIPE_IMPORT_HEADERS,
  FG_RECIPE_IMPORT_REQUIRED_HEADERS,
  FGRecipeImportRowSchema,
  RecipeImportModeSchema,
  RecipeImportGroupSchema,
  RequestFGRecipeImportSchema,
} from "./import.schema.ts";

describe("recipe import contract", () => {
  test("public preview drops worker-only master identity", () => {
    const group = RecipeImportGroupSchema.parse({ fg_code: "FG-A", fg_id: "private-fg", description: null, row_numbers: [2], errors: [], items: [{ rm_id: "private-rm", rm_barcode: "001", quantity: 1, use_size_calc: false, row_number: 2 }] });
    expect(group).not.toHaveProperty("fg_id");
    expect(group.items[0]).not.toHaveProperty("rm_id");
  });

  test("preserves barcode leading zeroes and explicit flags", () => {
    const row = FGRecipeImportRowSchema.parse({
      "FG CODE": "FG-A", DESCRIPTION: "", "RM BARCODE": "00123",
      QUANTITY: "0.000001", "USE SIZE CALC": "TRUE",
    });
    expect(row["RM BARCODE"]).toBe("00123");
    expect(row["USE SIZE CALC"]).toBe(true);
    expect(row.QUANTITY).toBe(0.000001);
  });

  test("requires canonical mode and explicit CSV boolean tokens", () => {
    expect(RequestFGRecipeImportSchema.safeParse({ import_id: crypto.randomUUID() }).success).toBe(false);
    expect(RecipeImportModeSchema.safeParse("replace").success).toBe(true);
    expect(RecipeImportModeSchema.safeParse("append").success).toBe(true);
    expect(FGRecipeImportRowSchema.safeParse({
      "FG CODE": "FG-A", DESCRIPTION: "", "RM BARCODE": "1", QUANTITY: "1", "USE SIZE CALC": "true",
    }).success).toBe(false);
  });

  test("rejects missing barcode and quantities outside exact storage precision", () => {
    const base = { "FG CODE": "FG-A", DESCRIPTION: "", QUANTITY: "1", "USE SIZE CALC": "FALSE" };
    expect(FGRecipeImportRowSchema.safeParse({ ...base, "RM BARCODE": "" }).success).toBe(false);
    for (const quantity of ["0", "0.0000001", "1000000000000", "1e3"]) {
      expect(FGRecipeImportRowSchema.safeParse({ ...base, "RM BARCODE": "001", QUANTITY: quantity }).success).toBe(false);
    }
  });

  describe("QUANTITY number cell", () => {
    const row = (quantity: string) => FGRecipeImportRowSchema.safeParse({
      "FG CODE": "FG-A", DESCRIPTION: "", "RM BARCODE": "001", QUANTITY: quantity, "USE SIZE CALC": "FALSE",
    });
    const messages = (quantity: string): string[] => {
      const result = row(quantity);
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };

    test("0,125 reads as 0.125 (AC14)", () => {
      const result = row("0,125");
      expect(result.success && result.data.QUANTITY).toBe(0.125);
    });

    test("1,5 and 1.5 read as 1.5 (BR4)", () => {
      for (const quantity of ["1,5", "1.5", " 1,5 "]) {
        const result = row(quantity);
        expect(result.success && result.data.QUANTITY).toBe(1.5);
      }
    });

    test("1,500 is ambiguous and names both readings (BR8)", () => {
      expect(messages("1,500")).toEqual(["Angka '1,500' ambigu. Tulis 1500 atau 1,5."]);
    });

    test("1.500,25 is refused with a message that states BR4 (BR5)", () => {
      expect(messages("1.500,25")).toEqual([
        "Angka '1.500,25' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
      ]);
    });

    test("400 digits is refused because the value is not finite", () => {
      const cell = "9".repeat(400);
      expect(messages(cell)).toEqual([
        `Angka '${cell}' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).`,
      ]);
    });

    test("an empty QUANTITY is refused", () => {
      expect(row("").success).toBe(false);
      expect(row("  ").success).toBe(false);
    });

    test("more than 6 decimals is refused", () => {
      expect(row("0,1234567").success).toBe(false);
    });

    test("keeps the range check", () => {
      expect(row("0").success).toBe(false);
      expect(row("1000000000000").success).toBe(false);
    });
  });

  test("declares exact round-trip headers", () => {
    expect(Object.values(FG_RECIPE_IMPORT_HEADERS)).toEqual([
      "FG CODE", "FG NAME", "FG UNIT", "DESCRIPTION", "RM BARCODE", "RM NAME", "RM UNIT", "QUANTITY", "USE SIZE CALC",
    ]);
    expect(FG_RECIPE_IMPORT_REQUIRED_HEADERS).toEqual([
      "FG CODE", "DESCRIPTION", "RM BARCODE", "QUANTITY", "USE SIZE CALC",
    ]);
  });

  test.each(["=SUM(A1)", "+1", "\t=1", "'ERP-TEXT:literal", "00123"])(
    "CSV text marker round-trips %s",
    (value) => expect(decodeRecipeCsvText(encodeRecipeCsvText(value))).toBe(value),
  );
});
