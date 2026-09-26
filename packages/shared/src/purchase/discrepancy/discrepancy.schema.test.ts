import { describe, expect, test } from "bun:test";
import { QueryPurchaseOrderDiscrepancySchema, ResponsePurchaseOrderDiscrepancySchema } from "./discrepancy.schema.js";

describe("purchase discrepancy contract", () => {
  test("parses strict URL query defaults", () => {
    expect(QueryPurchaseOrderDiscrepancySchema.parse({}).take).toBe(25);
    expect(QueryPurchaseOrderDiscrepancySchema.parse({ page: "2", po_month: "9", po_year: "2026" })).toMatchObject({ page: 2, po_month: 9, po_year: 2026 });
    expect(QueryPurchaseOrderDiscrepancySchema.safeParse({ sort_by: "bad" }).success).toBe(false);
    expect(QueryPurchaseOrderDiscrepancySchema.safeParse({ extra: true }).success).toBe(false);
  });

  test("requires positive missing quantity in response", () => {
    const valid = { po_item_slug: "i", po_slug: "p", po_number: "PO-1", po_date: "2026-09-01", category: "LOCAL", supplier: { slug: "s", code: "S", name: "Supplier" }, rm: { slug: "r", code: null, name: "RM", uom: null }, destination_warehouse: { slug: "w", name: "Warehouse" }, ordered_qty: 10, net_received_qty: 8, missing_qty: 2, missing_value_idr: 100, last_receipt_date: "2026-09-02" };
    expect(ResponsePurchaseOrderDiscrepancySchema.safeParse(valid).success).toBe(true);
    expect(ResponsePurchaseOrderDiscrepancySchema.safeParse({ ...valid, missing_qty: 0 }).success).toBe(false);
  });

  test("accepts zero ordered quantity and nullable destination warehouse", () => {
    const parsed = ResponsePurchaseOrderDiscrepancySchema.parse({
      po_item_slug: "item-a", po_slug: "po-a", po_number: "PO-1", po_date: "2026-09-01",
      category: "LOCAL", supplier: { slug: "sup-a", code: "SUP", name: "Supplier" },
      rm: { slug: "rm-a", code: null, name: "RM", uom: null }, destination_warehouse: null,
      ordered_qty: 0, net_received_qty: 0, missing_qty: 1, missing_value_idr: 0, last_receipt_date: "2026-09-03",
    });
    expect(parsed.destination_warehouse).toBeNull();
  });
});
