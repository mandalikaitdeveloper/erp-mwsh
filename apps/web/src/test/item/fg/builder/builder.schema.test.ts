import { describe, expect, it } from "vitest";
import {
  FgBuilderFormSchema, fgBuilderFormSchemaFor, fgBuilderResolver, type FgBuilderFormValues,
} from "@/features/item/fg/builder/builder.schema";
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

// F2: the step "Resep" rows (BR50, BR51, BR52). The form keeps text for quantities (FF04).
describe("FgBuilderFormSchema recipe rows", () => {
  const guid = "00000000-0000-4000-8000-000000000004";
  const existing = { component_item_id: guid, quantity: "10,85", unit_id: null, use_size_calc: false };
  const newRow = {
    component_item_id: "",
    new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" },
    quantity: "1",
    unit_id: null,
    use_size_calc: false,
  };

  it("accepts the form without a recipe and with an empty recipe step (BR50)", () => {
    expect(issuesOf({})).toBeNull();
    expect(issuesOf({ recipe: { description: "", items: [] } })).toBeNull();
  });

  it("accepts an existing line and a new RM row (BR51)", () => {
    expect(issuesOf({ recipe: { description: "", items: [existing, newRow] } })).toBeNull();
  });

  it("accepts two lines of one component (AC71, BR35)", () => {
    expect(issuesOf({ recipe: { description: "", items: [existing, { ...existing, quantity: "0,70", use_size_calc: true }] } })).toBeNull();
  });

  it("refuses an existing line without a valid component at that row (BR6)", () => {
    expect(issuesOf({ recipe: { description: "", items: [{ ...existing, component_item_id: "" }] } })).toEqual([
      { path: ["recipe", "items", 0, "component_item_id"], message: "Bahan tidak valid" },
    ]);
  });

  it("refuses a text quantity with the message of the recipe screen (BR3)", () => {
    expect(issuesOf({ recipe: { description: "", items: [{ ...existing, quantity: "abc" }] } })).toEqual([
      { path: ["recipe", "items", 0, "quantity"], message: "Kuantitas wajib berupa angka" },
    ]);
  });

  it("refuses a new RM row with an empty SKU at that field, as the server path names it (BR51)", () => {
    const issues = issuesOf({ recipe: { description: "", items: [{ ...newRow, new_item: { ...newRow.new_item, sku: "" } }] } });

    expect(issues?.map((issue) => issue.path)).toEqual([["recipe", "items", 0, "new_item", "sku"]]);
  });

  it("refuses a description above 500 characters", () => {
    expect(issuesOf({ recipe: { description: "a".repeat(501), items: [] } })).toEqual([
      { path: ["recipe", "description"], message: "Keterangan maksimal 500 karakter" },
    ]);
  });

  it("requires at least 1 line only when the schema is built for a stored recipe (AC110, BR50)", () => {
    const strict = fgBuilderFormSchemaFor(true).safeParse({ ...validForm, recipe: { description: "", items: [] } });

    expect(strict.success ? null : strict.error.issues.map((issue) => ({ path: issue.path, message: issue.message }))).toEqual([
      { path: ["recipe", "items"], message: "Resep minimal punya 1 bahan baku" },
    ]);
    expect(fgBuilderFormSchemaFor(false).safeParse({ ...validForm, recipe: { description: "", items: [] } }).success).toBe(true);
  });

  it("does not require a line while the status is New Launching: the step is locked (BR55)", () => {
    expect(fgBuilderFormSchemaFor(true).safeParse({ ...validForm, status: "NEW_LAUNCHING", recipe: { description: "", items: [] } }).success).toBe(true);
  });
});

// BR49, BR55: the rows of a step that the editor cannot use must not block the save.
describe("fgBuilderResolver", () => {
  const badRows = { description: "", items: [{ component_item_id: "", quantity: "abc", unit_id: null, use_size_calc: false }] };
  const resolve = (values: FgBuilderFormValues, requireRecipeLine: boolean, canWriteRecipe: boolean) =>
    fgBuilderResolver(requireRecipeLine, canWriteRecipe)(values, undefined, { fields: {}, shouldUseNativeValidation: false });

  it("checks the recipe rows for an editor with the key", async () => {
    const result = await resolve({ ...validForm, recipe: badRows }, false, true);

    expect(Object.keys(result.errors)).toEqual(["recipe"]);
  });

  it("ignores the recipe rows while the status is New Launching, and keeps the other errors", async () => {
    const locked = await resolve({ ...validForm, status: "NEW_LAUNCHING", recipe: badRows }, true, true);
    const lockedWithError = await resolve({ ...validForm, status: "NEW_LAUNCHING", name: "", recipe: badRows }, true, true);

    expect(locked.errors).toEqual({});
    expect(Object.keys(lockedWithError.errors)).toEqual(["name"]);
  });

  it("ignores the recipe rows without the key production:recipe:write", async () => {
    expect((await resolve({ ...validForm, recipe: badRows }, false, false)).errors).toEqual({});
  });

  it("asks for a line of a stored recipe, but not without the key", async () => {
    const empty = { ...validForm, recipe: { description: "", items: [] } };

    expect(Object.keys((await resolve(empty, true, true)).errors)).toEqual(["recipe"]);
    expect((await resolve(empty, true, false)).errors).toEqual({});
  });
});
