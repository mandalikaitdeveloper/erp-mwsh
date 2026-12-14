import { describe, expect, test } from "bun:test";
import * as poSchemaModule from "./po.schema.js";
import {
  ParamPurchaseOrderSchema,
  PurchaseOrderAmendAuditSchema,
  ResponsePurchaseOrderLineSchema,
  ResponsePurchaseOrderSchema,
} from "./po.schema.js";

// S4-1 T33 and T34 (BR18, AC19, plan N8): items replace RM and FG. The item fields sit on the line row itself (no
// `item_lines` map) and are required; T34 removed the RM and FG fields.
const ITEM_ID = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
const itemFields = {
  item: { id: ITEM_ID, sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
  unit: { id: 2, name: "ROLL" },
  item_unit_ratio: { n: "500", d: "1" },
  item_unit: { id: 1, name: "PCS" },
  item_unit_qty: 1_500,
};

const detailLineSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
const detailLine = {
  slug: "poi-a",
  ordered_qty: 3, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 3,
  manual_qty: 0, unit_price: 100_000, unit_price_idr: 100_000, line_total: 300_000, line_total_idr: 300_000,
  expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
};

describe("T33: item fields on the PO detail line (AC19, BR18, BR24)", () => {
  test("a line with the item fields and the lock flag and without rm parses", () => {
    const parsed = detailLineSchema.parse({ ...detailLine, ...itemFields, unit_locked: true });
    expect(parsed).toMatchObject({ ...itemFields, unit_locked: true });
    expect("rm" in parsed).toBe(false);
  });

  test("T34: a line with rm, or without an item field or unit_locked, is refused", () => {
    const line = { ...detailLine, ...itemFields, unit_locked: false };
    expect(detailLineSchema.safeParse(line).success).toBe(true);
    expect(detailLineSchema.safeParse({ ...line, rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" } }).success).toBe(false);
    for (const key of ["item", "unit", "item_unit_ratio", "item_unit", "item_unit_qty", "unit_locked"] as const) {
      const { [key]: _omitted, ...rest } = line;
      expect(detailLineSchema.safeParse(rest).success, key).toBe(false);
    }
  });

  test("refuses a broken ratio, a wrong unit_locked, and an unknown key (strict)", () => {
    const line = { ...detailLine, ...itemFields, unit_locked: false };
    expect(detailLineSchema.safeParse({ ...line, item_unit_ratio: { n: "0", d: "1" } }).success).toBe(false);
    expect(detailLineSchema.safeParse({ ...line, item_unit_ratio: { n: "1.5", d: "1" } }).success).toBe(false);
    expect(detailLineSchema.safeParse({ ...line, unit_locked: "no" }).success).toBe(false);
    expect(detailLineSchema.safeParse({ ...line, unit: "ROLL" }).success).toBe(false);
    expect(detailLineSchema.safeParse({ ...line, extra: 1 }).success).toBe(false);
  });

  test("the item_lines map and its schema are removed", () => {
    expect("item_lines" in ResponsePurchaseOrderSchema.shape).toBe(false);
    expect("PurchaseOrderItemLineSchema" in poSchemaModule).toBe(false);
  });
});

describe("T33: item fields on the PO line list row (AC19, BR18)", () => {
  const row = {
    po: {
      slug: "po-a", po_number: "PO-202701-0001", category: "LOCAL", status: "ORDERED", currency: "IDR",
      po_date: "2027-01-10T00:00:00.000Z", supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    },
    line: {
      slug: "poi-a", ordered_qty: 3, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 3,
      unit_price: 100_000, unit_price_idr: 100_000, line_total: 300_000, line_total_idr: 300_000,
      expected_delivery_date: null, estimated_arrival_date: null, notes: null,
    },
    continues_from_previous: false,
    continues_on_next: false,
  };

  test("a row with the item fields and without rm parses", () => {
    const parsed = ResponsePurchaseOrderLineSchema.parse({ ...row, line: { ...row.line, ...itemFields } });
    expect(parsed.line).toMatchObject(itemFields);
    expect("rm" in parsed.line).toBe(false);
  });

  test("T34: a row with rm or without the item is refused", () => {
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...row, line: { ...row.line, ...itemFields, rm: { slug: "rm-a", code: null, name: "RM A", uom: null } } }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...row, line: row.line }).success).toBe(false);
  });

  test("refuses a broken ratio and the detail-only unit_locked", () => {
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...row, line: { ...row.line, ...itemFields, item_unit_ratio: { n: "1", d: "0" } } }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...row, line: { ...row.line, ...itemFields, unit_locked: false } }).success).toBe(false);
  });
});

describe("T33: the amend audit line names the item (AC19, BR18)", () => {
  test("a line with sku, item_name, and unit_name and without rm_name parses", () => {
    const audit = {
      version: 3, expected_delivery_date: null,
      items: [{ item_slug: "poi-a", sku: "SHR-10", item_name: "Shrink 10", unit_name: "ROLL", unit_price: 100_000, ordered_qty: 3 }],
    };
    expect(PurchaseOrderAmendAuditSchema.parse(audit).items?.[0]).toMatchObject({ sku: "SHR-10", item_name: "Shrink 10", unit_name: "ROLL" });
  });

  test("T34: an audit line with rm_name or without sku, item_name, or unit_name is refused", () => {
    const audit = (line: object) => ({ version: 1, expected_delivery_date: null, items: [line] });
    const line = { item_slug: "poi-a", sku: "SHR-10", item_name: "Shrink 10", unit_name: "ROLL", unit_price: 1 };
    expect(PurchaseOrderAmendAuditSchema.safeParse(audit(line)).success).toBe(true);
    expect(PurchaseOrderAmendAuditSchema.safeParse(audit({ ...line, rm_name: "Ethanol" })).success).toBe(false);
    expect(PurchaseOrderAmendAuditSchema.safeParse(audit({ item_slug: "poi-a", rm_name: "Ethanol", unit_price: 1 })).success).toBe(false);
    for (const key of ["sku", "item_name", "unit_name"] as const) {
      const { [key]: _omitted, ...rest } = line;
      expect(PurchaseOrderAmendAuditSchema.safeParse(audit(rest)).success, key).toBe(false);
    }
    expect(PurchaseOrderAmendAuditSchema.safeParse(audit({ ...line, sku_code: "x" })).success).toBe(false);
  });
});

describe("T33: no rm_slug in the PO path params (BR18)", () => {
  test("the PO param schema has only the slug", () => {
    expect(Object.keys(ParamPurchaseOrderSchema.shape)).toEqual(["slug"]);
  });
});
