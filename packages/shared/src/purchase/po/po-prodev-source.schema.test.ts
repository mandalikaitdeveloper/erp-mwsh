import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseOrderProdevSourceSchema,
  ResponsePurchaseOrderProdevSourceSchema,
} from "./po-prodev-source.schema.ts";
import { ResponsePurchaseOrderSchema } from "./po.schema.ts";

const projectionId = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

describe("prodev-sources query", () => {
  test("splits a comma-separated list into trimmed slugs", () => {
    expect(QueryPurchaseOrderProdevSourceSchema.parse({ po_item_slugs: "a, b ,c" }).po_item_slugs).toEqual(["a", "b", "c"]);
    expect(QueryPurchaseOrderProdevSourceSchema.parse({ po_item_slugs: "only-one" }).po_item_slugs).toEqual(["only-one"]);
  });

  test("accepts exactly 100 slugs and rejects 101", () => {
    const list = (count: number) => Array.from({ length: count }, (_, index) => `s${index}`).join(",");
    expect(QueryPurchaseOrderProdevSourceSchema.safeParse({ po_item_slugs: list(100) }).success).toBe(true);
    expect(QueryPurchaseOrderProdevSourceSchema.safeParse({ po_item_slugs: list(101) }).success).toBe(false);
  });

  test("rejects missing, empty, blank-segment, and over-long input", () => {
    for (const po_item_slugs of [undefined, "", "   ", "a,,b", "a,", ",a", "x".repeat(256), "a".repeat(30_000)]) {
      expect(QueryPurchaseOrderProdevSourceSchema.safeParse({ po_item_slugs }).success).toBe(false);
    }
  });

  test("rejects a non-string value and unknown keys", () => {
    expect(QueryPurchaseOrderProdevSourceSchema.safeParse({ po_item_slugs: ["a"] }).success).toBe(false);
    expect(QueryPurchaseOrderProdevSourceSchema.safeParse({ po_item_slugs: "a", extra: "1" }).success).toBe(false);
  });
});

describe("prodev-sources response", () => {
  const item = {
    po_item_slug: "line-1",
    projections: [{ projection_id: projectionId, name: "Aurora", finished: false }],
  };

  test("accepts lines with and without Prodev allocations", () => {
    expect(ResponsePurchaseOrderProdevSourceSchema.parse({ items: [item, { po_item_slug: "line-2", projections: [] }] }).items).toHaveLength(2);
    expect(ResponsePurchaseOrderProdevSourceSchema.parse({ items: [] }).items).toEqual([]);
  });

  test("rejects a missing flag and extra keys", () => {
    expect(ResponsePurchaseOrderProdevSourceSchema.safeParse({ items: [{ ...item, projections: [{ projection_id: projectionId, name: "Aurora" }] }] }).success).toBe(false);
    expect(ResponsePurchaseOrderProdevSourceSchema.safeParse({ items: [item], extra: 1 }).success).toBe(false);
  });
});

describe("L034: the strict PO item schema does not change", () => {
  test("the PO response schema still rejects an unknown key on a line (strict stays strict)", () => {
    const itemSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
    expect(itemSchema.def.catchall).toBeDefined();
    expect("prodev_projections" in itemSchema.shape).toBe(false);
    expect("prodev" in itemSchema.shape).toBe(false);
  });
});
