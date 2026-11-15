import { test, expect, describe } from "bun:test";
import { RequestFGBuilderSchema } from "./builder.schema.js";
import { MAX_FG_BUILDER_SUPPLIER_ROWS } from "../../rm/rm.schema.js";

const fg = {
  sku: "FG_PX_100",
  name: "Parfum X 100ml",
  size: 100,
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  unit: "PCS",
};

const existingItem = { mode: "EXISTING" as const, rm_slug: "alkohol-96", quantity: 2, use_size_calc: false };
const newItem = {
  mode: "NEW" as const,
  rm: { sku: "RM-ALK-96", name: "Alkohol 96%", unit: "LITER" },
  quantity: 1,
  use_size_calc: false,
};

describe("RequestFGBuilderSchema", () => {
  test("V9: plain FG without recipe is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({ fg });
    expect(r.success).toBe(true);
  });

  test("accepts recipe with EXISTING items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: [existingItem] },
    });
    expect(r.success).toBe(true);
  });

  test("accepts mixed EXISTING and NEW items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: [existingItem, newItem] },
    });
    expect(r.success).toBe(true);
  });

  test("V4: duplicate EXISTING rm_slug is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: [existingItem, { ...existingItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V5: duplicate NEW rm.name is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: [newItem, { ...newItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V6: a recipe with zero items is always rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: [] },
    });
    expect(r.success).toBe(false);
  });

  test("V8: 51 recipe items is rejected", () => {
    const items = Array.from({ length: 51 }, (_, i) => ({
      ...existingItem, rm_slug: `rm-${i}`,
    }));
    const r = RequestFGBuilderSchema.safeParse({ fg, recipe: { items } });
    expect(r.success).toBe(false);
  });

  test("V10: NEW item with rm.is_others=true is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg,
      recipe: { items: [{ ...newItem, rm: { ...newItem.rm, is_others: true } }] },
    });
    expect(r.success).toBe(false);
  });

  test("quantity with 7 decimals is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg,
      recipe: { items: [{ ...existingItem, quantity: 1.1234567 }] },
    });
    expect(r.success).toBe(false);
  });

  test("EXISTING item carrying an rm object is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg,
      recipe: { items: [{ mode: "EXISTING", rm: { sku: "X-1", name: "x", unit: "PCS" }, quantity: 1, use_size_calc: false }] },
    });
    expect(r.success).toBe(false);
  });
});

describe("FG builder supplier limits (rm-supplier-limit README BR2, BR3)", () => {
  const rows = (count: number, prefix = "supplier") => Array.from({ length: count }, (_, index) => ({
    supplier_slug: `${prefix}-${index}`, unit_price: 1, currency: "IDR" as const, is_preferred: false,
  }));
  const newItems = (count: number, suppliersPerItem: number) => Array.from({ length: count }, (_, index) => ({
    ...newItem, rm: { sku: `RM-BAHAN-${index}`, name: `Bahan ${index}`, unit: "LITER", suppliers: rows(suppliersPerItem, `item-${index}`) },
  }));

  test("AC2: a NEW recipe item accepts 5 supplier rows and refuses 6", () => {
    expect(RequestFGBuilderSchema.safeParse({ fg, recipe: { items: newItems(1, 5) } }).success).toBe(true);

    const result = RequestFGBuilderSchema.safeParse({ fg, recipe: { items: newItems(1, 6) } });

    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path.join(".") === "recipe.items.0.rm.suppliers")).toBe(true);
  });

  test("AC3: 100 supplier rows in total are accepted and 101 are refused, with no array over 5", () => {
    expect(MAX_FG_BUILDER_SUPPLIER_ROWS).toBe(100);
    // 20 items x 5 rows = 100.
    expect(RequestFGBuilderSchema.safeParse({
      fg, recipe: { items: newItems(20, 5) },
    }).success).toBe(true);

    // 20 items x 5 rows + 1 item x 1 row = 101.
    const items = [...newItems(20, 5), { ...newItem, rm: { sku: "RM-BAHAN-LAST", name: "Bahan terakhir", unit: "LITER", suppliers: rows(1, "last") } }];
    const result = RequestFGBuilderSchema.safeParse({ fg, recipe: { items } });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["Total supplier dalam satu produk maksimal 100"]);
  });
});
