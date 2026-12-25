import { describe, expect, test } from "bun:test";
import {
  RequestProdevWorkOrderDiscardSchema,
  RequestProdevWorkOrderUpsertSchema,
  ResponseProdevWorkOrderDiscardSchema,
  ResponseProdevWorkOrderUpsertSchema,
} from "./work-order.schema.ts";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";

describe("Work Order upsert request (BR18, S11)", () => {
  const row = { item_id: "00000000-0000-4000-8000-000000000001", month: 3, year: 2027, quantity: 80, expected_work_order_id: null, expected_version: null };
  const body = { idempotency_key: KEY, rows: [row] };
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ ...row, item_id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }));
  const ok = (value: unknown) => RequestProdevWorkOrderUpsertSchema.safeParse(value).success;

  test("quantity: 1,000,000,000 is the upper bound, as for a PO line (B2-R1-F2)", () => {
    expect(ok({ ...body, rows: [{ ...row, quantity: 1_000_000_000 }] })).toBe(true);
    expect(ok({ ...body, rows: [{ ...row, quantity: 1_000_000_000.01 }] })).toBe(false);
    expect(ok({ ...body, rows: [{ ...row, quantity: 1_000_000_001 }] })).toBe(false);
  });

  test("accepts a new row (both expected fields null) and a row that updates a Work Order", () => {
    expect(ok(body)).toBe(true);
    expect(ok({ ...body, rows: [{ ...row, expected_work_order_id: 7, expected_version: 2 }] })).toBe(true);
  });

  test("needs a UUID idempotency_key", () => {
    expect(ok({ rows: [row] })).toBe(false);
    expect(ok({ ...body, idempotency_key: "abc" })).toBe(false);
    expect(ok({ ...body, idempotency_key: KEY.toUpperCase() })).toBe(true);
  });

  test("every row names expected_work_order_id and expected_version (nullable, never missing)", () => {
    const { expected_work_order_id: _id, ...withoutId } = row;
    const { expected_version: _version, ...withoutVersion } = row;
    expect(ok({ ...body, rows: [withoutId] })).toBe(false);
    expect(ok({ ...body, rows: [withoutVersion] })).toBe(false);
  });

  test("the id and the version go together: both null or both set", () => {
    expect(ok({ ...body, rows: [{ ...row, expected_work_order_id: 7 }] })).toBe(false);
    expect(ok({ ...body, rows: [{ ...row, expected_version: 2 }] })).toBe(false);
    expect(ok({ ...body, rows: [{ ...row, expected_work_order_id: 0, expected_version: 1 }] })).toBe(false);
    expect(ok({ ...body, rows: [{ ...row, expected_work_order_id: 7, expected_version: 0 }] })).toBe(false);
  });

  test("1 to 100 rows", () => {
    expect(ok({ ...body, rows: [] })).toBe(false);
    expect(ok({ ...body, rows: rows(100) })).toBe(true);
    expect(ok({ ...body, rows: rows(101) })).toBe(false);
  });

  test("rejects a duplicate item and period, but allows one item in two months", () => {
    expect(ok({ ...body, rows: [row, row] })).toBe(false);
    expect(ok({ ...body, rows: [row, { ...row, month: 4 }] })).toBe(true);
  });

  test("quantity is positive with at most 2 decimals; month and year are bounded", () => {
    for (const patch of [{ quantity: 0 }, { quantity: -1 }, { quantity: 1.005 }, { quantity: "5" }, { month: 0 }, { month: 13 }, { year: 1999 }, { year: 2101 }, { item_id: "" }, { item_id: "rm-a" }]) {
      expect(ok({ ...body, rows: [{ ...row, ...patch }] })).toBe(false);
    }
    expect(ok({ ...body, rows: [{ ...row, quantity: 0.01 }] })).toBe(true);
  });

  test("is strict: the client cannot send status, created_by, or the Projection", () => {
    expect(ok({ ...body, status: "APPROVED" })).toBe(false);
    for (const extra of [{ status: "APPROVED" }, { created_by: "x" }, { prodev_projection_id: GROUP }]) {
      expect(ok({ ...body, rows: [{ ...row, ...extra }] })).toBe(false);
    }
  });
});

const GROUP = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

describe("Work Order upsert response", () => {
  const result = { item_id: "00000000-0000-4000-8000-000000000001", month: 3, year: 2027, work_order_id: 7, version: 2, status: "DRAFT", quantity: 80, action: "CREATED" };

  test("lists one result per row, in request order", () => {
    expect(ResponseProdevWorkOrderUpsertSchema.parse({ results: [result, { ...result, action: "UPDATED" }] }).results).toHaveLength(2);
  });

  test("a saved Work Order is DRAFT; action is CREATED or UPDATED", () => {
    expect(ResponseProdevWorkOrderUpsertSchema.safeParse({ results: [{ ...result, status: "APPROVED" }] }).success).toBe(false);
    expect(ResponseProdevWorkOrderUpsertSchema.safeParse({ results: [{ ...result, action: "DELETED" }] }).success).toBe(false);
    expect(ResponseProdevWorkOrderUpsertSchema.safeParse({ results: [{ ...result, quantity: "80" }] }).success).toBe(false);
  });
});

describe("Work Order discard request (BR20)", () => {
  const row = { work_order_id: 7, expected_version: 2 };
  const ok = (value: unknown) => RequestProdevWorkOrderDiscardSchema.safeParse(value).success;
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 }));

  test("each row carries work_order_id and expected_version", () => {
    expect(ok({ rows: [row] })).toBe(true);
    expect(ok({ rows: [{ work_order_id: 7 }] })).toBe(false);
    expect(ok({ rows: [{ expected_version: 2 }] })).toBe(false);
    expect(ok({ rows: [{ work_order_id: 0, expected_version: 1 }] })).toBe(false);
    expect(ok({ rows: [{ work_order_id: 7, expected_version: 0 }] })).toBe(false);
  });

  test("1 to 100 rows, no duplicate Work Order, strict", () => {
    expect(ok({ rows: [] })).toBe(false);
    expect(ok({ rows: rows(100) })).toBe(true);
    expect(ok({ rows: rows(101) })).toBe(false);
    expect(ok({ rows: [row, row] })).toBe(false);
    expect(ok({ rows: [row], extra: 1 })).toBe(false);
    expect(ok({ rows: [{ ...row, status: "DRAFT" }] })).toBe(false);
  });

  test("response reports the discarded Work Orders", () => {
    expect(ResponseProdevWorkOrderDiscardSchema.parse({ discarded_count: 1, work_order_ids: [7] }).discarded_count).toBe(1);
    expect(ResponseProdevWorkOrderDiscardSchema.safeParse({ discarded_count: -1, work_order_ids: [] }).success).toBe(false);
  });
});

describe("S9a work order contract on items (BR11)", () => {
  const ITEM = "00000000-0000-4000-8000-000000000001";
  test("rows name the item by id; a repeated item and period fails", () => {
    const row = { item_id: ITEM, month: 1, year: 2027, quantity: 50, expected_work_order_id: null, expected_version: null };
    const key = "00000000-0000-4000-8000-0000000000aa";
    expect(RequestProdevWorkOrderUpsertSchema.safeParse({ idempotency_key: key, rows: [row] }).success).toBe(true);
    expect(RequestProdevWorkOrderUpsertSchema.safeParse({ idempotency_key: key, rows: [row, row] }).success).toBe(false);
    expect(ResponseProdevWorkOrderUpsertSchema.safeParse({ results: [{ item_id: ITEM, month: 1, year: 2027, work_order_id: 1, version: 1, status: "DRAFT", quantity: 50, action: "CREATED" }] }).success).toBe(true);
  });
});
