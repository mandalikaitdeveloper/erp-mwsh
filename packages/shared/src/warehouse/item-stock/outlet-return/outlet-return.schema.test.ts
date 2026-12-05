import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_OUTLET_RETURN_MAX_BODY_BYTES,
  ITEM_STOCK_OUTLET_RETURN_MAX_LINES,
  ParamItemStockOutletReturnSchema,
  QueryItemStockOutletReturnOutletOptionSchema,
  QueryItemStockOutletReturnSchema,
  RequestItemStockOutletReturnReverseSchema,
  RequestItemStockOutletReturnSchema,
  ResponseItemStockOutletReturnListSchema,
  ResponseItemStockOutletReturnSchema,
} from "./outlet-return.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";
const ITEM_2 = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a12";
const create = {
  location_slug: "gudang-a",
  outlet_slug: "outlet-x",
  occurred_on: "2026-12-01",
  reason: "Retur outlet",
  lines: [{ item_id: ITEM, qty: 3 }],
  idempotency_key: KEY,
};

describe("constants", () => {
  test("body limit 64 KB and 100 lines", () => {
    expect(ITEM_STOCK_OUTLET_RETURN_MAX_BODY_BYTES).toBe(64 * 1024);
    expect(ITEM_STOCK_OUTLET_RETURN_MAX_LINES).toBe(100);
  });
});

describe("create body", () => {
  test("a valid body with one line parses", () => {
    expect(RequestItemStockOutletReturnSchema.safeParse(create).success).toBe(true);
  });
  test("lines: empty is refused, 100 lines are accepted, 101 lines are refused", () => {
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [] }).success).toBe(false);
    const lines100 = Array.from({ length: 100 }, (_, i) => ({ item_id: `item-${i}`, qty: 1 }));
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: lines100 }).success).toBe(true);
    const lines101 = Array.from({ length: 101 }, (_, i) => ({ item_id: `item-${i}`, qty: 1 }));
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: lines101 }).success).toBe(false);
  });
  test("a duplicate item_id is refused on the second line", () => {
    const result = RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM, qty: 2 }] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["lines", 1, "item_id"]);
      expect(result.error.issues[0]?.message).toBe("Barang tidak boleh ganda");
    }
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM_2, qty: 2 }] }).success).toBe(true);
  });
  test("qty is a whole number above 0: 0 and 1.5 are refused, 1 is accepted", () => {
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 0 }] }).success).toBe(false);
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1.5 }] }).success).toBe(false);
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1 }] }).success).toBe(true);
  });
  test("an unknown key is refused on the body and on a line", () => {
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, stock_condition: "RETURN" }).success).toBe(false);
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1, unit_price: 5 }] }).success).toBe(false);
  });
  test("outlet_slug is required and reason is required", () => {
    const { outlet_slug: _o, ...withoutOutlet } = create;
    expect(RequestItemStockOutletReturnSchema.safeParse(withoutOutlet).success).toBe(false);
    expect(RequestItemStockOutletReturnSchema.safeParse({ ...create, reason: " " }).success).toBe(false);
  });
});

describe("reverse body", () => {
  const reverse = { expected_version: 1, reason: "Salah input", idempotency_key: KEY };
  test("strict body with a required reason and no date", () => {
    expect(RequestItemStockOutletReturnReverseSchema.safeParse(reverse).success).toBe(true);
    expect(RequestItemStockOutletReturnReverseSchema.safeParse({ ...reverse, occurred_on: "2026-12-01" }).success).toBe(false);
    expect(RequestItemStockOutletReturnReverseSchema.safeParse({ ...reverse, reason: " " }).success).toBe(false);
    expect(RequestItemStockOutletReturnReverseSchema.safeParse({ ...reverse, expected_version: 0 }).success).toBe(false);
  });
  test("param slug and outlet option query", () => {
    expect(ParamItemStockOutletReturnSchema.parse({ slug: " d " })).toEqual({ slug: "d" });
    expect(ParamItemStockOutletReturnSchema.safeParse({ slug: "" }).success).toBe(false);
    expect(QueryItemStockOutletReturnOutletOptionSchema.safeParse({ location_slug: "gudang-a" }).success).toBe(true);
    expect(QueryItemStockOutletReturnOutletOptionSchema.safeParse({}).success).toBe(false);
  });
});

describe("list query", () => {
  test("defaults and search", () => {
    expect(QueryItemStockOutletReturnSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryItemStockOutletReturnSchema.parse({ search: " rtn ", page: "2", take: "50" })).toEqual({ search: "rtn", page: 2, take: 50 });
  });
  test("ADR 0026: take 1 to 500 is accepted and 501 is refused; search above 100 is refused", () => {
    expect(QueryItemStockOutletReturnSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockOutletReturnSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockOutletReturnSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });
});

describe("response", () => {
  const line = { item_id: ITEM, qty: 3, return_before: 0, return_after: 3 };
  const listItem = {
    slug: "rtn-202612-00001", document_number: "RTN-202612-00001", status: "POSTED", version: 1,
    location: { slug: "gudang-a", name: "Gudang A" },
    outlet: { slug: "outlet-x", code: "OX", name: "Outlet X" },
    line_count: 1, total_qty: 3, occurred_on: "2026-12-01", reason: "Retur outlet", notes: null, created_by: "a@b.c",
  };
  test("the list item has no posting fields", () => {
    expect(ResponseItemStockOutletReturnListSchema.parse({ items: [listItem], total: 1, page: 1, take: 25 }).total).toBe(1);
    expect(ResponseItemStockOutletReturnListSchema.safeParse({ items: [{ ...listItem, created_at: "2026-12-02T01:00:00.000Z" }], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
  test("the document has posting and reversal fields and lines with return balances", () => {
    const document = {
      ...listItem,
      posted_at: "2026-12-02T01:00:00.000Z", reversed_at: null, reversed_by: null, reversal_reason: null,
      lines: [{ item: { id: ITEM, sku: "FR-AAA", name: "Fr Aaa" }, qty: line.qty, return_before: line.return_before, return_after: line.return_after }],
      attachments: [],
    };
    expect(ResponseItemStockOutletReturnSchema.parse({ document, replayed: false }).document.lines).toHaveLength(1);
    expect(ResponseItemStockOutletReturnSchema.safeParse({ document: { ...document, lines: [{ ...document.lines[0], unit_cost: 1 }] } }).success).toBe(false);
  });
});
