import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateApproveSchema,
  RequestPurchaseRmCandidateCorrectionSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
  ResponsePurchaseRmCandidateBucketSchema,
  ResponsePurchaseRmCandidateSchema,
  ResponsePurchaseRmSupplierCompareSchema,
} from "./candidates.schema.js";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";

describe("canonical purchase RM candidate contract", () => {
  test("candidate contract is available from one canonical module", () => {
    expect(QueryPurchaseRmCandidateSchema.parse({ month: "9", year: "2026" })).toEqual({ month: 9, year: 2026 });
    expect(ParamPurchaseRmCandidateSchema.parse({ rm_slug: "rm-a" })).toEqual({ rm_slug: "rm-a" });
    expect(ResponsePurchaseRmCandidateSchema.safeParse({
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
      month: 9, year: 2026, approved_qty: 10,
    }).success).toBe(true);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
      unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    }).success).toBe(true);
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [],
    }).success).toBe(true);
  });

  test("bucket remaining_qty is optional and nonnegative (audit #5, #6)", () => {
    const row = {
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
      unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, remaining_qty: 6 }).remaining_qty).toBe(6);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, remaining_qty: -1 }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, active_po: { slug: "po-a", po_number: null, status: "ORDERED", supplier_slug: "sup-a" } }).active_po?.slug).toBe("po-a");
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, active_po: null }).active_po).toBeNull();
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, active_po: { slug: null, po_number: null, status: "OPEN", supplier_slug: null } }).success).toBe(false);
  });

  test("candidate add-to-draft accepts a 4-decimal master price and rejects a fifth decimal", () => {
    const action = (unit_price: number) => RequestPurchaseRmCandidateDraftActionSchema.safeParse({
      supplier_slug: "sup-a", qty: 1, unit_price, currency: "IDR", work_order_id: 1, expected_work_order_version: 1, month: 9, year: 2026, idempotency_key: KEY,
    }).success;
    expect(action(0.0035)).toBe(true);
    expect(action(0.00001)).toBe(false);
  });

  test("candidate add-to-draft requires a UUID idempotency_key (Codex r1 A-F3)", () => {
    const body = { supplier_slug: "sup-a", qty: 1, unit_price: 10, currency: "IDR", work_order_id: 1, expected_work_order_version: 1, month: 9, year: 2026 };
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse(body).success).toBe(false);
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({ ...body, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({ ...body, idempotency_key: KEY }).success).toBe(true);
  });

  test("candidate add-to-draft remains discriminated by currency", () => {
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
      supplier_slug: "sup-a", qty: 1, unit_price: 10, currency: "USD",
      work_order_id: 1, expected_work_order_version: 1, month: 9, year: 2026, idempotency_key: KEY,
    }).success).toBe(false);
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
      supplier_slug: "sup-a", qty: 1, unit_price: 10, currency: "IDR",
      exchange_rate: 1,
      work_order_id: 1, expected_work_order_version: 1, month: 9, year: 2026, idempotency_key: KEY,
    }).success).toBe(false);
  });

  test("accepts IDR and requires exchange snapshots for foreign currencies", () => {
    expect(RequestPurchaseRmCandidateDraftActionSchema.parse({
      supplier_slug: "supplier-a", qty: 12.5, unit_price: 1_000, currency: "IDR",
      work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
    })).toEqual({
      supplier_slug: "supplier-a", qty: 12.5, unit_price: 1_000, currency: "IDR",
      work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
    });
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
      supplier_slug: "supplier-usd", qty: 10, unit_price: 5, currency: "USD",
      work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
    }).success).toBe(false);
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse({
      supplier_slug: "supplier-usd", qty: 10, unit_price: 5, currency: "USD",
      exchange_rate: 16_000, exchange_rate_date: "2026-08-31T00:00:00.000Z",
      work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY,
    }).success).toBe(true);
  });

  test("rejects coercion, IDR exchange fields, and unknown fields", () => {
    // Each input is valid except for the one field under test, so the error proves that field is refused (Codex r2 A-F4).
    const valid = { supplier_slug: "supplier-a", qty: 10, unit_price: 1_000, currency: "IDR", work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: KEY };
    expect(RequestPurchaseRmCandidateDraftActionSchema.safeParse(valid).success).toBe(true);
    const issue = (input: object) => RequestPurchaseRmCandidateDraftActionSchema.safeParse(input).error?.issues[0];
    expect(issue({ ...valid, qty: "10" })?.path).toEqual(["qty"]);
    expect(issue({ ...valid, exchange_rate: 1 })).toMatchObject({ code: "unrecognized_keys", keys: ["exchange_rate"] });
    expect(issue({ ...valid, extra: true })).toMatchObject({ code: "unrecognized_keys", keys: ["extra"] });
  });

  test("parses a supplier comparison payload and rejects nullable supplier codes", () => {
    const supplier = {
      supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR" as const,
      unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true, merge_draft: null,
    };
    expect(ResponsePurchaseRmSupplierCompareSchema.parse({
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [supplier],
    })).toEqual({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [supplier] });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
      suppliers: [{ ...supplier, supplier_code: null }],
    }).success).toBe(false);
  });

  test("supplier row names the draft that Add To PO merges into, with its rate", () => {
    const supplier = {
      supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "USD" as const,
      unit_price: 2, min_buy: null, lead_time: null, is_preferred: true,
    };
    const payload = (row: object) => ({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [row] });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse(payload(supplier)).success).toBe(false);
    expect(ResponsePurchaseRmSupplierCompareSchema.parse(payload({ ...supplier, merge_draft: { slug: "po-1", exchange_rate: 15800 } }))
      .suppliers[0]?.merge_draft).toEqual({ slug: "po-1", exchange_rate: 15800 });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse(payload({ ...supplier, merge_draft: { slug: "po-1", exchange_rate: 0 } })).success).toBe(false);
  });

  test("validates bucket supplier fields and source", () => {
    const base = {
      rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 100,
      work_order_id: 1, work_order_version: 1, work_order_status: "APPROVED" as const, work_order_quantity: 100,
      correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL" as const,
      unit_price: 1500, currency: "IDR" as const, min_buy: 10, locked_rate: null,
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(base)).toEqual(base);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, supplier_slug: 123 }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, source: "OFFSHORE" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, unit_price: undefined }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, unit_price: -1 }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, unit_price: "1500" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, currency: undefined }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, currency: "GBP" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, unit_price: 12.5, currency: "USD" }).currency).toBe("USD");
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, min_buy: null }).min_buy).toBeNull();
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, min_buy: undefined }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, min_buy: -5 }).success).toBe(false);
    const lockedRate = { rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-09T01:00:00.000Z" };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, locked_rate: lockedRate }).locked_rate?.fetched_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, locked_rate: null }).locked_rate).toBeNull();
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: undefined }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: { ...lockedRate, rates: { ...lockedRate.rates, USD: 0 } } }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: { rates: lockedRate.rates } }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, correction: undefined }).success).toBe(false);
    const correction = { quantity: 120, reason: "Buffer", version: 2, updated_by: "a@b.c", updated_at: "2026-08-01T00:00:00.000Z" };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, correction }).correction?.updated_at).toBeInstanceOf(Date);
  });

  test("correction delete request is strict and requires an existing version", async () => {
    const { RequestPurchaseRmCandidateCorrectionDeleteSchema, ResponsePurchaseRmCandidateCorrectionDeleteSchema } = await import("./candidates.schema.js");
    expect(RequestPurchaseRmCandidateCorrectionDeleteSchema.parse({ month: 8, year: 2026, expected_version: 1 })).toEqual({ month: 8, year: 2026, expected_version: 1 });
    expect(RequestPurchaseRmCandidateCorrectionDeleteSchema.safeParse({ month: 8, year: 2026, expected_version: 0 }).success).toBe(false);
    expect(RequestPurchaseRmCandidateCorrectionDeleteSchema.safeParse({ month: 8, year: 2026, expected_version: 1, quantity: null }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateCorrectionDeleteSchema.parse({ message: "ok" })).toEqual({ message: "ok" });
  });

  test("approve and correction requests are strict and versioned", () => {
    expect(RequestPurchaseRmCandidateApproveSchema.safeParse({ work_order_id: 1, expected_version: 1, month: 8, year: 2026 }).success).toBe(true);
    expect(RequestPurchaseRmCandidateApproveSchema.safeParse({ work_order_id: 1, expected_version: 0, month: 8, year: 2026 }).success).toBe(false);
    expect(RequestPurchaseRmCandidateApproveSchema.safeParse({ work_order_id: 1, expected_version: 1, month: 8, year: 2026, rm_slug: "x" }).success).toBe(false);
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ month: 8, year: 2026, quantity: 12.5, reason: "Cek", expected_version: 0 }).success).toBe(true);
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ month: 8, year: 2026, quantity: null, expected_version: 1 }).success).toBe(true);
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ month: 8, year: 2026, quantity: 1.234, expected_version: 0 }).success).toBe(false);
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ month: 8, year: 2026, quantity: 1, expected_version: 0, extra: true }).success).toBe(false);
  });
});
