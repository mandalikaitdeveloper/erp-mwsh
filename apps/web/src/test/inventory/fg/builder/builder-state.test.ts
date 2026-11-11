import { describe, test, expect } from "vitest";
import { RequestFGBuilderSchema } from "@erp/shared/inventory/fg/builder/builder.schema";
import {
  toggleRecipe, togglePairing, switchRecipeMode, stepForError,
  newExistingSupplierRow, newInlineSupplierRow, currencyOfSupplier,
} from "@/features/inventory/fg/builder/builder.utils";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
const fg = { code: "FG_X", name: "Produk X", size: 100, unit: "PCS" };
const paired: FGBuilderFormValues = { fg, has_recipe: true, create_paired_rm: true, paired_rm_quantity: 2, paired_rm_suppliers: [], recipe: { items: [{ mode: "NEW", rm: { name: "Bottle", unit: "PCS" }, quantity: 2 }] } };

describe("builder state transitions", () => {
  test("disabling recipe removes its materials", () => {
    const next = toggleRecipe({ ...paired, create_paired_rm: false, paired_rm_quantity: undefined, paired_rm_suppliers: undefined }, false);
    expect(next.recipe).toBeNull();
    expect(RequestFGBuilderSchema.safeParse(next).success).toBe(true);
  });
  test("disabling pairing clears its quantity and suppliers while retaining manual recipe", () => {
    const next = togglePairing(paired, false);
    expect(next.paired_rm_quantity).toBeUndefined();
    expect(next.paired_rm_suppliers).toBeUndefined();
    expect(next.recipe).toEqual(paired.recipe);
    expect(RequestFGBuilderSchema.safeParse(next).success).toBe(true);
  });
  test("disabling pairing without manual recipe creates a valid plain FG", () => {
    const next = togglePairing({ ...paired, has_recipe: false }, false);
    expect(next.recipe).toBeNull();
    expect(RequestFGBuilderSchema.safeParse(next).success).toBe(true);
  });
  test("EXISTING to NEW removes rm_slug and initializes RM fields", () => {
    const item = switchRecipeMode({ mode: "EXISTING", rm_slug: "old", quantity: 2, use_size_calc: true }, "NEW");
    expect(item).toEqual({ mode: "NEW", rm: { name: "", unit: "", is_others: false }, quantity: 2, use_size_calc: true });
  });
  test("NEW to EXISTING removes inline RM and suppliers", () => {
    expect(switchRecipeMode(paired.recipe!.items[0], "EXISTING")).toEqual({ mode: "EXISTING", rm_slug: "", quantity: 2, use_size_calc: false });
  });
  test.each([
    ["fg.forecast_group.version", "forecast"], ["fg.forecast_group.id", "forecast"], ["fg.code", "product"], ["create_paired_rm", "product"], ["recipe.items.0.rm_slug", "recipe"],
    ["paired_rm_quantity", "recipe"], ["recipe.items.0.rm.suppliers.0.unit_price", "materials"],
    ["paired_rm_suppliers", "materials"], ["unexpected", "product"],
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

  test("the request keeps the row currency of the paired RM and of a recipe item", () => {
    const parsed = RequestFGBuilderSchema.parse({
      fg,
      create_paired_rm: true,
      paired_rm_quantity: 1,
      paired_rm_suppliers: [
        { supplier_slug: "pt-aroma", currency: "USD", unit_price: 12.5, is_preferred: true },
        { ...newInlineSupplierRow(false), supplier: { name: "Baru", country: "Indonesia", source: "LOCAL", currency: "IDR" }, unit_price: 5000 },
      ],
      recipe: { items: [{ mode: "NEW", rm: { name: "Bottle", unit: "PCS", suppliers: [{ supplier_slug: "cv-wangi", currency: "IDR", unit_price: 100, is_preferred: true }] }, quantity: 2 }] },
    });
    expect(parsed.paired_rm_suppliers?.map((row) => row.currency)).toEqual(["USD", "IDR"]);
    const item = parsed.recipe?.items[0];
    expect(item?.mode === "NEW" ? item.rm.suppliers?.map((row) => row.currency) : null).toEqual(["IDR"]);
  });
});
