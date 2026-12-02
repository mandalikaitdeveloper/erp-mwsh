import { describe, expect, test } from "bun:test";
import { FGImportRowSchema } from "./import.schema.ts";

const base = { CODE: "FG-001", NAME: "Perfume", SIZE: "50" };

const messages = (patch: Record<string, unknown>): string[] => {
  const result = FGImportRowSchema.safeParse({ ...base, ...patch });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("FG import row number cells", () => {
  test("Z VALUE reads a comma and a dot as the decimal mark (BR4)", () => {
    expect(FGImportRowSchema.parse({ ...base, "Z VALUE": "1,5" })["Z VALUE"]).toBe(1.5);
    expect(FGImportRowSchema.parse({ ...base, "Z VALUE": "1.5" })["Z VALUE"]).toBe(1.5);
  });

  test("Z VALUE removes spaces at the start and the end (BR4)", () => {
    expect(FGImportRowSchema.parse({ ...base, "Z VALUE": " 2,5 " })["Z VALUE"]).toBe(2.5);
  });

  test("SIZE 1 000 is refused with a message that states BR4 (BR5)", () => {
    expect(messages({ SIZE: "1 000" })).toEqual([
      "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("SIZE 10.000 is ambiguous and names both readings (BR8)", () => {
    expect(messages({ SIZE: "10.000" })).toEqual(["Angka '10.000' ambigu. Tulis 10000 atau 10."]);
  });

  test("LEAD TIME 1,500 is ambiguous (BR8)", () => {
    expect(messages({ "LEAD TIME": "1,500" })).toEqual(["Angka '1,500' ambigu. Tulis 1500 atau 1,5."]);
  });

  test("an optional column refuses bad text and does not fall back to 0 (SAFETY abc)", () => {
    expect(FGImportRowSchema.safeParse({ ...base, SAFETY: "abc" }).success).toBe(false);
    expect(messages({ SAFETY: "abc" })).toEqual([
      "Angka 'abc' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
    ]);
  });

  test("an empty optional column keeps its default", () => {
    expect(FGImportRowSchema.parse(base).SAFETY).toBe(0);
    expect(FGImportRowSchema.parse({ ...base, SAFETY: "  " }).SAFETY).toBe(0);
  });
});
