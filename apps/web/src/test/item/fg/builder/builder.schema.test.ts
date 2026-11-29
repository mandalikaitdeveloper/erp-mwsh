import { describe, expect, it } from "vitest";
import { FgBuilderFormSchema, type FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";

const kacaRow: ItemSupplierFormRow = {
  supplier_slug: "pt-kaca-jaya",
  new_supplier: null,
  currency: "IDR",
  unit_price: "85000",
  min_buy: "",
  lead_time: "",
  is_preferred: true,
};

const validForm: FgBuilderFormValues = {
  sku: "GOR-30",
  name: "GORGEOUS TUBEROSE 30ML",
  category: "Parfum",
  unit: "PCS",
  status: "ACTIVE",
  description: "",
  size: "30",
  gender: "WOMEN",
  is_others: false,
};

function issuesOf(values: Partial<FgBuilderFormValues>) {
  const result = FgBuilderFormSchema.safeParse({ ...validForm, ...values });
  return result.success ? null : result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

describe("FgBuilderFormSchema supplier rows", () => {
  it("accepts the setting on with one supplier row (AC5)", () => {
    expect(issuesOf({ plan_purchase: true, suppliers: [kacaRow] })).toBeNull();
  });

  it("refuses a price with 5 decimals with a field error on that price (AC9)", () => {
    expect(issuesOf({ plan_purchase: true, suppliers: [{ ...kacaRow, unit_price: "12.34567" }] })).toEqual([
      { path: ["suppliers", 0, "unit_price"], message: "Maksimal 4 angka desimal" },
    ]);
  });

  it("keeps the setting value that the form holds", () => {
    const result = FgBuilderFormSchema.safeParse({ ...validForm, plan_purchase: true, suppliers: [kacaRow] });

    expect(result.success && result.data.plan_purchase).toBe(true);
  });
});

describe("FgBuilderFormSchema", () => {
  it("accepts a complete FG form (AC1)", () => {
    expect(issuesOf({})).toBeNull();
  });

  // BR21: unit, category, size, and gender have no silent default.
  it.each([
    ["unit", { unit: "" }, "Unit wajib diisi"],
    ["category", { category: "" }, "Kategori wajib diisi"],
    ["size", { size: "" }, "Ukuran wajib diisi dengan angka bulat lebih dari 0"],
    ["gender", { gender: undefined }, "Gender wajib dipilih"],
  ])("refuses an empty %s with a field error (BR21)", (path, values, message) => {
    expect(issuesOf(values)).toEqual([{ path: [path], message }]);
  });

  it.each([["0"], ["-5"], ["1.5"], ["abc"]])("refuses size %s, which is not a whole number above 0", (size) => {
    expect(issuesOf({ size })).toEqual([
      { path: ["size"], message: "Ukuran wajib diisi dengan angka bulat lebih dari 0" },
    ]);
  });

  it("refuses an unknown gender", () => {
    expect(issuesOf({ gender: "UNKNOWN" as FgBuilderFormValues["gender"] })).toEqual([
      { path: ["gender"], message: "Gender wajib dipilih" },
    ]);
  });
});
