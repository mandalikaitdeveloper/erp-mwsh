import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseOrderOpenLinesSchema,
  ResponsePurchaseOrderOpenLineSchema,
} from "./open-lines.schema.js";

describe("Purchase Order open-lines contract", () => {
  test("applies list defaults and converts validated URL numbers", () => {
    expect(QueryPurchaseOrderOpenLinesSchema.parse({ category: "LOCAL" })).toEqual({
      category: "LOCAL",
      page: 1,
      take: 25,
      sort_by: "po_date",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderOpenLinesSchema.parse({
      category: "IMPORT",
      po_month: "8",
      po_year: "2026",
      page: "2",
      take: "10",
    })).toMatchObject({ po_month: 8, po_year: 2026, page: 2, take: 10 });
  });

  test("strips obsolete status and rejects invalid month and unsupported sort fields", () => {
    expect(QueryPurchaseOrderOpenLinesSchema.parse({ category: "LOCAL", status: "ORDERED" })).toEqual({
      category: "LOCAL",
      page: 1,
      take: 25,
      sort_by: "po_date",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderOpenLinesSchema.safeParse({ category: "LOCAL", po_month: "13" }).success).toBe(false);
    expect(QueryPurchaseOrderOpenLinesSchema.safeParse({ category: "LOCAL", sort_by: "supplier" }).success).toBe(false);
  });

  test("parses one RM+PO response row and normalizes the wire date", () => {
    const parsed = ResponsePurchaseOrderOpenLineSchema.parse({
      po_slug: "po-202608-0001",
      po_number: "PO-202608-0001",
      po_date: "2026-08-11T00:00:00.000Z",
      status: "PARTIALLY_RECEIVED",
      supplier: { slug: "supplier-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: "RM-A", name: "RM A" },
      uom: "KG",
      ordered_qty: 120,
      net_received_qty: 40,
      open_qty: 80,
    });
    expect(parsed.po_date).toBeInstanceOf(Date);
    expect(parsed.open_qty).toBe(80);
    expect("cancelled_qty" in parsed).toBe(false);
  });
});
