import { describe, test, expect } from "vitest";
import { RequestFGBuilderSchema } from "@erp/shared/inventory/fg/builder/builder.schema";
import { toggleRecipe, togglePairing, switchRecipeMode, stepForError } from "@/features/inventory/fg/builder/builder.utils";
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
