import { test, expect, describe } from "bun:test";
import { RequestFGBuilderSchema } from "./builder.schema.js";

const fg = {
  code: "FG_PX_100",
  name: "Parfum X 100ml",
  size: 100,
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  unit: "PCS",
};

const existingItem = { mode: "EXISTING" as const, rm_slug: "alkohol-96", quantity: 2, use_size_calc: false };
const newItem = {
  mode: "NEW" as const,
  rm: { name: "Alkohol 96%", unit: "LITER" },
  quantity: 1,
  use_size_calc: false,
};

describe("RequestFGBuilderSchema", () => {
  test("V9: plain FG without recipe or pairing is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({ fg, create_paired_rm: false });
    expect(r.success).toBe(true);
  });

  test("accepts recipe with EXISTING items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem] },
    });
    expect(r.success).toBe(true);
  });

  test("accepts mixed EXISTING and NEW items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem, newItem] },
    });
    expect(r.success).toBe(true);
  });

  test("V1: pairing without fg.unit is rejected", () => {
    const { unit: _drop, ...noUnit } = fg;
    const r = RequestFGBuilderSchema.safeParse({ fg: noUnit, create_paired_rm: true });
    expect(r.success).toBe(false);
  });

  test("V2: pairing with fg.code over 50 chars is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg: { ...fg, code: "F".repeat(51) }, create_paired_rm: true,
    });
    expect(r.success).toBe(false);
  });

  test("V3: paired_rm_suppliers without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      paired_rm_suppliers: [{ supplier_slug: "pt-kimia", unit_price: 1000, is_preferred: false }],
    });
    expect(r.success).toBe(false);
  });

  test("V4: duplicate EXISTING rm_slug is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem, { ...existingItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V5: duplicate NEW rm.name is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [newItem, { ...newItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V6: empty items without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [] },
    });
    expect(r.success).toBe(false);
  });

  test("V6: empty items with pairing is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, recipe: { items: [] },
    });
    expect(r.success).toBe(true);
  });

  test("V7: two preferred suppliers is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true,
      paired_rm_suppliers: [
        { supplier_slug: "a", unit_price: 1, is_preferred: true },
        { supplier_slug: "b", unit_price: 2, is_preferred: true },
      ],
    });
    expect(r.success).toBe(false);
  });

  test("V8: 51 recipe items is rejected", () => {
    const items = Array.from({ length: 51 }, (_, i) => ({
      ...existingItem, rm_slug: `rm-${i}`,
    }));
    const r = RequestFGBuilderSchema.safeParse({ fg, create_paired_rm: false, recipe: { items } });
    expect(r.success).toBe(false);
  });

  test("V10: NEW item with rm.is_others=true is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ ...newItem, rm: { ...newItem.rm, is_others: true } }] },
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, paired_rm_quantity: 2,
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity of 0 is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, paired_rm_quantity: 0,
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity of 2 is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, paired_rm_quantity: 2,
    });
    expect(r.success).toBe(true);
  });

  test("quantity with 7 decimals is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ ...existingItem, quantity: 1.1234567 }] },
    });
    expect(r.success).toBe(false);
  });

  test("EXISTING item carrying an rm object is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm: { name: "x", unit: "PCS" }, quantity: 1, use_size_calc: false }] },
    });
    expect(r.success).toBe(false);
  });
});

describe("RequestFGBuilderSchema refuses the create pair field (README PC3)", () => {
  test("fg.paired_rm is not accepted; the builder has its own pair fields", () => {
    expect(RequestFGBuilderSchema.safeParse({ fg: { ...fg, paired_rm: { mode: "NEW" } }, create_paired_rm: false }).success).toBe(false);
    expect(RequestFGBuilderSchema.safeParse({ fg, create_paired_rm: false }).success).toBe(true);
  });
});
