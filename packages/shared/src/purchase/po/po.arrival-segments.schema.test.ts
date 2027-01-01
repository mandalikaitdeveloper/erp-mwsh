import { describe, expect, test } from "bun:test";
import {
  PurchaseOrderArrivalSegmentSourceSchema,
  PurchaseOrderArrivalSegmentsSchema,
  ResponsePurchaseOrderLineSchema,
  ResponsePurchaseOrderSchema,
} from "./po.schema.js";

// po-eta-lead-time T4 (api.md → Contract changes, BR1–BR10): two optional fields on the PO detail item line.
const detailLineSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
const detailLine = {
  slug: "poi-a",
  item: { id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", sku: "RM-001", name: "Alcohol 96%", type: "RM" as const },
  unit: { id: 2, name: "L" },
  item_unit_ratio: { n: "1", d: "1" },
  item_unit: { id: 2, name: "L" },
  item_unit_qty: 100,
  unit_locked: false,
  ordered_qty: 100, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 100,
  manual_qty: 0, unit_price: 25_000, unit_price_idr: 25_000, line_total: 2_500_000, line_total_idr: 2_500_000,
  expected_delivery_date: null, estimated_arrival_date: "2027-02-19", notes: null, override_reason: null, allocations: [],
};

// AC15: Draft created 2027-01-05, 7 + 3 + 23 + 16 = 49 days, Estimasi Tiba Rinci 2027-02-23.
const fullSegments = {
  approval: { days: 7, source: "ORDER_DEADLINE" },
  payment_wait: { days: 3, source: "TERM_DUE" },
  production: { days: 23, source: "HISTORY" },
  shipping: { days: 16, source: "HISTORY" },
  total_days: 49,
  estimated_arrival_date: "2027-02-23",
};

// AC9: no production source → production and total empty.
const emptySegments = {
  approval: { days: 3, source: "ACTUAL" },
  payment_wait: { days: 0, source: "NO_TERM" },
  production: { days: null, source: null },
  shipping: { days: null, source: null },
  total_days: null,
  estimated_arrival_date: null,
};

describe("po-eta-lead-time: arrival segments on the PO detail item line (api.md)", () => {
  test("a line without both fields still parses (additive, H06)", () => {
    expect(detailLineSchema.safeParse(detailLine).success).toBe(true);
  });

  test("a line with lead_time_days 45 and full segments parses (AC1, AC15)", () => {
    const parsed = detailLineSchema.parse({ ...detailLine, lead_time_days: 45, arrival_segments: fullSegments });
    expect(parsed.lead_time_days).toBe(45);
    expect(parsed.arrival_segments?.total_days).toBe(49);
    expect(parsed.arrival_segments?.estimated_arrival_date).toEqual(new Date("2027-02-23"));
  });

  test("null values parse: no master lead time, no segments, empty production and shipping (AC9, AC16)", () => {
    expect(detailLineSchema.safeParse({ ...detailLine, lead_time_days: null, arrival_segments: null }).success).toBe(true);
    expect(PurchaseOrderArrivalSegmentsSchema.safeParse(emptySegments).success).toBe(true);
  });

  test("refuses a negative day count, a fraction, and an unknown source (BR10)", () => {
    const withApproval = (approval: unknown) => PurchaseOrderArrivalSegmentsSchema.safeParse({ ...fullSegments, approval });
    expect(withApproval({ days: -1, source: "ACTUAL" }).success).toBe(false);
    expect(withApproval({ days: 1.5, source: "ACTUAL" }).success).toBe(false);
    expect(withApproval({ days: 1, source: "GUESS" }).success).toBe(false);
    expect(detailLineSchema.safeParse({ ...detailLine, lead_time_days: -1 }).success).toBe(false);
    expect(PurchaseOrderArrivalSegmentsSchema.safeParse({ ...fullSegments, total_days: -2 }).success).toBe(false);
  });

  test("each segment accepts only its own sources (api.md)", () => {
    const segments = (key: string, value: unknown) => PurchaseOrderArrivalSegmentsSchema.safeParse({ ...fullSegments, [key]: value });
    expect(segments("approval", { days: 1, source: "TERM_DUE" }).success).toBe(false);
    expect(segments("payment_wait", { days: 1, source: "HISTORY" }).success).toBe(false);
    expect(segments("approval", { days: null, source: null }).success).toBe(false);
    expect(segments("production", { days: 5, source: "ORDER_DEADLINE" }).success).toBe(false);
    expect(segments("shipping", { days: 5, source: "PURCHASE_INPUT" }).success).toBe(true);
    expect(segments("extra", 1).success).toBe(false);
  });

  test("the source enum holds the six wire names", () => {
    expect(PurchaseOrderArrivalSegmentSourceSchema.options).toEqual(["ACTUAL", "ORDER_DEADLINE", "TERM_DUE", "NO_TERM", "PURCHASE_INPUT", "HISTORY"]);
  });

  test("the lines feed line stays without both fields (strict)", () => {
    const lineShape = ResponsePurchaseOrderLineSchema.shape.line.shape;
    expect("arrival_segments" in lineShape).toBe(false);
    expect("lead_time_days" in lineShape).toBe(false);
  });
});
