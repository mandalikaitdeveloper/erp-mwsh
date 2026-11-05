import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import { encodeIntegrationCatalogCursor } from "../catalog/catalog.schema.js";
import {
  ParamIntegrationPurchaseOrderSchema, QueryIntegrationPurchaseOrderSchema,
  ResponseIntegrationPurchaseOrderPageSchema, ResponseIntegrationPurchaseOrderSchema,
} from "./purchase-order.schema.js";

// Contract v1 §7.1 example (iqc-mandalika docs/integration/erp-purchase-order-api.md).
const purchaseOrder = (): z.input<typeof ResponseIntegrationPurchaseOrderSchema> => ({
  slug: "po-4d81b3c6-e9f",
  po_number: "PO-202610-0128",
  status: "PARTIALLY_RECEIVED",
  category: "LOCAL",
  version: 5,
  po_date: "2026-10-20T00:00:00.000Z",
  expected_delivery_date: "2026-10-27T00:00:00.000Z",
  ordered_at: "2026-10-20T02:10:00.000Z",
  updated_at: "2026-10-24T08:30:00.000Z",
  supplier: { code: "SUP-021", name: "PT GELAS KEMAS JAYA", source: "LOCAL" },
  destination_warehouse: { slug: "grm-prd", name: "Produksi" },
  items: [{
    slug: "poi-6b0d9a3c-2e1",
    rm: { slug: "box-kemasan-luar-50-ml", code: "RM-BOX-050", name: "Box Kemasan Luar 50 ml", uom: "PCS", category: "PACKAGING 50ML" },
    ordered_qty: 6000,
    cancelled_qty: 0,
    received_qty: 3000,
    missing_qty: 0,
    open_qty: 3000,
    expected_delivery_date: null,
  }],
});

describe("list query", () => {
  test("defaults take to 50 and reads take from the query string", () => {
    expect(QueryIntegrationPurchaseOrderSchema.parse({})).toEqual({ take: 50 });
    expect(QueryIntegrationPurchaseOrderSchema.parse({ take: "2" }).take).toBe(2);
    expect(QueryIntegrationPurchaseOrderSchema.parse({ take: "100" }).take).toBe(100);
  });

  test("rejects take outside 1–100", () => {
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ take: "1.5" }).success).toBe(false);
  });

  test("accepts a full-mode cursor and rejects an incremental or garbage cursor", () => {
    const full = encodeIntegrationCatalogCursor({ mode: "full", slug: "po-4d81b3c6-e9f" });
    const incremental = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date("2026-11-04T00:00:00Z"), slug: "po-1" });
    expect(QueryIntegrationPurchaseOrderSchema.parse({ cursor: full }).cursor).toEqual({ mode: "full", slug: "po-4d81b3c6-e9f" });
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ cursor: incremental }).success).toBe(false);
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
  });

  test("rejects an unknown query param, a category filter included", () => {
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ updated_since: "2026-11-01T00:00:00Z" }).success).toBe(false);
    expect(QueryIntegrationPurchaseOrderSchema.safeParse({ category: "LOCAL" }).success).toBe(false);
  });
});

describe("detail param", () => {
  test("accepts a PO number of 1–20 characters", () => {
    expect(ParamIntegrationPurchaseOrderSchema.parse({ po_number: "PO-202610-0128" })).toEqual({ po_number: "PO-202610-0128" });
    expect(ParamIntegrationPurchaseOrderSchema.safeParse({ po_number: "x".repeat(20) }).success).toBe(true);
  });

  test("rejects an empty or over-long PO number", () => {
    expect(ParamIntegrationPurchaseOrderSchema.safeParse({ po_number: "" }).success).toBe(false);
    expect(ParamIntegrationPurchaseOrderSchema.safeParse({ po_number: "   " }).success).toBe(false);
    expect(ParamIntegrationPurchaseOrderSchema.safeParse({ po_number: "x".repeat(21) }).success).toBe(false);
  });
});

describe("response", () => {
  test("parses the contract example as one PO and as a page", () => {
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse(purchaseOrder()).success).toBe(true);
    const page = { items: [purchaseOrder()], next_cursor: null, server_time: "2026-11-04T04:05:00.000Z" };
    expect(ResponseIntegrationPurchaseOrderPageSchema.safeParse(page).success).toBe(true);
  });

  test("accepts a line without an RM code, unit, or category, and decimal ML quantities", () => {
    const po = purchaseOrder();
    po.items[0] = { ...po.items[0]!, rm: { ...po.items[0]!.rm, code: null, uom: null, category: null }, ordered_qty: 18500.5, open_qty: 18500.5, received_qty: 0 };
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse(po).success).toBe(true);
  });

  test("accepts the closed statuses and refuses a status without a PO number", () => {
    for (const status of ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]) {
      expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...purchaseOrder(), status }).success, status).toBe(true);
    }
    for (const status of ["DRAFT", "PENDING_APPROVAL"]) {
      expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...purchaseOrder(), status }).success, status).toBe(false);
    }
  });

  test("rejects money and actor fields on the PO and on a line (BR6)", () => {
    for (const key of ["total_amount", "currency", "exchange_rate", "payment_status", "created_by", "approved_by", "ordered_by"]) {
      expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...purchaseOrder(), [key]: "x" }).success, key).toBe(false);
    }
    const po = purchaseOrder();
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...po, items: [{ ...po.items[0]!, unit_price: 1000 }] }).success).toBe(false);
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...po, supplier: { ...po.supplier, phone: "0812" } }).success).toBe(false);
  });

  test("rejects a PO without lines and a negative quantity", () => {
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...purchaseOrder(), items: [] }).success).toBe(false);
    const po = purchaseOrder();
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...po, items: [{ ...po.items[0]!, open_qty: -1 }] }).success).toBe(false);
    expect(ResponseIntegrationPurchaseOrderSchema.safeParse({ ...po, items: [{ ...po.items[0]!, ordered_qty: 0 }] }).success).toBe(false);
  });
});
