import { describe, expect, test } from "bun:test";
import * as receiptSchema from "./receipt.schema.js";
import {
  ParamPurchaseReceiptSchema,
  RequestPurchaseReceiptSchema,
  ResponsePurchaseReceiptSchema,
} from "./receipt.schema.js";

describe("Purchase Receipt shared contract", () => {
  test("accepts an idempotent receipt request", () => {
    expect(RequestPurchaseReceiptSchema.safeParse({
      expected_version: 3,
      idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
      warehouse_slug: "gudang-rm",
      receipt_date: "2026-08-11",
      items: [{ po_item_slug: "po-item-a", qty: 10 }],
    }).success).toBe(true);
  });

  test("accepts an optional over-receipt reason without a client over-receipt flag", () => {
    const parsed = RequestPurchaseReceiptSchema.parse({
      expected_version: 3,
      idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
      warehouse_slug: "gudang-rm",
      receipt_date: "2026-08-11",
      items: [{
        po_item_slug: "po-item-a",
        qty: 10,
        over_receipt_reason: "Kelebihan kirim dari supplier",
      }],
    });
    expect(parsed.items?.[0]).toEqual({
      po_item_slug: "po-item-a",
      qty: 10,
      over_receipt_reason: "Kelebihan kirim dari supplier",
    });
  });

  test("rejects the removed nested is_over_receipt flag", () => {
    expect(RequestPurchaseReceiptSchema.safeParse({
      expected_version: 3,
      idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
      warehouse_slug: "gudang-rm",
      receipt_date: "2026-08-11",
      items: [{
        po_item_slug: "po-item-a",
        qty: 10,
        is_over_receipt: true,
      }],
    }).success).toBe(false);
  });

  test("rejects string numeric inputs in request body", () => {
    expect(RequestPurchaseReceiptSchema.safeParse({
      expected_version: "3",
      idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
      warehouse_slug: "gudang-rm",
      receipt_date: "2026-08-11",
      items: [{ po_item_slug: "po-item-a", qty: "10" }],
    }).success).toBe(false);
  });

  test("derives a full-line reversal request", () => {
    const reverse = RequestPurchaseReceiptSchema.pick({
      expected_version: true,
      idempotency_key: true,
      receipt_item_slug: true,
      reason: true,
    }).required({
      expected_version: true,
      idempotency_key: true,
      receipt_item_slug: true,
      reason: true,
    });
    expect(reverse.safeParse({
      expected_version: 5,
      idempotency_key: "86a46dba-096c-4edc-b7bf-c62053fd8d99",
      receipt_item_slug: "receipt-item-a",
      reason: "Barang dicatat pada gudang yang salah",
    }).success).toBe(true);
  });

  test("validates the immutable receipt response and public param", () => {
    expect(ResponsePurchaseReceiptSchema.safeParse({
      slug: "receipt-a",
      receipt_number: "RCV-202608-0001",
      po_slug: "po-a",
      warehouse: { slug: "gudang-rm", name: "Gudang RM" },
      type: "RECEIPT",
      receipt_date: new Date("2026-08-11T00:00:00.000Z"),
      original_receipt_date: null,
      original_period_month: null,
      notes: null,
      created_by: "warehouse@test.local",
      created_at: new Date("2026-08-11T08:00:00.000Z"),
      items: [{
        slug: "receipt-item-a",
        po_item_slug: "po-item-a",
        rm: { slug: "alcohol-denatured-96p", code: "RM00001", name: "Alcohol Denatured 96%", uom: "L" },
        type: "RECEIPT",
        qty: 10,
        missing_qty: 2,
        over_receipt_reason: "Kelebihan kirim dari supplier",
        reversal_reason: null,
        reversal_of_item_slug: null,
        reversed_by_item_slug: null,
        is_reversible: true,
        created_by: "warehouse@test.local",
        created_at: new Date("2026-08-11T08:00:00.000Z"),
      }],
      po_version: 4,
    }).success).toBe(true);
    expect(ParamPurchaseReceiptSchema.safeParse({ receipt_slug: "receipt-a" }).success).toBe(true);
    expect(ParamPurchaseReceiptSchema.safeParse({ slug: "po-a" }).success).toBe(false);
  });
});

describe("Purchase Receipt QC links (additive)", () => {
  const legacy = {
    slug: "receipt-a", receipt_number: "RCV-202608-0001", po_slug: "po-a",
    warehouse: { slug: "gudang-rm", name: "Gudang RM" }, type: "RECEIPT",
    receipt_date: "2026-08-11", original_receipt_date: null, original_period_month: null, notes: null,
    created_by: "warehouse@test.local", created_at: "2026-08-11T08:00:00.000Z",
    items: [{
      slug: "receipt-item-a", po_item_slug: "po-item-a",
      rm: { slug: "rm-a", code: "RM00001", name: "RM A", uom: "L" },
      type: "RECEIPT", qty: 10, missing_qty: 2, over_receipt_reason: null, reversal_reason: null,
      reversal_of_item_slug: null, reversed_by_item_slug: null, is_reversible: true,
      created_by: "warehouse@test.local", created_at: "2026-08-11T08:00:00.000Z",
    }],
    po_version: 4,
  };

  test("a legacy receipt without QC fields still parses", () => {
    const parsed = ResponsePurchaseReceiptSchema.parse(legacy);
    expect(parsed.qc_incoming).toBeUndefined();
    expect(parsed.items[0]?.quantity_corrections).toBeUndefined();
  });

  test("a QC receipt links its Incoming, lot, and immutable count corrections", () => {
    const parsed = ResponsePurchaseReceiptSchema.parse({
      ...legacy,
      qc_incoming: { slug: "incoming-a", incoming_number: "QCI-202610-0001" },
      items: legacy.items.map((item) => ({
        ...item,
        missing_qty: 0,
        qc_lot: { slug: "lot-a", lot_code: "LOT-202610-0001" },
        quantity_corrections: [{
          slug: "prqc-a", delta_qty: -2, count_slug: "count-a", reversal_of_slug: null, over_receipt_reason: null,
          occurred_on: "2026-10-06", created_by: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z",
        }],
      })),
    });
    expect(parsed.items[0]?.quantity_corrections?.[0]?.delta_qty).toBe(-2);
    expect(ResponsePurchaseReceiptSchema.safeParse({
      ...legacy,
      items: legacy.items.map((item) => ({ ...item, quantity_corrections: [{
        slug: "prqc-a", delta_qty: 0, count_slug: "count-a", reversal_of_slug: null, over_receipt_reason: null,
        occurred_on: "2026-10-06", created_by: "qc@test.local", created_at: "2026-10-06T02:00:00.000Z",
      }] })),
    }).success).toBe(false);
  });
});
