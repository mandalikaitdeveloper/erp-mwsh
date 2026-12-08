import { describe, expect, test } from "bun:test";
import { FG_IMPORT_HEADERS, FG_SHEET_HEADERS, FGImportRowSchema } from "./import.schema.ts";

const base = { CODE: "FG-001", NAME: "Perfume", SIZE: "50" };

const messages = (patch: Record<string, unknown>): string[] => {
  const result = FGImportRowSchema.safeParse({ ...base, ...patch });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("FG import row number cells", () => {
  test("SIZE 1 000 is refused with a message that states BR4 (BR5)", () => {
    expect(messages({ SIZE: "1 000" })).toEqual([
      "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("SIZE 10.000 is ambiguous and names both readings (BR8)", () => {
    expect(messages({ SIZE: "10.000" })).toEqual(["Angka '10.000' ambigu. Tulis 10000 atau 10."]);
  });
});

describe("FG import has no forecast columns (S8 BR13)", () => {
  const removed = ["SAFETY", "DISTRIBUTION", "Z VALUE", "LEAD TIME"];

  test("the header map and the row schema hold none of the four columns", () => {
    for (const header of removed) {
      expect(Object.values(FG_IMPORT_HEADERS)).not.toContain(header);
      expect(Object.keys(FGImportRowSchema.shape)).not.toContain(header);
    }
  });

  test("a filled cell of a removed column is stripped, never validated", () => {
    const parsed = FGImportRowSchema.parse({ ...base, SAFETY: "abc", DISTRIBUTION: "999", "Z VALUE": "x", "LEAD TIME": "1,500" });
    for (const header of removed) expect(parsed).not.toHaveProperty(header);
  });

  test("the Google Sheet header row keeps its layout", () => {
    expect(FG_SHEET_HEADERS).toEqual(["SLUG", "CODE", "SAFETY", "NAME", "CATEGORY", "GENDER", "SIZE", "UOM", "DISTRIBUTION", "OTHERS"]);
  });
});
