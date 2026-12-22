import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";

// qc/category-scope BR7: one QC key per PO category, never a Purchase key.
describe("qcCategoryRead", () => {
  it("maps each PO category to its QC category key", () => {
    expect(qcCategoryRead("FRAGRANCE")).toBe(PERMISSIONS.qc.categoryFragranceRead);
    expect(qcCategoryRead("IMPORT")).toBe(PERMISSIONS.qc.categoryImportRead);
    expect(qcCategoryRead("LOCAL")).toBe(PERMISSIONS.qc.categoryLocalRead);
  });

  it("never returns a Purchase key", () => {
    for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"] as const) expect(qcCategoryRead(category).startsWith("qc:category:")).toBe(true);
  });
});
