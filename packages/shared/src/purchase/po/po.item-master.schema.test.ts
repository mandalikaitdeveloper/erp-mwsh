import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseOrderGeneralReceiptSchema,
  RequestPurchaseOrderGeneralReceiptReverseSchema,
  RequestPurchaseOrderGeneralReceiptSchema,
  ResponsePurchaseOrderSchema,
  type RequestPurchaseOrderGeneralReceiptDTO,
} from "./po.schema.js";
import { ResponsePurchaseReceiptSchema } from "../receipt/receipt.schema.js";

const KEY = "00000000-0000-4000-8000-000000000001";

const lineItem = (rm: Record<string, unknown>) => {
  const items = ResponsePurchaseOrderSchema.shape.items.unwrap();
  return items.element.shape.rm.safeParse(rm);
};

describe("PO line item of any kind (IM15, IM25)", () => {
  const rm = { slug: "atomizer", code: "ATM-5", name: "Atomizer 5ml", uom: "PCS", item_kind: "ROLE", fg_role: true };

  test("the line item carries item_kind and fg_role", () => {
    expect(lineItem(rm).success).toBe(true);
    expect(lineItem({ ...rm, item_kind: "GENERAL", fg_role: false }).success).toBe(true);
    expect(lineItem({ ...rm, item_kind: "FG" }).success).toBe(false);
    expect(lineItem({ ...rm, fg_role: undefined }).success).toBe(false);
    expect(lineItem({ ...rm, item_kind: undefined }).success).toBe(false);
  });

  test("paired_fg is gone (fg_role replaces it)", () => {
    const parsed = ResponsePurchaseOrderSchema.shape.items.unwrap().element.shape.rm.parse({ ...rm, paired_fg: { code: "X", name: "Y" } });
    expect(parsed).not.toHaveProperty("paired_fg");
  });

  test("a receipt summary of a general receipt has no warehouse", () => {
    const receipt = ResponsePurchaseOrderSchema.shape.receipts.unwrap().element.shape.warehouse;
    expect(receipt.safeParse(null).success).toBe(true);
    expect(ResponsePurchaseReceiptSchema.shape.warehouse.safeParse(null).success).toBe(true);
  });
});

describe("general receipt and reversal (IM25, S11)", () => {
  const body = {
    idempotency_key: KEY,
    receipt_date: "2026-11-15",
    items: [{ po_item_slug: "line-1", qty: 2.5 }],
  } satisfies RequestPurchaseOrderGeneralReceiptDTO;

  test("a receipt needs an idempotency key and at least one line, strict", () => {
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse(body).success).toBe(true);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, idempotency_key: undefined }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, idempotency_key: "x" }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, items: [] }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, warehouse_slug: "wh" }).success).toBe(false);
  });

  test("a line quantity is positive with two decimals, and a line appears once", () => {
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, items: [{ po_item_slug: "line-1", qty: 0 }] }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, items: [{ po_item_slug: "line-1", qty: 1.234 }] }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptSchema.safeParse({
      ...body, items: [{ po_item_slug: "line-1", qty: 1 }, { po_item_slug: "line-1", qty: 1 }],
    }).success).toBe(false);
  });

  test("a reversal needs a reason and an idempotency key, strict", () => {
    expect(RequestPurchaseOrderGeneralReceiptReverseSchema.safeParse({ reason: "Salah input", idempotency_key: KEY }).success).toBe(true);
    expect(RequestPurchaseOrderGeneralReceiptReverseSchema.safeParse({ reason: " ", idempotency_key: KEY }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptReverseSchema.safeParse({ reason: "x".repeat(501), idempotency_key: KEY }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptReverseSchema.safeParse({ reason: "Salah input" }).success).toBe(false);
    expect(RequestPurchaseOrderGeneralReceiptReverseSchema.safeParse({ reason: "Salah input", idempotency_key: KEY, qty: 1 }).success).toBe(false);
  });

  test("the param names the PO and the receipt", () => {
    expect(ParamPurchaseOrderGeneralReceiptSchema.safeParse({ slug: "po-1", receipt_slug: "rc-1" }).success).toBe(true);
    expect(ParamPurchaseOrderGeneralReceiptSchema.safeParse({ slug: "po-1" }).success).toBe(false);
  });
});
