import { describe, expect, test } from "bun:test";
import {
  PURCHASE_WORK_ORDER_RETURN_MAX_WORK_ORDERS,
  PURCHASE_WORK_ORDER_RETURN_OUTCOME,
  RequestPurchaseOrderWorkOrderReturnPreviewSchema,
  RequestPurchaseOrderWorkOrderReturnSchema,
  ResponsePurchaseOrderWorkOrderReturnPreviewSchema,
  ResponsePurchaseOrderWorkOrderReturnSchema,
} from "./work-order-return.schema.js";

// transaction-control api.md → Work order return (BR9, BR10, BR11).
const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const preview = { expected_version: 3, work_order_ids: [7, 9] };
const write = { ...preview, reason: "Qty salah", idempotency_key: KEY };

describe("work order return requests", () => {
  test("the bound and the outcome list", () => {
    expect(PURCHASE_WORK_ORDER_RETURN_MAX_WORK_ORDERS).toBe(100);
    expect([...PURCHASE_WORK_ORDER_RETURN_OUTCOME]).toEqual(["RETURNED", "KEPT"]);
  });

  test("the preview takes expected_version and 1 to 100 unique positive WO ids (strict)", () => {
    expect(RequestPurchaseOrderWorkOrderReturnPreviewSchema.parse(preview)).toEqual(preview);
    const many = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(RequestPurchaseOrderWorkOrderReturnPreviewSchema.safeParse({ ...preview, work_order_ids: many }).success).toBe(true);
    for (const bad of [
      { work_order_ids: [] }, { work_order_ids: [...many, 101] }, { work_order_ids: [7, 7] }, { work_order_ids: [0] },
      { work_order_ids: [1.5] }, { work_order_ids: ["7"] }, { expected_version: 0 }, { expected_version: undefined },
      { reason: "x" }, { idempotency_key: KEY },
    ]) expect(RequestPurchaseOrderWorkOrderReturnPreviewSchema.safeParse({ ...preview, ...bad }).success).toBe(false);
  });

  test("the write adds a reason of 1 to 500 characters and a UUID key", () => {
    expect(RequestPurchaseOrderWorkOrderReturnSchema.parse(write)).toEqual(write);
    expect(RequestPurchaseOrderWorkOrderReturnSchema.parse({ ...write, reason: "  Qty\nsalah \u0000" }).reason).toBe("Qtysalah");
    expect(RequestPurchaseOrderWorkOrderReturnSchema.safeParse({ ...write, reason: "a".repeat(500) }).success).toBe(true);
    for (const bad of [
      { reason: "a".repeat(501) }, { reason: "" }, { reason: "  " }, { reason: "\u0000\u2028" }, { reason: null }, { reason: undefined },
      { idempotency_key: undefined }, { idempotency_key: "nope" }, { extra: 1 }, { work_order_ids: [] },
    ]) expect(RequestPurchaseOrderWorkOrderReturnSchema.safeParse({ ...write, ...bad }).success).toBe(false);
  });
});

describe("work order return responses (L648: slugs and ids only on the write)", () => {
  const previewResponse = {
    work_orders: [
      { work_order_id: 7, item_name: "Botol 30 ml", unit: "pcs", allocated_qty: "40", outcome: "RETURNED" },
      { work_order_id: 8, item_name: "Botol 30 ml", unit: "pcs", allocated_qty: "10.5", outcome: "KEPT" },
    ],
    lines: [{ line_slug: "line-1", item_name: "Botol 30 ml", ordered_qty_before: "50.5", ordered_qty_after: "10.5", removed: false }],
    draft_deleted: false,
  };

  test("the preview lists WOs with an outcome, lines before and after, and the delete flag", () => {
    expect(ResponsePurchaseOrderWorkOrderReturnPreviewSchema.parse(previewResponse).work_orders).toHaveLength(2);
    for (const bad of [
      { draft_deleted: "no" },
      { work_orders: [{ ...previewResponse.work_orders[0], outcome: "DONE" }] },
      { work_orders: [{ ...previewResponse.work_orders[0], allocated_qty: 40 }] },
      { lines: [{ ...previewResponse.lines[0], ordered_qty_after: "-1" }] },
      { lines: [{ ...previewResponse.lines[0], removed: undefined }] },
    ]) expect(ResponsePurchaseOrderWorkOrderReturnPreviewSchema.safeParse({ ...previewResponse, ...bad }).success).toBe(false);
  });

  test("the write holds the PO slug, the new version or null when deleted, the WO ids, and replayed", () => {
    const kept = { po: { slug: "dpo-1", version: 4, deleted: false }, returned_work_order_ids: [7], replayed: false };
    expect(ResponsePurchaseOrderWorkOrderReturnSchema.safeParse(kept).success).toBe(true);
    expect(ResponsePurchaseOrderWorkOrderReturnSchema.safeParse({ po: { slug: "dpo-1", version: null, deleted: true }, returned_work_order_ids: [7, 9], replayed: true }).success).toBe(true);
    for (const bad of [
      { po: { slug: "dpo-1", version: 0, deleted: false } },
      { po: { slug: "dpo-1", version: 4 } },
      { returned_work_order_ids: [] },
      { returned_work_order_ids: [0] },
      { replayed: undefined },
      { items: [] },
    ]) expect(ResponsePurchaseOrderWorkOrderReturnSchema.safeParse({ ...kept, ...bad }).success).toBe(false);
  });
});
