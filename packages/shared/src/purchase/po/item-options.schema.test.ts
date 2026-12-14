import { describe, expect, test } from "bun:test";
import {
  PurchaseItemRefSchema,
  PurchaseRatioTextSchema,
  PurchaseUnitRefSchema,
  QueryPurchaseOrderItemOptionsSchema,
  ResponsePurchaseOrderItemOptionsSchema,
} from "./item-options.schema.js";

const ITEM_ID = "0b6a3c1e-7d8f-4a52-9c3e-1f2a3b4c5d6e";

const option = {
  item_id: ITEM_ID,
  sku: "SHR-10",
  name: "Shrink 10",
  item_type: "RM" as const,
  unit: { id: 1, name: "PCS" },
  units: [
    { unit_id: 1, name: "PCS", ratio: { n: "1", d: "1" } },
    { unit_id: 2, name: "ROLL", ratio: { n: "500", d: "1" } },
  ],
  master_price: 250,
  master_currency: "IDR" as const,
};

describe("item options query (api.md → New endpoint)", () => {
  test("requires supplier_slug", () => {
    expect(QueryPurchaseOrderItemOptionsSchema.safeParse({}).success).toBe(false);
  });

  test("defaults take to 50 and reads query strings", () => {
    expect(QueryPurchaseOrderItemOptionsSchema.parse({ supplier_slug: "sup-a" })).toEqual({ supplier_slug: "sup-a", take: 50 });
    expect(QueryPurchaseOrderItemOptionsSchema.parse({ supplier_slug: "sup-a", search: " shr ", take: "10" }))
      .toEqual({ supplier_slug: "sup-a", search: "shr", take: 10 });
  });

  test("refuses take outside 1–50", () => {
    expect(QueryPurchaseOrderItemOptionsSchema.safeParse({ supplier_slug: "sup-a", take: "0" }).success).toBe(false);
    expect(QueryPurchaseOrderItemOptionsSchema.safeParse({ supplier_slug: "sup-a", take: "51" }).success).toBe(false);
  });
});

describe("item options response", () => {
  test("parses an item with its unit list and master price", () => {
    expect(ResponsePurchaseOrderItemOptionsSchema.parse({ items: [option] })).toEqual({ items: [option] });
  });

  test("allows an item without a master price", () => {
    expect(ResponsePurchaseOrderItemOptionsSchema.safeParse({
      items: [{ ...option, master_price: null, master_currency: null }],
    }).success).toBe(true);
  });

  test("refuses a ratio that is not a positive whole number text", () => {
    const withRatio = (ratio: object) => ({ items: [{ ...option, units: [{ unit_id: 2, name: "ROLL", ratio }] }] });
    expect(ResponsePurchaseOrderItemOptionsSchema.safeParse(withRatio({ n: "0", d: "1" })).success).toBe(false);
    expect(ResponsePurchaseOrderItemOptionsSchema.safeParse(withRatio({ n: "1.5", d: "1" })).success).toBe(false);
    expect(ResponsePurchaseOrderItemOptionsSchema.safeParse(withRatio({ n: 500, d: 1 })).success).toBe(false);
  });

  test("refuses an unknown item type", () => {
    expect(ResponsePurchaseOrderItemOptionsSchema.safeParse({ items: [{ ...option, item_type: "WIP" }] }).success).toBe(false);
  });
});

describe("item reference primitives", () => {
  test("item, unit, and ratio references parse their wire shape", () => {
    expect(PurchaseItemRefSchema.parse({ id: ITEM_ID, sku: "SHR-10", name: "Shrink 10", type: "FG" }).type).toBe("FG");
    expect(PurchaseUnitRefSchema.safeParse({ id: 0, name: "PCS" }).success).toBe(false);
    expect(PurchaseRatioTextSchema.parse({ n: "100", d: "3" })).toEqual({ n: "100", d: "3" });
  });

  test("the item reference needs a UUID id", () => {
    expect(PurchaseItemRefSchema.safeParse({ id: "shr-10", sku: "SHR-10", name: "Shrink 10", type: "RM" }).success).toBe(false);
  });
});
