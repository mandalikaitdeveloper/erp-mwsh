import { describe, expect, test } from "bun:test";
import {
  PurchaseRmCandidateBulkApproveCode,
  PurchaseRmCandidateBulkApproveCodeEnumSchema,
  RequestPurchaseRmCandidateBulkApproveSchema,
  ResponsePurchaseRmCandidateBulkApproveSchema,
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateApproveSchema,
  RequestPurchaseRmCandidateCorrectionSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
  ResponsePurchaseRmCandidateBucketSchema,
  ResponsePurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateWorkOrderSourceSchema,
  ResponsePurchaseRmSupplierCompareSchema,
} from "./candidates.schema.js";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const ITEM_ID = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
// T34 (BR18, N8): the required item fields of a candidate row; the row carries no rm_slug, rm_code, rm_name, or uom.
const ITEM_FIELDS = {
  item: { id: ITEM_ID, sku: "RM-A", name: "RM A", type: "RM" as const },
  unit: { id: 1, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit: { id: 1, name: "KG" }, item_unit_qty: 10,
};
// The supplier compare names the item and its unit only: it has no line (no line unit, ratio, or quantity).
const COMPARE_FIELDS = { item: ITEM_FIELDS.item, item_unit: ITEM_FIELDS.item_unit };

// S4-1 (BR4, BR5, BR10, BR18, api.md): candidate paths take `:item_id`.
describe("S4-1: item candidates", () => {
  const candidate = { month: 1, year: 2027, approved_qty: 1_500, ...ITEM_FIELDS };

  test("the path param is a UUID item_id", () => {
    expect(ParamPurchaseRmCandidateSchema.safeParse({ item_id: "rm-a" }).success).toBe(false);
    expect(ParamPurchaseRmCandidateSchema.safeParse({ rm_slug: "rm-a" }).success).toBe(false);
  });

  test("refuses an item reference without a UUID id", () => {
    expect(ResponsePurchaseRmCandidateSchema.safeParse({ ...candidate, item: { ...ITEM_FIELDS.item, id: "shr-10" } }).success).toBe(false);
  });
});

// S4-1 T33 and T34 (BR18, AC19, N8): items replace RM. Rows carry the full item field set, required since T34.
describe("T33: candidate rows without RM fields", () => {
  const fullItemFields = {
    item: { id: ITEM_ID, sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
    unit: { id: 1, name: "PCS" },
    item_unit_ratio: { n: "1", d: "1" },
    item_unit: { id: 1, name: "PCS" },
    item_unit_qty: 1_500,
  };
  const candidate = { month: 1, year: 2027, approved_qty: 1_500, ...fullItemFields };
  const bucket = {
    ...candidate, work_order_id: 1, work_order_version: 1, work_order_status: "APPROVED",
    work_order_quantity: 1_500, work_order_released: true, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 250, currency: "IDR", min_buy: null, locked_rate: null,
  };

  test("candidate, bucket, and supplier compare rows parse the item fields without rm_slug, rm_code, rm_name, uom", () => {
    expect(ResponsePurchaseRmCandidateSchema.parse(candidate)).toMatchObject(fullItemFields);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(bucket)).toMatchObject(fullItemFields);
    const compare = { item: fullItemFields.item, item_unit: fullItemFields.item_unit };
    expect(ResponsePurchaseRmSupplierCompareSchema.parse({ suppliers: [], ...compare })).toEqual({ suppliers: [], ...compare });
  });

  // L1-R2-F2, L2-R2-F2: a token without the PO read key of the category gets null in the four supplier price fields. Null means
  // "hidden", never a price of 0 in IDR. A consumer that estimates a price skips a row whose price is null.
  test("the four supplier price fields accept null (hidden) and still refuse a missing field or a wrong type", () => {
    const hidden = { ...bucket, unit_price: null, currency: null, min_buy: null, locked_rate: null };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(hidden)).toMatchObject({ unit_price: null, currency: null, min_buy: null, locked_rate: null });
    for (const key of ["unit_price", "currency", "min_buy", "locked_rate"] as const) {
      expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...bucket, [key]: undefined }).success, key).toBe(false);
    }
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...bucket, unit_price: -1 }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...bucket, currency: "XXX" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse(bucket)).toMatchObject({ unit_price: 250, currency: "IDR" });
  });

  test("T34: candidate, bucket, and supplier compare rows are refused without an item field; the RM fields are dropped", () => {
    for (const key of ["item", "unit", "item_unit_ratio", "item_unit", "item_unit_qty"] as const) {
      expect(ResponsePurchaseRmCandidateSchema.safeParse({ ...candidate, [key]: undefined }).success, key).toBe(false);
      expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...bucket, [key]: undefined }).success, key).toBe(false);
    }
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({ suppliers: [], item_unit: fullItemFields.item_unit }).success).toBe(false);
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({ suppliers: [], item: fullItemFields.item }).success).toBe(false);
    const parsed = ResponsePurchaseRmCandidateSchema.parse({ ...candidate, rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG" });
    for (const key of ["rm_slug", "rm_code", "rm_name", "uom"]) expect(parsed).not.toHaveProperty(key);
  });

  test("refuses a broken ratio", () => {
    const broken = { item_unit_ratio: { n: "0", d: "1" } };
    expect(ResponsePurchaseRmCandidateSchema.safeParse({ ...candidate, ...broken }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...bucket, ...broken }).success).toBe(false);
  });
});

describe("canonical purchase RM candidate contract", () => {
  test("candidate contract is available from one canonical module", () => {
    expect(QueryPurchaseRmCandidateSchema.parse({ month: "9", year: "2026" })).toEqual({ month: 9, year: 2026 });
    expect(ParamPurchaseRmCandidateSchema.parse({ item_id: ITEM_ID })).toEqual({ item_id: ITEM_ID });
    expect(ResponsePurchaseRmCandidateSchema.safeParse({
      ...ITEM_FIELDS,
      month: 9, year: 2026, approved_qty: 10,
    }).success).toBe(true);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({
      ...ITEM_FIELDS,
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, work_order_released: true, correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
      unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    }).success).toBe(true);
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({
      ...COMPARE_FIELDS, suppliers: [],
    }).success).toBe(true);
  });

  test("bucket work_order_released is a required boolean (BR28, BR30)", () => {
    const row = {
      ...ITEM_FIELDS,
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
      unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    };
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse(row).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, work_order_released: "yes" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, work_order_released: true }).work_order_released).toBe(true);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, work_order_released: false }).work_order_released).toBe(false);
  });

  test("bucket allocated_qty and work_order_flow are optional and kept with their values (recommendation-approval A19, PF7)", () => {
    const row = {
      ...ITEM_FIELDS,
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, work_order_released: true, correction: null,
      supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
      unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    };
    const parsed = ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, allocated_qty: 4, work_order_flow: "RECOMMENDATION" });
    expect(parsed.allocated_qty).toBe(4);
    expect(parsed.work_order_flow).toBe("RECOMMENDATION");
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, allocated_qty: 0, work_order_flow: "LEGACY" }).allocated_qty).toBe(0);
    const old = ResponsePurchaseRmCandidateBucketSchema.parse(row);
    expect(old).not.toHaveProperty("allocated_qty");
    expect(old).not.toHaveProperty("work_order_flow");
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, work_order_flow: "NEW" }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, allocated_qty: -1 }).success).toBe(false);
  });

  test("bucket remaining_qty is optional and nonnegative (audit #5, #6)", () => {
    const row = {
      ...ITEM_FIELDS,
      month: 9, year: 2026, approved_qty: 10,
      work_order_id: 1, work_order_version: 1,
      work_order_status: "APPROVED", work_order_quantity: 10, work_order_released: true, correction: null,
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
      ...COMPARE_FIELDS, suppliers: [supplier],
    })).toEqual({ ...COMPARE_FIELDS, suppliers: [supplier] });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse({
      ...COMPARE_FIELDS,
      suppliers: [{ ...supplier, supplier_code: null }],
    }).success).toBe(false);
  });

  test("supplier row names the draft that Add To PO merges into, with its rate", () => {
    const supplier = {
      supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "USD" as const,
      unit_price: 2, min_buy: null, lead_time: null, is_preferred: true,
    };
    const payload = (row: object) => ({ ...COMPARE_FIELDS, suppliers: [row] });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse(payload(supplier)).success).toBe(false);
    expect(ResponsePurchaseRmSupplierCompareSchema.parse(payload({ ...supplier, merge_draft: { slug: "po-1", exchange_rate: 15800 } }))
      .suppliers[0]?.merge_draft).toEqual({ slug: "po-1", exchange_rate: 15800 });
    expect(ResponsePurchaseRmSupplierCompareSchema.safeParse(payload({ ...supplier, merge_draft: { slug: "po-1", exchange_rate: 0 } })).success).toBe(false);
  });

  test("validates bucket supplier fields and source", () => {
    const base = {
      ...ITEM_FIELDS, month: 8, year: 2026, approved_qty: 100,
      work_order_id: 1, work_order_version: 1, work_order_status: "APPROVED" as const, work_order_quantity: 100, work_order_released: true,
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

  test("candidate correction quantity: 1,000,000,000 is the upper bound, as for a PO line (B2-R1-F2)", () => {
    const body = { month: 8, year: 2026, expected_version: 0 };
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ ...body, quantity: 1_000_000_000 }).success).toBe(true);
    expect(RequestPurchaseRmCandidateCorrectionSchema.safeParse({ ...body, quantity: 1_000_000_000.01 }).success).toBe(false);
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

describe("prodev: work_order_source on the bucket (BR11, H06)", () => {
  const row = {
    ...ITEM_FIELDS,
    month: 9, year: 2026, approved_qty: 10,
    work_order_id: 1, work_order_version: 1,
    work_order_status: "APPROVED", work_order_quantity: 10, work_order_released: true, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
  };
  const projectionId = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

  test("an old bucket without work_order_source still parses", () => {
    const parsed = ResponsePurchaseRmCandidateBucketSchema.parse(row);
    expect(parsed.work_order_source).toBeUndefined();
  });

  test("accepts the GENERAL source", () => {
    const parsed = ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, work_order_source: { kind: "GENERAL" } });
    expect(parsed.work_order_source).toEqual({ kind: "GENERAL" });
  });

  test("accepts the PRODEV source with the Projection name, FG names, and finished flag", () => {
    const source = { kind: "PRODEV" as const, projection_id: projectionId, name: "Aurora", fg_names: ["AURORA 100", "AURORA 2"], finished: false };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, work_order_source: source }).work_order_source).toEqual(source);
  });

  test("a Prodev bucket carries correction null", () => {
    const source = { kind: "PRODEV", projection_id: projectionId, name: "Aurora", fg_names: [], finished: true };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, correction: null, work_order_source: source }).correction).toBeNull();
  });

  test("rejects an unknown kind and a PRODEV source without its fields", () => {
    for (const work_order_source of [
      { kind: "OTHER" },
      { kind: "PRODEV" },
      { kind: "PRODEV", projection_id: projectionId, name: "Aurora", fg_names: [], finished: "no" },
    ]) {
      expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, work_order_source }).success).toBe(false);
    }
  });

  test("the source and the bucket stay non-strict, so a later additive key does not break an old client (L034)", () => {
    const source = { kind: "PRODEV", projection_id: projectionId, name: "Aurora", fg_names: [], finished: false, later_key: 1 };
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, work_order_source: source, later_key: 1 }).success).toBe(true);
  });

  test("SELF_APPROVAL is a bulk approve code, and a FAILED row with it parses (BR21, N9)", () => {
    expect((PurchaseRmCandidateBulkApproveCode as readonly string[]).includes("SELF_APPROVAL")).toBe(true);
    expect(PurchaseRmCandidateBulkApproveCodeEnumSchema.safeParse("SELF_APPROVAL").success).toBe(true);
    expect(ResponsePurchaseRmCandidateBulkApproveSchema.safeParse({
      approved_count: 0, failed_count: 1,
      results: [{ work_order_id: 7, status: "FAILED", code: "SELF_APPROVAL", message: "x", work_order: null }],
    }).success).toBe(true);
  });
});

describe("forecast-discontinue: DISCONTINUE work_order_source (BR11, H06)", () => {
  const row = {
    ...ITEM_FIELDS,
    month: 9, year: 2026, approved_qty: 10,
    work_order_id: 1, work_order_version: 1,
    work_order_status: "DRAFT", work_order_quantity: 10, work_order_released: true, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
  };
  const projectionId = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

  test("accepts the DISCONTINUE source with correction null", () => {
    const parsed = ResponsePurchaseRmCandidateBucketSchema.parse({ ...row, work_order_source: { kind: "DISCONTINUE" } });
    expect(parsed.work_order_source).toEqual({ kind: "DISCONTINUE" });
    expect(parsed.correction).toBeNull();
  });

  test("GENERAL, PRODEV, and a bucket without a source still parse", () => {
    const prodev = { kind: "PRODEV", projection_id: projectionId, name: "Aurora", fg_names: [], finished: false };
    for (const work_order_source of [{ kind: "GENERAL" }, prodev, undefined]) {
      expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...row, work_order_source }).success).toBe(true);
    }
  });

  test("the DISCONTINUE source stays non-strict for a later additive key (L034)", () => {
    expect(ResponsePurchaseRmCandidateWorkOrderSourceSchema.safeParse({ kind: "DISCONTINUE", later_key: 1 }).success).toBe(true);
  });
});

describe("wo-single-approval: bulk WO approve (BR2, AB2)", () => {
  const row = (work_order_id: number) => ({ work_order_id, expected_version: 1 });

  test("accepts 1 to 100 rows and rejects 0 or 101", () => {
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({ rows: [row(1)] }).success).toBe(true);
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({
      rows: Array.from({ length: 100 }, (_, index) => row(index + 1)),
    }).success).toBe(true);
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({
      rows: Array.from({ length: 101 }, (_, index) => row(index + 1)),
    }).success).toBe(false);
  });

  test("rejects a duplicate work_order_id at the row path", () => {
    const result = RequestPurchaseRmCandidateBulkApproveSchema.safeParse({ rows: [row(5), row(6), row(5)] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["rows", 2, "work_order_id"]);
  });

  test("is strict: month and year come from the WO row, not the request", () => {
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({ rows: [{ ...row(1), month: 8 }] }).success).toBe(false);
    expect(RequestPurchaseRmCandidateBulkApproveSchema.safeParse({ rows: [row(1)], month: 8 }).success).toBe(false);
  });

  test("code enum holds the api.md codes in check order, SELF_APPROVAL last (N9, BR25)", () => {
    // recommendation-approval BR21, BR27: the unit flow check runs after the WO lookup, before the WO checks.
    expect(PurchaseRmCandidateBulkApproveCode).toEqual([
      "NOT_FOUND", "RECOMMENDATION_FLOW_UNIT", "RECOMMENDATION_LEGACY_CLOSED",
      "RM_PERIOD_FINALIZED", "STALE_RM_WORK_ORDER", "NOT_DRAFT", "RECOMMENDATION_NOT_SUBMITTED", "SELF_APPROVAL",
    ]);
    expect(PurchaseRmCandidateBulkApproveCodeEnumSchema.safeParse("RECOMMENDATION_NOT_SUBMITTED").success).toBe(true);
    expect(PurchaseRmCandidateBulkApproveCodeEnumSchema.safeParse("RECOMMENDATION_FLOW_UNIT").success).toBe(true);
    expect(PurchaseRmCandidateBulkApproveCodeEnumSchema.safeParse("RECOMMENDATION_LEGACY_CLOSED").success).toBe(true);
    expect(PurchaseRmCandidateBulkApproveCodeEnumSchema.safeParse("CONFLICT").success).toBe(false);
  });

  test("parses a partial result in request order", () => {
    const parsed = ResponsePurchaseRmCandidateBulkApproveSchema.parse({
      approved_count: 1,
      failed_count: 1,
      results: [
        {
          work_order_id: 1, status: "APPROVED", code: null, message: null,
          work_order: { id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: "planner@test.local", approved_at: "2026-10-28T08:00:00.000Z" },
        },
        { work_order_id: 2, status: "FAILED", code: "NOT_DRAFT", message: "Work Order harus DRAFT untuk di-approve", work_order: null },
      ],
    });
    expect(parsed.results.map((result) => result.status)).toEqual(["APPROVED", "FAILED"]);
  });

  test("rejects a failed row without a code or an approved row with a code", () => {
    const approved = {
      work_order_id: 1, status: "APPROVED", code: null, message: null,
      work_order: { id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: null, approved_at: null },
    };
    const failed = { work_order_id: 2, status: "FAILED", code: "NOT_FOUND", message: "Work Order tidak ditemukan", work_order: null };
    const parse = (result: object) => ResponsePurchaseRmCandidateBulkApproveSchema.safeParse({ approved_count: 0, failed_count: 1, results: [result] }).success;
    expect(parse({ ...failed, code: null })).toBe(false);
    expect(parse({ ...approved, code: "NOT_FOUND" })).toBe(false);
    expect(parse({ ...approved, work_order: null })).toBe(false);
  });
});
