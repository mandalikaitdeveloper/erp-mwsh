import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_REJECT_MAX_BODY_BYTES,
  ITEM_STOCK_REJECT_SORT_KEYS,
  ParamItemStockRejectSchema,
  QueryItemStockRejectSchema,
  RequestItemStockRejectSchema,
  RequestItemStockRejectReverseSchema,
  ResponseItemStockRejectListSchema,
  ResponseItemStockRejectSchema,
} from "./reject.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";
const create = { item_id: ITEM, location_slug: "gudang-a", occurred_on: "2026-12-01", qty: 3, reason: "Cacat", idempotency_key: KEY };

describe("constants", () => {
  test("body limit 16 KB and sort keys", () => {
    expect(ITEM_STOCK_REJECT_MAX_BODY_BYTES).toBe(16 * 1024);
    expect([...ITEM_STOCK_REJECT_SORT_KEYS]).toEqual(["created_at", "occurred_on", "document_number"]);
  });
});

describe("create body", () => {
  test("a valid body, trimmed, notes optional", () => {
    const parsed = RequestItemStockRejectSchema.parse({ ...create, location_slug: " gudang-a ", reason: " Cacat ", notes: "  catatan " });
    expect(parsed.location_slug).toBe("gudang-a");
    expect(parsed.reason).toBe("Cacat");
    expect(parsed.notes).toBe("catatan");
    expect(RequestItemStockRejectSchema.safeParse(create).success).toBe(true);
  });
  test("unknown fields are refused: a month key, a time, location_type, stock_condition", () => {
    const monthKey = ["period", "month"].join("_");
    for (const extra of [{ [monthKey]: "2026-12" },{ occurred_at: "10:00" }, { location_type: "WAREHOUSE" }, { stock_condition: "REJECT" }]) {
      expect(RequestItemStockRejectSchema.safeParse({ ...create, ...extra }).success).toBe(false);
    }
  });
  test("qty is a whole number above 0", () => {
    for (const qty of [0, -1, 1.5, "3"]) expect(RequestItemStockRejectSchema.safeParse({ ...create, qty }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, qty: 1_000_000_000 }).success).toBe(true);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, qty: 1_000_000_001 }).success).toBe(false);
  });
  test("reason is 1 to 500 and notes at most 2,000", () => {
    expect(RequestItemStockRejectSchema.safeParse({ ...create, reason: "  " }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, reason: "a".repeat(501) }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, reason: "a".repeat(500) }).success).toBe(true);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, notes: "a".repeat(2001) }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, notes: "a".repeat(2000) }).success).toBe(true);
  });
  test("occurred_on is a real calendar date; location_slug 1 to 255; idempotency_key is a UUID", () => {
    expect(RequestItemStockRejectSchema.safeParse({ ...create, occurred_on: "2026-02-30" }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, occurred_on: "01-12-2026" }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, location_slug: "" }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, location_slug: "a".repeat(256) }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, idempotency_key: "x" }).success).toBe(false);
    expect(RequestItemStockRejectSchema.safeParse({ ...create, item_id: "" }).success).toBe(false);
  });
});

describe("reverse body and param", () => {
  const reverse = { expected_version: 1, reason: "Salah input", idempotency_key: KEY };
  test("strict body with a required reason and no date", () => {
    expect(RequestItemStockRejectReverseSchema.safeParse(reverse).success).toBe(true);
    expect(RequestItemStockRejectReverseSchema.safeParse({ ...reverse, occurred_on: "2026-12-01" }).success).toBe(false);
    expect(RequestItemStockRejectReverseSchema.safeParse({ ...reverse, reason: " " }).success).toBe(false);
    expect(RequestItemStockRejectReverseSchema.safeParse({ ...reverse, expected_version: 0 }).success).toBe(false);
    expect(RequestItemStockRejectReverseSchema.safeParse({ ...reverse, expected_version: 1.5 }).success).toBe(false);
  });
  test("param slug 1 to 255", () => {
    expect(ParamItemStockRejectSchema.parse({ slug: " d " })).toEqual({ slug: "d" });
    expect(ParamItemStockRejectSchema.safeParse({ slug: "" }).success).toBe(false);
    expect(ParamItemStockRejectSchema.safeParse({ slug: "a".repeat(256) }).success).toBe(false);
  });
});

describe("list query", () => {
  test("defaults", () => {
    expect(QueryItemStockRejectSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
  });
  test("search, page, take, sort", () => {
    const parsed = QueryItemStockRejectSchema.parse({ search: " irj ", page: "2", take: "50", sortBy: "occurred_on", sortOrder: "asc" });
    expect(parsed).toEqual({ search: "irj", page: 2, take: 50, sortBy: "occurred_on", sortOrder: "asc" });
  });
  test("ADR 0026: take 1 to 500 is accepted, 501 is refused, and the default is 25", () => {
    expect(QueryItemStockRejectSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockRejectSchema.parse({}).take).toBe(25);
    expect(QueryItemStockRejectSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockRejectSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemStockRejectSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });
  test("refuses a bad sort, take 501, search above 100, and a window above 10,000", () => {
    expect(QueryItemStockRejectSchema.safeParse({ sortBy: "qty" }).success).toBe(false);
    expect(QueryItemStockRejectSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockRejectSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    expect(QueryItemStockRejectSchema.safeParse({ page: "101", take: "100" }).success).toBe(false);
  });
});

describe("response", () => {
  const document = {
    slug: "irj-202612-00001", document_number: "IRJ-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
    item: { id: ITEM, sku: "FR-AAA", name: "Fr Aaa" }, location: { slug: "gudang-a", name: "Gudang A" },
    occurred_on: "2026-12-01", posted_at: "2026-12-02T01:00:00.000Z", qty: 3, reason: "Cacat", notes: null, created_by: "a@b.c",
    balances: { good: { before: 10, after: 7 }, reject: { before: 0, after: 3 } },
    reversal_of: null, reversed_by: null, attachments: [],
  };
  test("the document has posted_at and no created_at, posting_group_id, or deleted_at", () => {
    expect(ResponseItemStockRejectSchema.parse({ document, replayed: false }).document.posted_at).toEqual(new Date(document.posted_at));
    for (const extra of [{ created_at: "2026-12-02T01:00:00.000Z" }, { posting_group_id: KEY }, { deleted_at: null }]) {
      expect(ResponseItemStockRejectSchema.safeParse({ document: { ...document, ...extra }, replayed: false }).success).toBe(false);
    }
  });
  test("the detail has no replayed flag requirement", () => {
    expect(ResponseItemStockRejectSchema.safeParse({ document }).success).toBe(true);
  });
  test("the list item has no balances, attachments, posted_at, reversal_of, or reversed_by", () => {
    const { balances: _b, attachments: _a, posted_at: _p, reversal_of: _r, reversed_by: _v, ...row } = document;
    expect(ResponseItemStockRejectListSchema.parse({ items: [row], total: 1, page: 1, take: 25 }).total).toBe(1);
    expect(ResponseItemStockRejectListSchema.safeParse({ items: [document], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
});
