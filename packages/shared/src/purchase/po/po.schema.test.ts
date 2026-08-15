import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseOrderSchema,
  QueryPurchaseOrderSchema,
  RequestPurchaseOrderSchema,
  PurchaseOrderReceiptSummarySchema,
  ResponsePurchaseOrderOpenByRmLineSchema,
  ResponsePurchaseOrderOpenByRmSchema,
  type ResponsePurchaseOrderOpenByRmDTO,
  ResponsePurchaseOrderSchema,
} from "./po.schema.js";

const manualDraft = {
  supplier_slug: "supplier-idr",
  po_date: "2026-08-11",
  exchange_rate: 1,
  items: [{
    rm_slug: "alcohol-denatured-96p",
    ordered_qty: 100,
    manual_qty: 100,
    unit_price: 45_000,
    allocations: [],
  }],
};

describe("Purchase Order shared contract", () => {
  test("accepts an IDR manual draft", () => {
    expect(RequestPurchaseOrderSchema.safeParse(manualDraft).success).toBe(true);
  });

  test("rejects quantity precision above two decimals", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], ordered_qty: 10.001 }],
    }).success).toBe(false);
  });

  test("derives order and explicit cancellation requests", () => {
    const order = RequestPurchaseOrderSchema.pick({ expected_version: true })
      .required({ expected_version: true });
    const cancel = RequestPurchaseOrderSchema.pick({
      expected_version: true, reason: true, cancellations: true,
    }).required({ expected_version: true, reason: true, cancellations: true });
    expect(order.parse({ expected_version: 1 })).toEqual({ expected_version: 1 });
    expect(cancel.safeParse({
      expected_version: 4,
      reason: "Supplier tidak dapat memenuhi sisa pesanan",
      cancellations: [{
        item_slug: "po-item-a",
        cancel_qty: 20,
        allocation_cancellations: [{ work_order_id: 42, cancel_qty: 15 }],
        manual_cancel_qty: 5,
      }],
    }).success).toBe(true);
  });

  test("derives delete draft request from expected version", () => {
    const deleteDraft = RequestPurchaseOrderSchema.pick({ expected_version: true })
      .required({ expected_version: true });
    expect(deleteDraft.parse({ expected_version: 3 })).toEqual({ expected_version: 3 });
    expect(deleteDraft.safeParse({}).success).toBe(false);
  });

  test("validates list query and public slug", () => {
    expect(QueryPurchaseOrderSchema.safeParse({
      open_only: true, page: 1, take: 25,
      sort_by: "created_at", sort_order: "desc",
    }).success).toBe(true);
    expect(ParamPurchaseOrderSchema.safeParse({ slug: "draft-po-a" }).success).toBe(true);
  });

  test("PO detail receipt history exposes reversal and reversibility links", () => {
    const receipt = {
      slug: "receipt-a", receipt_number: "RCV-202608-0001", type: "RECEIPT" as const,
      warehouse: { slug: "gudang-rm", name: "Gudang RM" },
      receipt_date: new Date("2026-08-11T00:00:00.000Z"), original_receipt_slug: null,
      created_by: "warehouse@test.local", created_at: new Date("2026-08-11T08:00:00.000Z"),
      items: [{
        slug: "receipt-item-a", po_item_slug: "po-item-a",
        rm: { slug: "alcohol-denatured-96p", code: "RM00001", name: "Alcohol Denatured 96%", uom: "L" },
        type: "RECEIPT" as const,
        qty: 10,
        over_receipt_reason: "Kelebihan kirim dari supplier",
        reversal_reason: null,
        reversal_of_item_slug: null,
        reversed_by_item_slug: "receipt-item-reversal-a",
        is_reversible: false,
        created_by: "warehouse@test.local",
        created_at: new Date("2026-08-11T08:00:00.000Z"),
      }],
    };
    expect(PurchaseOrderReceiptSummarySchema.parse(receipt).items[0]).toMatchObject({
      slug: "receipt-item-a", po_item_slug: "po-item-a",
      type: "RECEIPT",
      over_receipt_reason: "Kelebihan kirim dari supplier",
      reversal_reason: null,
      reversed_by_item_slug: "receipt-item-reversal-a",
      is_reversible: false,
      created_by: "warehouse@test.local",
    });
  });
});
