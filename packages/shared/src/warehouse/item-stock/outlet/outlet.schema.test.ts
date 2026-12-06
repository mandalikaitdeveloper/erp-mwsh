import { describe, expect, test } from "bun:test";
import { hasListWindow } from "../../../lib/boundary.ts";
import {
  ParamItemStockOutletCardSchema,
  ParamItemStockOutletConditionSchema,
  QueryItemStockOutletCardSchema,
  QueryItemStockOutletOptionSchema,
  QueryItemStockOutletReportSchema,
  QueryItemStockOutletSchema,
  RequestItemStockOutletAdjustSchema,
  RequestItemStockOutletConditionReverseSchema,
  RequestItemStockOutletConditionSchema,
  ResponseItemStockOutletCardSchema,
  ResponseItemStockOutletConditionSchema,
  ResponseItemStockOutletListSchema,
  ResponseItemStockOutletOptionSchema,
} from "./outlet.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";

describe("list query", () => {
  test("defaults: page 1, take 25; the outlet slug and search are optional", () => {
    const parsed = QueryItemStockOutletSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(parsed.outlet).toBeUndefined();
  });
  test("a blank search becomes undefined; take above 500 is refused; the list window gate holds", () => {
    expect(QueryItemStockOutletSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryItemStockOutletSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockOutletSchema.safeParse({ page: "101", take: "100" }).success).toBe(false);
    expect(hasListWindow(QueryItemStockOutletSchema)).toBe(true);
    expect(hasListWindow(QueryItemStockOutletCardSchema)).toBe(true);
  });
  test("the outlet filter is a slug", () => {
    expect(QueryItemStockOutletSchema.parse({ outlet: "outlet-x" }).outlet).toBe("outlet-x");
    expect(QueryItemStockOutletSchema.safeParse({ outlet: "" }).success).toBe(false);
  });
});

describe("list response", () => {
  const row = {
    outlet: { slug: "outlet-x", code: "OX", name: "Outlet X" },
    item: { id: ITEM, sku: "FG-1", name: "Item 1" },
    good_qty: 10,
    return_qty: 4,
    return_reserved_qty: 1,
    return_available_qty: 3,
    total_qty: 14,
  };
  test("a page of rows parses", () => {
    expect(ResponseItemStockOutletListSchema.safeParse({ items: [row], total: 1, page: 1, take: 25 }).success).toBe(true);
  });
  test("a negative quantity is refused", () => {
    expect(ResponseItemStockOutletListSchema.safeParse({ items: [{ ...row, good_qty: -1 }], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
});

describe("report query", () => {
  test("format is csv or print and is required", () => {
    expect(QueryItemStockOutletReportSchema.safeParse({ format: "csv" }).success).toBe(true);
    expect(QueryItemStockOutletReportSchema.safeParse({ format: "print", outlet: "outlet-x", search: "fg" }).success).toBe(true);
    expect(QueryItemStockOutletReportSchema.safeParse({}).success).toBe(false);
    expect(QueryItemStockOutletReportSchema.safeParse({ format: "xlsx" }).success).toBe(false);
  });
  test("a report never takes a page or a take", () => {
    expect(QueryItemStockOutletReportSchema.safeParse({ format: "csv", page: "2" }).success).toBe(false);
    expect(QueryItemStockOutletReportSchema.safeParse({ format: "csv", take: "10" }).success).toBe(false);
  });
});

describe("options", () => {
  test("take is 1 to 500 with a default", () => {
    expect(QueryItemStockOutletOptionSchema.parse({}).take).toBe(100);
    expect(QueryItemStockOutletOptionSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockOutletOptionSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockOutletOptionSchema.safeParse({ take: "0" }).success).toBe(false);
  });
  test("an option row has slug, code, and name", () => {
    expect(ResponseItemStockOutletOptionSchema.safeParse({ slug: "outlet-x", code: "OX", name: "Outlet X" }).success).toBe(true);
    expect(ResponseItemStockOutletOptionSchema.safeParse({ slug: "outlet-x", name: "Outlet X" }).success).toBe(false);
  });
});

describe("card query", () => {
  test("the outlet slug is required; GOOD is the default condition", () => {
    expect(QueryItemStockOutletCardSchema.safeParse({}).success).toBe(false);
    const parsed = QueryItemStockOutletCardSchema.parse({ outlet: "outlet-x" });
    expect(parsed.stock_condition).toBe("GOOD");
    expect(parsed.take).toBe(25);
  });
  test("only GOOD and RETURN are conditions of an outlet card", () => {
    expect(QueryItemStockOutletCardSchema.safeParse({ outlet: "o", stock_condition: "RETURN" }).success).toBe(true);
    expect(QueryItemStockOutletCardSchema.safeParse({ outlet: "o", stock_condition: "REJECT" }).success).toBe(false);
    expect(QueryItemStockOutletCardSchema.safeParse({ outlet: "o", stock_condition: "HOLD" }).success).toBe(false);
  });
  test("the month range rules of the Kartu Stok still apply", () => {
    expect(QueryItemStockOutletCardSchema.safeParse({ outlet: "o", period_month: "2026-03", period_month_to: "2026-01" }).success).toBe(false);
    expect(QueryItemStockOutletCardSchema.safeParse({ outlet: "o", period_month: "1999-12", period_month_to: "2000-01" }).success).toBe(false);
  });
  test("the item id is a guid", () => {
    expect(ParamItemStockOutletCardSchema.safeParse({ itemId: ITEM }).success).toBe(true);
    expect(ParamItemStockOutletCardSchema.safeParse({ itemId: "x" }).success).toBe(false);
  });
});

describe("adjust request", () => {
  const adjust = { item_id: ITEM, outlet_slug: "outlet-x", qty: 5, reason: "Selisih hitung", idempotency_key: KEY };
  test("a positive and a negative whole number parse", () => {
    expect(RequestItemStockOutletAdjustSchema.safeParse(adjust).success).toBe(true);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, qty: -5 }).success).toBe(true);
  });
  test("0, a fraction, and a number above the limit are refused", () => {
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, qty: 0 }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, qty: 1.5 }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, qty: 1_000_000_001 }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, qty: -1_000_000_001 }).success).toBe(false);
  });
  test("the reason and the idempotency key are required; an unknown key is refused", () => {
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, reason: "  " }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, idempotency_key: "x" }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, stock_condition: "RETURN" }).success).toBe(false);
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, mode: "IN" }).success).toBe(false);
  });
  test("the body has no notes: the strict object refuses them, as the Warehouse adjust does", () => {
    expect(RequestItemStockOutletAdjustSchema.safeParse({ ...adjust, notes: "catatan" }).success).toBe(false);
  });
});

describe("condition request (GOOD to RETURN)", () => {
  const body = { item_id: ITEM, outlet_slug: "outlet-x", occurred_on: "2026-12-01", qty: 3, reason: "Rusak di outlet", idempotency_key: KEY };
  test("a valid body parses; the body names no condition", () => {
    expect(RequestItemStockOutletConditionSchema.safeParse(body).success).toBe(true);
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, from_condition: "GOOD", to_condition: "RETURN" }).success).toBe(false);
  });
  test("qty is a whole number above 0", () => {
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, qty: 0 }).success).toBe(false);
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, qty: 1.5 }).success).toBe(false);
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, qty: -1 }).success).toBe(false);
  });
  test("occurred_on is a calendar date", () => {
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, occurred_on: "2026-02-30" }).success).toBe(false);
    expect(RequestItemStockOutletConditionSchema.safeParse({ ...body, occurred_on: "01-12-2026" }).success).toBe(false);
  });
  test("the schema stays a plain object that .extend() and .pick() can use (L397)", () => {
    const form = RequestItemStockOutletConditionSchema.pick({ item_id: true, qty: true });
    expect(form.safeParse({ item_id: ITEM, qty: 2 }).success).toBe(true);
    expect(Object.keys(RequestItemStockOutletConditionSchema.shape)).toContain("outlet_slug");
  });
});

describe("reverse request and document", () => {
  test("the reverse body has the version, the reason, and the key", () => {
    expect(RequestItemStockOutletConditionReverseSchema.safeParse({ expected_version: 1, reason: "Salah input", idempotency_key: KEY }).success).toBe(true);
    expect(RequestItemStockOutletConditionReverseSchema.safeParse({ expected_version: 0, reason: "x", idempotency_key: KEY }).success).toBe(false);
    expect(RequestItemStockOutletConditionReverseSchema.safeParse({ expected_version: 1, idempotency_key: KEY }).success).toBe(false);
  });
  test("the document param is a slug", () => {
    expect(ParamItemStockOutletConditionSchema.safeParse({ slug: "irj-0001" }).success).toBe(true);
    expect(ParamItemStockOutletConditionSchema.safeParse({ slug: "" }).success).toBe(false);
  });
  const document = {
    slug: "irj-0001",
    document_number: "IRJ-0001",
    status: "POSTED",
    operation: "RECLASSIFY",
    version: 1,
    item: { id: ITEM, sku: "FG-1", name: "Item 1" },
    outlet: { slug: "outlet-x", code: "OX", name: "Outlet X" },
    occurred_on: "2026-12-01",
    qty: 3,
    reason: "Rusak",
    notes: null,
    created_by: "a@b.c",
    from_condition: "GOOD",
    to_condition: "RETURN",
    posted_at: new Date().toISOString(),
    balances: [
      { condition: "GOOD", before: 10, after: 7 },
      { condition: "RETURN", before: 0, after: 3 },
    ],
    reversal_of: null,
    reversed_by: null,
  };
  test("a document response holds GOOD and RETURN before and after; replayed is optional", () => {
    expect(ResponseItemStockOutletConditionSchema.safeParse({ document }).success).toBe(true);
    expect(ResponseItemStockOutletConditionSchema.safeParse({ document, replayed: true }).success).toBe(true);
  });
  test("a document with one balance line is refused", () => {
    expect(ResponseItemStockOutletConditionSchema.safeParse({ document: { ...document, balances: [document.balances[0]] } }).success).toBe(false);
  });
});

describe("card response (S7g: sales_import is additive, L212)", () => {
  const movement = { id: 1, created_at: "2026-12-07T03:00:00.000Z", movement_type: "OUT", reason: "Impor penjualan", actor: "a@b.c", in_qty: 0, out_qty: 3, balance_qty: 7 };
  const card = {
    items: [movement],
    total: 1,
    page: 1,
    take: 25,
    item: { id: ITEM, sku: "FG-1", name: "Item 1" },
    locations: [{ slug: "outlet-x", name: "Outlet X" }],
    location: { slug: "outlet-x", name: "Outlet X" },
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 10, in_qty: 0, out_qty: 3, closing_qty: 7 },
  };
  const salesImport = { slug: "ipo-202612-00001", document_number: "IPO-202612-00001", sales_date: "2026-12-05" };
  test("a row without sales_import still parses: the lock is additive", () => {
    expect(ResponseItemStockOutletCardSchema.safeParse(card).success).toBe(true);
  });
  test("a row carries sales_import as an object or null", () => {
    expect(ResponseItemStockOutletCardSchema.safeParse({ ...card, items: [{ ...movement, sales_import: salesImport }] }).success).toBe(true);
    expect(ResponseItemStockOutletCardSchema.safeParse({ ...card, items: [{ ...movement, sales_import: null }] }).success).toBe(true);
  });
  test("sales_import refuses a bad date and an unknown field", () => {
    expect(ResponseItemStockOutletCardSchema.safeParse({ ...card, items: [{ ...movement, sales_import: { ...salesImport, sales_date: "05-12-2026" } }] }).success).toBe(false);
    expect(ResponseItemStockOutletCardSchema.safeParse({ ...card, items: [{ ...movement, sales_import: { ...salesImport, id: "x" } }] }).success).toBe(false);
  });
});
