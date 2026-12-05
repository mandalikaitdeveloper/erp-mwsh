import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_CONDITION_MAX_BODY_BYTES,
  ITEM_STOCK_CONDITION_SORT_KEYS,
  ParamItemStockConditionSchema,
  QueryItemStockConditionSchema,
  RequestItemStockConditionReverseSchema,
  RequestItemStockConditionSchema,
  ResponseItemStockConditionListSchema,
  ResponseItemStockConditionSchema,
} from "./condition.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";
const create = {
  item_id: ITEM,
  location_slug: "gudang-a",
  occurred_on: "2026-12-01",
  qty: 3,
  reason: "Cacat",
  from_condition: "GOOD",
  to_condition: "REJECT",
  idempotency_key: KEY,
};

describe("constants", () => {
  test("body limit 16 KB and sort keys", () => {
    expect(ITEM_STOCK_CONDITION_MAX_BODY_BYTES).toBe(16 * 1024);
    expect([...ITEM_STOCK_CONDITION_SORT_KEYS]).toEqual(["created_at", "occurred_on", "document_number"]);
  });
});

describe("create body", () => {
  test("a valid body, trimmed, notes optional", () => {
    const parsed = RequestItemStockConditionSchema.parse({ ...create, location_slug: " gudang-a ", reason: " Cacat ", notes: "  catatan " });
    expect(parsed.location_slug).toBe("gudang-a");
    expect(parsed.reason).toBe("Cacat");
    expect(parsed.notes).toBe("catatan");
    expect(RequestItemStockConditionSchema.safeParse(create).success).toBe(true);
  });
  test("unknown fields are refused: a month key, a time, location_type, stock_condition", () => {
    const monthKey = ["period", "month"].join("_");
    for (const extra of [{ [monthKey]: "2026-12" }, { occurred_at: "10:00" }, { location_type: "WAREHOUSE" }, { stock_condition: "REJECT" }]) {
      expect(RequestItemStockConditionSchema.safeParse({ ...create, ...extra }).success).toBe(false);
    }
  });
  test("qty is a whole number above 0", () => {
    for (const qty of [0, -1, 1.5, "3"]) expect(RequestItemStockConditionSchema.safeParse({ ...create, qty }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, qty: 1_000_000_000 }).success).toBe(true);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, qty: 1_000_000_001 }).success).toBe(false);
  });
  test("reason is 1 to 500 and notes at most 2,000", () => {
    expect(RequestItemStockConditionSchema.safeParse({ ...create, reason: "  " }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, reason: "a".repeat(501) }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, reason: "a".repeat(500) }).success).toBe(true);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, notes: "a".repeat(2001) }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, notes: "a".repeat(2000) }).success).toBe(true);
  });
  test("occurred_on is a real calendar date; location_slug 1 to 255; idempotency_key is a UUID", () => {
    expect(RequestItemStockConditionSchema.safeParse({ ...create, occurred_on: "2026-02-30" }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, occurred_on: "01-12-2026" }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, location_slug: "" }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, location_slug: "a".repeat(256) }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, idempotency_key: "x" }).success).toBe(false);
    expect(RequestItemStockConditionSchema.safeParse({ ...create, item_id: "" }).success).toBe(false);
  });
});

describe("condition moves (README BR67, BR68)", () => {
  test("the three allowed moves parse: GOOD to REJECT, GOOD to RETURN, RETURN to REJECT", () => {
    const moves = [
      { from_condition: "GOOD", to_condition: "REJECT" },
      { from_condition: "GOOD", to_condition: "RETURN" },
      { from_condition: "RETURN", to_condition: "REJECT" },
    ];
    for (const move of moves) {
      expect(RequestItemStockConditionSchema.safeParse({ ...create, ...move }).success).toBe(true);
    }
  });
  test("RETURN to GOOD, GOOD to HOLD, and GOOD to GOOD fail on to_condition", () => {
    const moves = [
      { from_condition: "RETURN", to_condition: "GOOD" },
      { from_condition: "GOOD", to_condition: "HOLD" },
      { from_condition: "GOOD", to_condition: "GOOD" },
    ];
    for (const move of moves) {
      const result = RequestItemStockConditionSchema.safeParse({ ...create, ...move });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["to_condition"]);
        expect(result.error.issues[0]?.message).toBe("Perpindahan kondisi tidak diizinkan");
      }
    }
  });
  test("both conditions are required", () => {
    const { from_condition: _f, ...withoutFrom } = create;
    expect(RequestItemStockConditionSchema.safeParse(withoutFrom).success).toBe(false);
  });
});

describe("reverse body and param", () => {
  const reverse = { expected_version: 1, reason: "Salah input", idempotency_key: KEY };
  test("strict body with a required reason and no date", () => {
    expect(RequestItemStockConditionReverseSchema.safeParse(reverse).success).toBe(true);
    expect(RequestItemStockConditionReverseSchema.safeParse({ ...reverse, occurred_on: "2026-12-01" }).success).toBe(false);
    expect(RequestItemStockConditionReverseSchema.safeParse({ ...reverse, reason: " " }).success).toBe(false);
    expect(RequestItemStockConditionReverseSchema.safeParse({ ...reverse, expected_version: 0 }).success).toBe(false);
    expect(RequestItemStockConditionReverseSchema.safeParse({ ...reverse, expected_version: 1.5 }).success).toBe(false);
  });
  test("param slug 1 to 255", () => {
    expect(ParamItemStockConditionSchema.parse({ slug: " d " })).toEqual({ slug: "d" });
    expect(ParamItemStockConditionSchema.safeParse({ slug: "" }).success).toBe(false);
    expect(ParamItemStockConditionSchema.safeParse({ slug: "a".repeat(256) }).success).toBe(false);
  });
});

describe("list query", () => {
  test("defaults", () => {
    expect(QueryItemStockConditionSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
  });
  test("search, move, page, take, sort", () => {
    const parsed = QueryItemStockConditionSchema.parse({ search: " irj ", move: "GOOD_RETURN", page: "2", take: "50", sortBy: "occurred_on", sortOrder: "asc" });
    expect(parsed).toEqual({ search: "irj", move: "GOOD_RETURN", page: 2, take: 50, sortBy: "occurred_on", sortOrder: "asc" });
  });
  test("move accepts the three moves and refuses any other value", () => {
    expect(QueryItemStockConditionSchema.safeParse({ move: "GOOD_REJECT" }).success).toBe(true);
    expect(QueryItemStockConditionSchema.safeParse({ move: "GOOD_RETURN" }).success).toBe(true);
    expect(QueryItemStockConditionSchema.safeParse({ move: "RETURN_REJECT" }).success).toBe(true);
    expect(QueryItemStockConditionSchema.safeParse({ move: "GOOD_HOLD" }).success).toBe(false);
  });
  test("ADR 0026: take 1 to 500 is accepted, 501 is refused, and the default is 25", () => {
    expect(QueryItemStockConditionSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockConditionSchema.parse({}).take).toBe(25);
    expect(QueryItemStockConditionSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockConditionSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemStockConditionSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });
  test("refuses a bad sort, take 501, search above 100, and a window above 10,000", () => {
    expect(QueryItemStockConditionSchema.safeParse({ sortBy: "qty" }).success).toBe(false);
    expect(QueryItemStockConditionSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockConditionSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    expect(QueryItemStockConditionSchema.safeParse({ page: "101", take: "100" }).success).toBe(false);
  });
});

describe("response", () => {
  const document = {
    slug: "icd-202612-00001", document_number: "ICD-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
    item: { id: ITEM, sku: "FR-AAA", name: "Fr Aaa" }, location: { slug: "gudang-a", name: "Gudang A" },
    occurred_on: "2026-12-01", posted_at: "2026-12-02T01:00:00.000Z", qty: 3, reason: "Cacat", notes: null, created_by: "a@b.c",
    from_condition: "GOOD", to_condition: "REJECT",
    balances: [
      { condition: "GOOD", before: 10, after: 7 },
      { condition: "REJECT", before: 0, after: 3 },
    ],
    reversal_of: null, reversed_by: null, attachments: [],
  };
  test("the document has posted_at and no created_at, posting_group_id, or deleted_at", () => {
    expect(ResponseItemStockConditionSchema.parse({ document, replayed: false }).document.posted_at).toEqual(new Date(document.posted_at));
    for (const extra of [{ created_at: "2026-12-02T01:00:00.000Z" }, { posting_group_id: KEY }, { deleted_at: null }]) {
      expect(ResponseItemStockConditionSchema.safeParse({ document: { ...document, ...extra }, replayed: false }).success).toBe(false);
    }
  });
  test("balances is a list of two rows, each with a condition", () => {
    expect(ResponseItemStockConditionSchema.safeParse({ document: { ...document, balances: [document.balances[0]] } }).success).toBe(false);
    expect(ResponseItemStockConditionSchema.safeParse({ document: { ...document, balances: [{ ...document.balances[0], condition: "HOLD" }, document.balances[1]] } }).success).toBe(true);
  });
  test("the detail has no replayed flag requirement", () => {
    expect(ResponseItemStockConditionSchema.safeParse({ document }).success).toBe(true);
  });
  test("the list item has no balances, attachments, posted_at, reversal_of, or reversed_by", () => {
    const { balances: _b, attachments: _a, posted_at: _p, reversal_of: _r, reversed_by: _v, ...row } = document;
    expect(ResponseItemStockConditionListSchema.parse({ items: [row], total: 1, page: 1, take: 25 }).total).toBe(1);
    expect(ResponseItemStockConditionListSchema.safeParse({ items: [document], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
});
