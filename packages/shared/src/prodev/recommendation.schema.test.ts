import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  checkProdevRecommendationPeriod,
  QueryProdevRecommendationFieldsSchema,
  QueryProdevRecommendationSchema,
  RequestProdevCorrectionsSchema,
  ResponseProdevRecommendationListSchema,
  ResponseProdevCorrectionsSchema,
  ResponseProdevRecommendationSchema,
} from "./recommendation.schema.ts";

describe("Recommendation list query", () => {
  test("page, take, and search only", () => {
    expect(QueryProdevRecommendationSchema.parse({ page: "2", take: "100", search: "rm" })).toEqual({ page: 2, take: 100, search: "rm" });
    expect(QueryProdevRecommendationSchema.parse({})).toEqual({ page: 1, take: 25 });
  });

  test("rejects take 501, page 0, and a long search", () => {
    for (const query of [{ take: 501 }, { take: 0 }, { page: 0 }, { search: "x".repeat(101) }]) {
      expect(QueryProdevRecommendationSchema.safeParse(query).success).toBe(false);
    }
  });

  test("month and year exist only for the Priority filter: the list still covers the whole Projection (BR7)", () => {
    expect(Object.keys(QueryProdevRecommendationSchema.shape).sort()).toEqual(["month", "page", "priority", "search", "take", "year"]);
  });
});

describe("Recommendation list Priority filter (recommendation-approval api.md → Changed behavior, P2-R4-F2)", () => {
  test("keeps priority with a whole period", () => {
    expect(QueryProdevRecommendationSchema.parse({ priority: "PRIORITY", month: "3", year: "2027" }))
      .toEqual({ page: 1, take: 25, priority: "PRIORITY", month: 3, year: 2027 });
  });

  test("refuses priority without a period or with half a period, and a value outside the enum", () => {
    for (const query of [
      { priority: "PRIORITY" },
      { priority: "NON_PRIORITY", month: "3" },
      { priority: "NON_PRIORITY", year: "2027" },
      { priority: "HIGH", month: "3", year: "2027" },
    ]) {
      expect(QueryProdevRecommendationSchema.safeParse(query).success).toBe(false);
    }
  });

  test("a period without priority stays valid (it only sets the period of a new Work Order)", () => {
    expect(QueryProdevRecommendationSchema.parse({ month: "3", year: "2027" })).toEqual({ page: 1, take: 25, month: 3, year: 2027 });
  });

  test("a caller extends the exported object part and applies the exported check (P4-R5-F3)", () => {
    const extended = QueryProdevRecommendationFieldsSchema.extend({ tab: z.string().optional() })
      .check(checkProdevRecommendationPeriod);
    expect(extended.parse({ tab: "recommendation", priority: "PRIORITY", month: "3", year: "2027" }).tab).toBe("recommendation");
    expect(extended.safeParse({ tab: "recommendation", priority: "PRIORITY" }).success).toBe(false);
    expect(extended.safeParse({ priority: "PRIORITY", month: "3" }).success).toBe(false);
  });
});

describe("Recommendation Work Order entry Priority and allocation (PO2, PP2)", () => {
  const workOrder = { id: 7, version: 2, month: 3, year: 2027, status: "DRAFT" as const, quantity: 30 };

  test("keeps work_order_priority and has_allocation with their values, false included", () => {
    const entry = ResponseProdevRecommendationSchema.shape.work_orders.element;
    expect(entry.parse({ ...workOrder, work_order_priority: "PRIORITY", has_allocation: false }))
      .toEqual({ ...workOrder, work_order_priority: "PRIORITY", has_allocation: false });
    expect(entry.parse({ ...workOrder, work_order_priority: "NON_PRIORITY", has_allocation: true }).has_allocation).toBe(true);
  });

  test("an old entry without the two fields still parses; a wrong Priority is refused", () => {
    const entry = ResponseProdevRecommendationSchema.shape.work_orders.element;
    expect(entry.parse(workOrder)).toEqual(workOrder);
    expect(entry.safeParse({ ...workOrder, work_order_priority: "HIGH" }).success).toBe(false);
  });
});

describe("Recommendation corrections request (BR7, BR22)", () => {
  const row = { item_id: "00000000-0000-4000-8000-000000000001", quantity: 150, reason: "Tambahan sampel", version: 0 };
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ ...row, item_id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }));
  const ok = (body: unknown) => RequestProdevCorrectionsSchema.safeParse(body).success;

  test("accepts a set row, a clear row (quantity null), and an optional reason", () => {
    expect(ok({ rows: [row] })).toBe(true);
    expect(ok({ rows: [{ ...row, quantity: null, version: 3 }] })).toBe(true);
    expect(ok({ rows: [{ item_id: "00000000-0000-4000-8000-000000000001", quantity: 1, version: 0 }] })).toBe(true);
    expect(ok({ rows: [{ ...row, reason: null }] })).toBe(true);
  });

  test("1 to 100 rows", () => {
    expect(ok({ rows: [] })).toBe(false);
    expect(ok({ rows: rows(100) })).toBe(true);
    expect(ok({ rows: rows(101) })).toBe(false);
  });

  test("every row carries a version of 0 or more (0 = no correction yet)", () => {
    expect(ok({ rows: [{ ...row, version: undefined }] })).toBe(false);
    expect(ok({ rows: [{ ...row, version: -1 }] })).toBe(false);
    expect(ok({ rows: [{ ...row, version: 1.5 }] })).toBe(false);
  });

  test("rejects a duplicate item, a negative or 3-decimal quantity, and long strings", () => {
    expect(ok({ rows: [row, row] })).toBe(false);
    for (const patch of [{ quantity: -1 }, { quantity: 1.005 }, { quantity: "5" }, { reason: "x".repeat(501) }, { item_id: "" }, { item_id: "rm-a" }]) {
      expect(ok({ rows: [{ ...row, ...patch }] })).toBe(false);
    }
  });

  test("is strict at both levels: a client cannot send stock, open PO, or the result (S10, AB5)", () => {
    expect(ok({ rows: [row], extra: 1 })).toBe(false);
    for (const extra of [{ stock: 1 }, { open_po_quantity: 1 }, { recommendation_quantity: 1 }, { target_quantity: 1 }]) {
      expect(ok({ rows: [{ ...row, ...extra }] })).toBe(false);
    }
  });
});

describe("Recommendation responses (BR5, BR6, BR7)", () => {
  const item = {
    item_id: "00000000-0000-4000-8000-000000000001", sku: "RM-A", name: "RM A", item_type: "RM", uom: "KG",
    monthly_need: [{ year: 2027, month: 3, quantity: 40.5 }, { year: 2027, month: 4, quantity: 30 }],
    need_quantity: 70.5, safety_quantity: 10, target_quantity: 80.5,
    correction: { quantity: 150, reason: null, version: 1, updated_by: "a@b.c", updated_at: "2026-11-05T00:00:00.000Z" },
    approved_quantity: 30, recommendation_quantity: 120,
    work_orders: [{ id: 7, version: 2, month: 3, year: 2027, status: "DRAFT", quantity: 30 }],
  };
  const list = { items: [item], total: 1, page: 1, take: 20, query: { page: 1, take: 25 } };

  test("parses a row with its correction and Work Orders; correction may be null", () => {
    const parsed = ResponseProdevRecommendationListSchema.parse(list);
    expect(parsed.items[0]?.correction?.updated_at).toBeInstanceOf(Date);
    expect(ResponseProdevRecommendationSchema.parse({ ...item, correction: null, work_orders: [] }).correction).toBeNull();
  });

  test("has no stock, in-QC, or open-PO field (BR6)", () => {
    const keys = Object.keys(ResponseProdevRecommendationSchema.shape);
    for (const forbidden of ["current_stock", "stock", "in_qc_quantity", "open_po_quantity", "open_po_monthly", "available_stock", "net_stock"]) {
      expect(keys).not.toContain(forbidden);
    }
    expect(keys).toContain("recommendation_quantity");
  });

  test("numbers are numbers; Work Order status is DRAFT or APPROVED", () => {
    expect(ResponseProdevRecommendationSchema.safeParse({ ...item, recommendation_quantity: "120" }).success).toBe(false);
    expect(ResponseProdevRecommendationSchema.safeParse({ ...item, work_orders: [{ ...item.work_orders[0], status: "OPEN" }] }).success).toBe(false);
    expect(ResponseProdevRecommendationSchema.safeParse({ ...item, recommendation_quantity: -1 }).success).toBe(false);
  });

  test("corrections response lists the saved rows with their new versions", () => {
    const saved = { items: [{ item_id: "00000000-0000-4000-8000-000000000001", quantity: null, reason: null, version: 2 }] };
    expect(ResponseProdevCorrectionsSchema.parse(saved).items[0]?.version).toBe(2);
    expect(ResponseProdevCorrectionsSchema.safeParse({ items: [{ item_id: "00000000-0000-4000-8000-000000000001", quantity: 1, reason: null, version: 0 }] }).success).toBe(false);
  });
});

describe("S9a recommendation contract on items (BR10, ID5)", () => {
  const ITEM = "00000000-0000-4000-8000-000000000001";
  test("corrections are rows by item id, and a repeated item fails", () => {
    expect(RequestProdevCorrectionsSchema.safeParse({ rows: [{ item_id: ITEM, quantity: 150, version: 0 }] }).success).toBe(true);
    expect(RequestProdevCorrectionsSchema.safeParse({ rows: [{ item_id: ITEM, quantity: 1, version: 0 }, { item_id: ITEM, quantity: 2, version: 0 }] }).success).toBe(false);
    expect(RequestProdevCorrectionsSchema.safeParse({ rows: [{ rm_slug: "x", quantity: 1, version: 0 }] }).success).toBe(false);
  });
  test("a recommendation row names the component item with its type and unit", () => {
    const row = { item_id: ITEM, sku: "KA-0.6MM", name: "Kertas Absorb", item_type: "RM", uom: "KG", monthly_need: [], need_quantity: 1, safety_quantity: 0, target_quantity: 1, correction: null, approved_quantity: 0, recommendation_quantity: 1, work_orders: [] };
    expect(ResponseProdevRecommendationSchema.safeParse(row).success).toBe(true);
    expect(ResponseProdevRecommendationSchema.safeParse({ ...row, item_type: "WIP" }).success).toBe(false);
  });
});
