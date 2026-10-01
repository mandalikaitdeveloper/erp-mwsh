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
