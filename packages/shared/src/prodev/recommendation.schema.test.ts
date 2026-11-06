import { describe, expect, test } from "bun:test";
import {
  QueryProdevRecommendationSchema,
  RequestProdevCorrectionsSchema,
  ResponseListProdevRecommendationSchema,
  ResponseProdevCorrectionsSchema,
  ResponseProdevRecommendationSchema,
} from "./recommendation.schema.ts";

describe("Recommendation list query", () => {
  test("page, take, and search only", () => {
    expect(QueryProdevRecommendationSchema.parse({ page: "2", take: "100", search: "rm" })).toEqual({ page: 2, take: 100, search: "rm" });
    expect(QueryProdevRecommendationSchema.parse({})).toEqual({ page: 1, take: 20 });
  });

  test("rejects take 101, page 0, and a long search", () => {
    for (const query of [{ take: 101 }, { take: 0 }, { page: 0 }, { search: "x".repeat(101) }]) {
      expect(QueryProdevRecommendationSchema.safeParse(query).success).toBe(false);
    }
  });

  test("has no month or year filter: the list covers the whole Projection (BR7)", () => {
    expect(Object.keys(QueryProdevRecommendationSchema.shape).sort()).toEqual(["page", "search", "take"]);
  });
});

describe("Recommendation corrections request (BR7, BR22)", () => {
  const row = { rm_slug: "rm-a", quantity: 150, reason: "Tambahan sampel", version: 0 };
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ ...row, rm_slug: `rm-${index}` }));
  const ok = (body: unknown) => RequestProdevCorrectionsSchema.safeParse(body).success;

  test("accepts a set row, a clear row (quantity null), and an optional reason", () => {
    expect(ok({ rows: [row] })).toBe(true);
    expect(ok({ rows: [{ ...row, quantity: null, version: 3 }] })).toBe(true);
    expect(ok({ rows: [{ rm_slug: "rm-a", quantity: 1, version: 0 }] })).toBe(true);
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

  test("rejects a duplicate RM, a negative or 3-decimal quantity, and long strings", () => {
    expect(ok({ rows: [row, row] })).toBe(false);
    for (const patch of [{ quantity: -1 }, { quantity: 1.005 }, { quantity: "5" }, { reason: "x".repeat(501) }, { rm_slug: "" }, { rm_slug: "x".repeat(151) }]) {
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
    rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
    monthly_need: [{ year: 2027, month: 3, quantity: 40.5 }, { year: 2027, month: 4, quantity: 30 }],
    need_quantity: 70.5, safety_quantity: 10, target_quantity: 80.5,
    correction: { quantity: 150, reason: null, version: 1, updated_by: "a@b.c", updated_at: "2026-11-05T00:00:00.000Z" },
    approved_quantity: 30, recommendation_quantity: 120,
    work_orders: [{ id: 7, version: 2, month: 3, year: 2027, status: "DRAFT", quantity: 30 }],
  };
  const list = { items: [item], total: 1, page: 1, take: 20, query: { page: 1, take: 20 } };

  test("parses a row with its correction and Work Orders; correction may be null", () => {
    const parsed = ResponseListProdevRecommendationSchema.parse(list);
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
    const saved = { items: [{ rm_slug: "rm-a", quantity: null, reason: null, version: 2 }] };
    expect(ResponseProdevCorrectionsSchema.parse(saved).items[0]?.version).toBe(2);
    expect(ResponseProdevCorrectionsSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity: 1, reason: null, version: 0 }] }).success).toBe(false);
  });
});
