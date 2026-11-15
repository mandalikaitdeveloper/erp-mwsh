import { describe, test, expect } from "vitest";
import { get } from "react-hook-form";
import { RequestFGBuilderSchema } from "@erp/shared/inventory/fg/builder/builder.schema";
import {
  toggleRecipe, switchRecipeMode, stepForError,
  newExistingSupplierRow, newInlineSupplierRow, currencyOfSupplier, toFGBuilderRequest, fgBuilderResolver,
} from "@/features/inventory/fg/builder/builder.utils";
import * as builderUtils from "@/features/inventory/fg/builder/builder.utils";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import type { SupplierRowFormValues } from "@/features/inventory/rm/rm.schema";
const fg = { sku: "FG_X", name: "Produk X", size: 100, unit: "PCS" };
const withRecipe: FGBuilderFormValues = { fg, has_recipe: true, recipe: { items: [{ mode: "NEW", rm: { sku: "RM-BOTTLE", name: "Bottle", unit: "PCS" }, quantity: 2 }] } };

describe("builder state transitions", () => {
  test("disabling recipe removes its materials", () => {
    const next = toggleRecipe(withRecipe, false);
    expect(next.recipe).toBeNull();
    expect(next.has_recipe).toBe(false);
    expect(RequestFGBuilderSchema.safeParse(next).success).toBe(true);
  });
  test("enabling recipe starts with an empty item list", () => {
    expect(toggleRecipe({ fg, has_recipe: false, recipe: null }, true).recipe).toEqual({ items: [] });
  });
  test("the pairing toggle is gone with the pair (IM19)", () => {
    expect("togglePairing" in builderUtils).toBe(false);
  });
  test("EXISTING to NEW removes rm_slug and initializes RM fields", () => {
    const item = switchRecipeMode({ mode: "EXISTING", rm_slug: "old", quantity: 2, use_size_calc: true }, "NEW");
    expect(item).toEqual({ mode: "NEW", rm: { sku: "", name: "", unit: "", is_others: false }, quantity: 2, use_size_calc: true });
  });
  test("NEW to EXISTING removes inline RM and suppliers", () => {
    expect(switchRecipeMode(withRecipe.recipe!.items[0], "EXISTING")).toEqual({ mode: "EXISTING", rm_slug: "", quantity: 2, use_size_calc: false });
  });
  test.each([
    ["fg.forecast_group.version", "forecast"], ["fg.forecast_group.id", "forecast"], ["fg.sku", "product"], ["recipe.items.0.rm_slug", "recipe"],
    ["recipe.items.0.rm.sku", "recipe"], ["recipe.items.0.rm.suppliers.0.unit_price", "materials"], ["unexpected", "product"],
  ])("routes %s errors to %s", (path, step) => expect(stepForError(path)).toBe(step));
});

describe("builder supplier rows carry a currency (BR11)", () => {
  const suppliers = [
    { slug: "pt-aroma", currency: "USD" as const },
    { slug: "cv-wangi", currency: "IDR" as const },
  ];

  test("a new inline supplier row starts with the currency of the new supplier", () => {
    const row = newInlineSupplierRow(true);
    expect(row.supplier?.currency).toBe("IDR");
    expect(row.currency).toBe("IDR");
    expect(row.is_preferred).toBe(true);
  });

  test("a row for an existing supplier has no currency until a supplier is picked", () => {
    expect(newExistingSupplierRow(false)).toEqual({ supplier_slug: "", unit_price: 0, is_preferred: false });
  });

  test("the currency of a picked supplier comes from its option", () => {
    expect(currencyOfSupplier(suppliers, "pt-aroma")).toBe("USD");
    expect(currencyOfSupplier(suppliers, "cv-wangi")).toBe("IDR");
    expect(currencyOfSupplier(suppliers, "unknown")).toBeUndefined();
  });

  test("the request keeps the row currency of a recipe item", () => {
    const parsed = RequestFGBuilderSchema.parse({
      fg,
      recipe: { items: [{ mode: "NEW", rm: { sku: "RM-BOTTLE", name: "Bottle", unit: "PCS", suppliers: [{ supplier_slug: "cv-wangi", currency: "IDR", unit_price: 100, is_preferred: true }] }, quantity: 2 }] },
    });
    const item = parsed.recipe?.items[0];
    expect(item?.mode === "NEW" ? item.rm.suppliers?.map((row) => row.currency) : null).toEqual(["IDR"]);
  });
});

describe("toFGBuilderRequest (BR3, H06)", () => {
  const row = { supplier_slug: "pt-aroma", unit_price: 12.5, is_preferred: true };
  const recipeWith = (suppliers: SupplierRowFormValues[]): FGBuilderFormValues["recipe"] => ({
    items: [
      { mode: "EXISTING", rm_slug: "kain", quantity: 1 },
      { mode: "NEW", rm: { sku: "RM-BOTTLE", name: "Bottle", unit: "PCS", suppliers }, quantity: 2 },
    ],
  });
  const form = (recipe: FGBuilderFormValues["recipe"]): FGBuilderFormValues => ({ fg, has_recipe: true, recipe });

  test("refuses a recipe item supplier row with an empty currency", () => {
    const result = toFGBuilderRequest(form(recipeWith([{ ...row, currency: "" }])));
    expect(result).toEqual({ ok: false, issues: [{ path: "recipe.items.1.rm.suppliers.0.currency", message: "Mata uang wajib diisi" }] });
  });

  test("refuses a recipe item supplier row without currency", () => {
    const result = toFGBuilderRequest(form(recipeWith([{ ...row, currency: "USD" }, { ...row, supplier_slug: "cv-wangi", is_preferred: false }])));
    expect(result).toEqual({ ok: false, issues: [{ path: "recipe.items.1.rm.suppliers.1.currency", message: "Mata uang wajib diisi" }] });
  });

  test("passes rows with currency and the request carries each currency", () => {
    const result = toFGBuilderRequest(form(recipeWith([{ ...row, supplier_slug: "cv-wangi", currency: "IDR" }])));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(RequestFGBuilderSchema.safeParse(result.body).success).toBe(true);
    const item = result.body.recipe?.items[1];
    expect(item?.mode === "NEW" ? item.rm.suppliers?.map((r) => r.currency) : null).toEqual(["IDR"]);
  });

  test("passes a form without supplier rows and carries the FG sku", () => {
    const result = toFGBuilderRequest({ fg, has_recipe: false, recipe: null });
    expect(result.ok && result.body.fg.sku).toBe("FG_X");
  });
});

describe("fgBuilderResolver (BR3, FF05)", () => {
  const options = { fields: {}, shouldUseNativeValidation: false };
  const recipeWith = (suppliers: SupplierRowFormValues[]): FGBuilderFormValues => ({
    fg, has_recipe: true,
    recipe: { items: [{ mode: "NEW", rm: { sku: "RM-BOTTLE", name: "Bottle", unit: "PCS", suppliers }, quantity: 1 }] },
  });

  test("shows the Indonesian message on the currency field of a row without currency", async () => {
    const result = await fgBuilderResolver(recipeWith([{ supplier_slug: "pt-aroma", unit_price: 1, is_preferred: true }]), undefined, options);
    expect(get(result.errors, "recipe.items.0.rm.suppliers.0.currency")?.message).toBe("Mata uang wajib diisi");
  });

  test("keeps the shared messages for other fields", async () => {
    const result = await fgBuilderResolver(recipeWith([
      { supplier_slug: "pt-aroma", currency: "USD", unit_price: 1, is_preferred: true },
      { supplier_slug: "cv", currency: "IDR", unit_price: 1, is_preferred: true },
    ]), undefined, options);
    expect(get(result.errors, "recipe.items.0.rm.suppliers")?.message).toBe("Hanya satu supplier yang boleh preferred");
  });

  test("shows the shared SKU message of the new RM item", async () => {
    const values = recipeWith([]);
    const result = await fgBuilderResolver({ ...values, recipe: { items: [{ mode: "NEW", rm: { sku: "", name: "Bottle", unit: "PCS" }, quantity: 1 }] } }, undefined, options);
    expect(get(result.errors, "recipe.items.0.rm.sku")?.message).toBe("SKU wajib diisi");
  });
});

// rm-supplier-limit README BR3: the form schema keeps the shared total, so the wizard shows it on the recipe step.
describe("fgBuilderResolver — supplier total (BR3)", () => {
  const options = { fields: {}, shouldUseNativeValidation: false };
  const rows = (count: number, prefix: string) => Array.from({ length: count }, (_, index) => ({
    supplier_slug: `${prefix}-${index}`, currency: "IDR" as const, unit_price: 1, is_preferred: false,
  }));
  const items = (count: number, suppliersPerItem: number): NonNullable<FGBuilderFormValues["recipe"]>["items"] => Array.from({ length: count }, (_, index) => ({
    mode: "NEW" as const, rm: { sku: `RM-${index}`, name: `Bahan ${index}`, unit: "PCS", suppliers: rows(suppliersPerItem, `item-${index}`) }, quantity: 1,
  }));

  test("101 supplier rows in total show the total message on the recipe items", async () => {
    const values: FGBuilderFormValues = { fg, has_recipe: true, recipe: { items: [...items(20, 5), { mode: "NEW", rm: { sku: "RM-LAST", name: "Bahan terakhir", unit: "PCS", suppliers: rows(1, "last") }, quantity: 1 }] } };

    const result = await fgBuilderResolver(values, undefined, options);

    const itemsError = result.errors.recipe?.items;
    expect(itemsError?.message ?? itemsError?.root?.message).toBe("Total supplier dalam satu produk maksimal 100");
  });

  test("100 supplier rows in total pass", async () => {
    const values: FGBuilderFormValues = { fg, has_recipe: true, recipe: { items: items(20, 5) } };

    const result = await fgBuilderResolver(values, undefined, options);

    expect(result.errors).toEqual({});
  });
});
