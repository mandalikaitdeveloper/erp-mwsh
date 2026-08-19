import { describe, expect, test } from "bun:test";
import { ResponsePurchaseOrderOpenByRmSchema } from "./open-by-rm.schema.js";

describe("Purchase Order open-by-RM contract", () => {
  test("parses an open-by-RM response with source-line breakdown", () => {
    const openByRm = {
      rm: { slug: "alcohol-denatured-96p", code: "RM00001", name: "Alcohol Denatured 96%", uom: "L" },
      ordered_qty: 175, net_received_qty: 50, cancelled_qty: 10, open_qty: 115,
      lines: [{
        po_slug: "po-202607-0001", po_number: "PO-202607-0001",
        po_date: new Date("2026-07-15T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED" as const,
        supplier: { slug: "supplier-a", name: "Supplier A" },
        ordered_qty: 100, net_received_qty: 25, cancelled_qty: 10, open_qty: 65, uom: "L",
      }],
    };
    const parsed = ResponsePurchaseOrderOpenByRmSchema.parse(openByRm);
    expect(parsed.open_qty).toBe(115);
    expect(parsed.lines[0]).toMatchObject({ open_qty: 65, status: "PARTIALLY_RECEIVED" });
  });
});
