import { describe, expect, test } from "bun:test";
import { MAX_LIST_WINDOW } from "../../lib/boundary.ts";
import {
  QueryItemIssuanceEntrySchema, QueryItemIssuanceItemsSchema, QueryItemIssuanceRekapSchema, QueryItemIssuanceSchema,
  RequestItemIssuanceLockSchema, RequestSaveItemIssuanceFgSchema, RequestSaveItemIssuanceRmSchema,
  ResponseItemIssuanceEntryFgSchema, ResponseItemIssuanceEntryRmSchema, ResponseItemIssuanceItemSchema,
  ResponseItemIssuanceLockSchema, ResponseItemIssuanceRekapSchema, ResponseItemIssuanceSchema,
  ResponseSaveItemIssuanceFgSchema, ResponseSaveItemIssuanceRmSchema,
} from "./issuance.schema.ts";

const itemId = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const save = (qty: number, extra: object = {}) => ({
  item_id: itemId, year: 2026, month: 10, channels: [{ channel_code: "SHOPEE", qty }], ...extra,
});

describe("AC7: save body quantity rules (BR5)", () => {
  test("FG takes a whole number, 0 or more", () => {
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(7)).success).toBe(true);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(0)).success).toBe(true);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1.5)).success).toBe(false);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(-1)).success).toBe(false);
  });
  test("RM takes at most 2 decimals", () => {
    expect(RequestSaveItemIssuanceRmSchema.safeParse(save(1.25)).success).toBe(true);
    expect(RequestSaveItemIssuanceRmSchema.safeParse(save(1.255)).success).toBe(false);
    expect(RequestSaveItemIssuanceRmSchema.safeParse(save(-0.01)).success).toBe(false);
  });
  test("a quantity above the column limit is refused", () => {
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(2_147_483_648)).success).toBe(false);
    expect(RequestSaveItemIssuanceRmSchema.safeParse(save(1e16)).success).toBe(false);
  });
});

describe("save body shape", () => {
  test("takes item_id, not a slug, and refuses unknown fields", () => {
    expect(RequestSaveItemIssuanceFgSchema.safeParse({ ...save(1), fg_slug: "x" }).success).toBe(false);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { item_id: "not-a-uuid" })).success).toBe(false);
  });
  test("period limits and 1-100 channels", () => {
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { year: 2019 })).success).toBe(false);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { month: 13 })).success).toBe(false);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { channels: [] })).success).toBe(false);
    const many = Array.from({ length: 101 }, (_, i) => ({ channel_code: `C${i}`, qty: 1 }));
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { channels: many })).success).toBe(false);
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { channels: many.slice(0, 100) })).success).toBe(true);
  });
  test("a duplicate channel passes the schema; the service answers 400 DUPLICATE_CHANNEL_IN_BULK", () => {
    const channels = [{ channel_code: "A", qty: 1 }, { channel_code: "A", qty: 2 }];
    expect(RequestSaveItemIssuanceFgSchema.safeParse(save(1, { channels })).success).toBe(true);
  });
});

describe("list query", () => {
  test("defaults and number strings (zQueryNumber)", () => {
    expect(QueryItemIssuanceSchema.parse({})).toMatchObject({ page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });
    expect(QueryItemIssuanceSchema.parse({ start_year: "2026", start_month: "4", end_year: "2026", end_month: "10", take: "50" }))
      .toMatchObject({ start_year: 2026, start_month: 4, end_year: 2026, end_month: 10, take: 50 });
  });
  test("BR2: the list and the rekap take 1 to 500; 501 is refused", () => {
    expect(QueryItemIssuanceSchema.parse({ take: "500" })).toMatchObject({ take: 500 });
    expect(QueryItemIssuanceSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemIssuanceRekapSchema.parse({ year: "2026", month: "10", take: "500" })).toMatchObject({ take: 500 });
    expect(QueryItemIssuanceRekapSchema.safeParse({ year: "2026", month: "10", take: "501" }).success).toBe(false);
    expect(QueryItemIssuanceRekapSchema.safeParse({ year: "2026", month: "10", take: "0" }).success).toBe(false);
  });
  test("period limits, sort keys, and take 1 or more", () => {
    expect(QueryItemIssuanceSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemIssuanceSchema.safeParse({ start_year: "2019" }).success).toBe(false);
    expect(QueryItemIssuanceSchema.safeParse({ end_month: "13" }).success).toBe(false);
    expect(QueryItemIssuanceSchema.safeParse({ sortBy: "updated_at" }).success).toBe(true);
    expect(QueryItemIssuanceSchema.safeParse({ sortBy: "fg_code" }).success).toBe(false);
  });
  test("start must not follow end when all four fields are present", () => {
    expect(QueryItemIssuanceSchema.safeParse({ start_year: 2026, start_month: 10, end_year: 2026, end_month: 9 }).success).toBe(false);
    expect(QueryItemIssuanceSchema.safeParse({ start_year: 2026, start_month: 10, end_year: 2026, end_month: 10 }).success).toBe(true);
  });
  test("list window (ADR 0013, BR20)", () => {
    expect(QueryItemIssuanceSchema.safeParse({ page: String(MAX_LIST_WINDOW / 25), take: "25" }).success).toBe(true);
    expect(QueryItemIssuanceSchema.safeParse({ page: String(MAX_LIST_WINDOW / 25 + 1), take: "25" }).success).toBe(false);
  });
  test("search holds at most 100 characters and is trimmed (S22, BR12)", () => {
    expect(QueryItemIssuanceSchema.parse({ search: "  GOR  " }).search).toBe("GOR");
    expect(QueryItemIssuanceSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });
});

describe("rekap query", () => {
  test("year and month are required", () => {
    expect(QueryItemIssuanceRekapSchema.safeParse({}).success).toBe(false);
    expect(QueryItemIssuanceRekapSchema.parse({ year: "2026", month: "10" })).toMatchObject({ year: 2026, month: 10, page: 1, take: 25 });
  });
  test("sort keys and window", () => {
    expect(QueryItemIssuanceRekapSchema.safeParse({ year: 2026, month: 10, sortBy: "updated_at" }).success).toBe(false);
    expect(QueryItemIssuanceRekapSchema.safeParse({ year: 2026, month: 10, page: "401", take: "25" }).success).toBe(false);
  });
});

describe("entry and items queries", () => {
  test("entry takes item_id, year, month", () => {
    expect(QueryItemIssuanceEntrySchema.parse({ item_id: itemId, year: "2026", month: "10" })).toMatchObject({ year: 2026, month: 10 });
    expect(QueryItemIssuanceEntrySchema.safeParse({ year: 2026, month: 10 }).success).toBe(false);
  });
  test("items lookup: take at most 50", () => {
    expect(QueryItemIssuanceItemsSchema.parse({})).toMatchObject({ take: 25 });
    expect(QueryItemIssuanceItemsSchema.safeParse({ take: "51" }).success).toBe(false);
    expect(QueryItemIssuanceItemsSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });
});

describe("lock body", () => {
  test("lock or unlock, all channels or one", () => {
    expect(RequestItemIssuanceLockSchema.safeParse({ item_id: itemId, year: 2026, month: 10, action: "lock" }).success).toBe(true);
    expect(RequestItemIssuanceLockSchema.safeParse({ item_id: itemId, year: 2026, month: 10, action: "unlock", channel_code: "ALL" }).success).toBe(true);
    expect(RequestItemIssuanceLockSchema.safeParse({ item_id: itemId, year: 2026, month: 10, action: "freeze" }).success).toBe(false);
  });
  test("response is { affected }", () => {
    expect(ResponseItemIssuanceLockSchema.safeParse({ affected: 2 }).success).toBe(true);
    expect(ResponseItemIssuanceLockSchema.safeParse({ affected: -1 }).success).toBe(false);
  });
});

describe("response bodies", () => {
  const row = {
    item_id: itemId, sku: "GOR-30", name: "Gor", unit: "Pcs", size: 30,
    period_qtys: [{ year: 2026, month: 10, qty: 5 }], channels: [{ code: "SHOPEE", name: "Shopee" }],
    total_qty: 5, locked_at: null, locked_by: null, updated_at: "2026-11-01T00:00:00.000Z",
  };
  test("list item: size is null for RM", () => {
    expect(ResponseItemIssuanceItemSchema.safeParse(row).success).toBe(true);
    expect(ResponseItemIssuanceItemSchema.safeParse({ ...row, size: null }).success).toBe(true);
    expect(ResponseItemIssuanceItemSchema.safeParse({ ...row, fg_slug: "x" }).success).toBe(false);
  });
  test("list page", () => {
    expect(ResponseItemIssuanceSchema.safeParse({ items: [row], total: 1, page: 1, take: 25 }).success).toBe(true);
  });
  test("rekap page", () => {
    const rekap = {
      item_id: itemId, sku: "GOR-30", name: "Gor", unit: "Pcs",
      channels: [{ channel_code: "SHOPEE", channel_name: "Shopee", qty: 3 }], total_qty: 3, locked_at: null, locked_by: null,
    };
    expect(ResponseItemIssuanceRekapSchema.safeParse({ items: [rekap], total: 1, page: 1, take: 25, year: 2026, month: 10 }).success).toBe(true);
    expect(ResponseItemIssuanceRekapSchema.safeParse({ items: [rekap], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
  const entry = (qty: number | null) => ({
    item_id: itemId, sku: "S", name: "N", year: 2026, month: 10,
    channels: [{ channel_code: "SHOPEE", channel_name: "Shopee", is_active: true, qty, locked_at: null }],
  });
  test("entry: qty is null when no record; FG whole, RM at most 2 decimals", () => {
    expect(ResponseItemIssuanceEntryFgSchema.safeParse(entry(null)).success).toBe(true);
    expect(ResponseItemIssuanceEntryFgSchema.safeParse(entry(1.5)).success).toBe(false);
    expect(ResponseItemIssuanceEntryRmSchema.safeParse(entry(1.25)).success).toBe(true);
    expect(ResponseItemIssuanceEntryRmSchema.safeParse(entry(1.255)).success).toBe(false);
  });
  test("save response: the entry plus updated", () => {
    expect(ResponseSaveItemIssuanceFgSchema.safeParse({ ...entry(7), updated: 1 }).success).toBe(true);
    expect(ResponseSaveItemIssuanceFgSchema.safeParse(entry(7)).success).toBe(false);
    expect(ResponseSaveItemIssuanceRmSchema.safeParse({ ...entry(1.25), updated: 0 }).success).toBe(true);
  });
});
