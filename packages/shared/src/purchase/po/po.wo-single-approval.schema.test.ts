import { describe, expect, test } from "bun:test";
import {
  PURCHASE_ORDER_ERROR_CODE,
  RequestPurchaseOrderFinancialsSchema,
  RequestPurchaseOrderSchema,
  ResponsePurchaseOrderSchema,
} from "./po.schema.js";
import { ResponsePurchaseOrderSchema as MainResponsePurchaseOrderSchema } from "./compat-main/po.schema.frozen.js";

const draft = {
  supplier_slug: "supplier-idr",
  destination_warehouse_slug: "gudang-rm",
  po_date: "2026-10-28",
  items: [{ item_id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", unit_id: 3, ordered_qty: 10, manual_qty: 10, manual_reason: "Stok", unit_price: 1_000, allocations: [] }],
};

const listItem = {
  slug: "po-202610-0001", po_number: "PO-202610-0001",
  supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
  category: "LOCAL", source: "MANUAL", status: "ORDERED", currency: "IDR",
  exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: true, version: 3,
  po_date: "2026-10-28T00:00:00.000Z", expected_delivery_date: "2026-11-10T00:00:00.000Z", notes: null,
  total_amount: 10_000, total_amount_idr: 10_000, subtotal_amount: 10_000, subtotal_amount_idr: 10_000,
  supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000, payment_status: "UNPAID",
  ordered_by: "buyer@test.local", ordered_at: "2026-10-28T09:00:00.000Z", cancelled_by: null, cancelled_at: null,
  created_by: "buyer@test.local", updated_by: "buyer@test.local",
  created_at: "2026-10-28T08:00:00.000Z", updated_at: "2026-10-28T09:00:00.000Z",
  item_count: 1, ordered_qty: 10, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 10,
};

const newListFields = {
  no_additional_charges: true, vat_exempt: true, published_without_approval: true,
  completeness_missing: null, item_extras: null, amend_choice_changes: null,
};

const detail = {
  ...listItem,
  status: "DRAFT",
  po_number: null,
  items: [{
    slug: "po-item-a",
    rm: { slug: "rm-1", code: "RM00001", name: "Alcohol", uom: "L" },
    ordered_qty: 10, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 10,
    manual_qty: 0, unit_price: 1_000, unit_price_idr: 1_000, line_total: 10_000, line_total_idr: 10_000,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null,
    allocations: [{ work_order_id: 7, month: 10, year: 2026, approved_qty: 12, allocated_qty: 10, cancelled_qty: 0, active_qty: 10 }],
  }],
  no_additional_charges: false,
  vat_exempt: true,
  published_without_approval: false,
  completeness_missing: ["charges", "payment_terms", "items[po-item-a].manual_reason"],
  item_extras: { "po-item-a": { manual_reason: null, wo_open_qty: 12 } },
  amend_choice_changes: [
    { change_created_at: "2026-10-28T10:00:00.000Z", field: "vat_exempt", before: false, after: true },
  ],
};

describe("wo-single-approval: draft flags (BR11, H06)", () => {
  test("draft create and replace accept both flags as optional booleans", () => {
    const parsed = RequestPurchaseOrderSchema.parse({ ...draft, no_additional_charges: true, vat_exempt: false });
    expect(parsed.no_additional_charges).toBe(true);
    expect(parsed.vat_exempt).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({ ...draft, vat_exempt: "true" }).success).toBe(false);
  });

  test("omitted flags have no Zod default, so the service can keep the stored value", () => {
    const parsed = RequestPurchaseOrderSchema.parse(draft);
    expect("no_additional_charges" in parsed).toBe(false);
    expect("vat_exempt" in parsed).toBe(false);
  });
});

describe("wo-single-approval: RequestPurchaseOrderFinancialsSchema (AC33 schema part)", () => {
  test("accepts charges, terms, or a flag alone", () => {
    expect(RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2, charges: [] }).success).toBe(true);
    expect(RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2, payment_terms: [] }).success).toBe(true);
    expect(RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2, no_additional_charges: true }).success).toBe(true);
    expect(RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2, vat_exempt: false }).success).toBe(true);
  });

  test("refuses a request with no change and unknown fields", () => {
    const empty = RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2 });
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe("Biaya, termin, atau pilihan biaya wajib diisi");
    expect(RequestPurchaseOrderFinancialsSchema.safeParse({ expected_version: 2, charges: [], notes: "x" }).success).toBe(false);
  });

  test("omitted flags stay undefined", () => {
    const parsed = RequestPurchaseOrderFinancialsSchema.parse({ expected_version: 2, charges: [] });
    expect("no_additional_charges" in parsed).toBe(false);
    expect("vat_exempt" in parsed).toBe(false);
  });
});

describe("wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3)", () => {
  test("parses a detail with every new field", () => {
    const parsed = ResponsePurchaseOrderSchema.parse(detail);
    expect(parsed.completeness_missing).toEqual(["charges", "payment_terms", "items[po-item-a].manual_reason"]);
    expect(parsed.item_extras?.["po-item-a"]).toEqual({ manual_reason: null, wo_open_qty: 12 });
    expect(parsed.amend_choice_changes?.[0]?.change_created_at).toBeInstanceOf(Date);
  });

  test("parses a list item with null detail-only fields", () => {
    expect(ResponsePurchaseOrderSchema.safeParse({ ...listItem, ...newListFields }).success).toBe(true);
  });

  // T18: required after the fe merge (plan N7). Each new field must be present; a nullable one may be null.
  test.each(Object.keys(newListFields))("a response without %s fails", (field) => {
    const { [field as keyof typeof newListFields]: _omitted, ...rest } = newListFields;
    expect(ResponsePurchaseOrderSchema.safeParse({ ...listItem, ...rest }).success).toBe(false);
  });

  test("null is accepted for the nullable detail-only fields", () => {
    expect(ResponsePurchaseOrderSchema.safeParse({ ...listItem, ...newListFields, completeness_missing: null, item_extras: null, amend_choice_changes: null }).success).toBe(true);
  });

  // CODE branch w1 F1 (T03, T06): each case starts from a baseline that parses, changes one field, and asserts the issue
  // path of that field. After T18 a payload without the six fields fails for another reason, so a bare `success: false`
  // would pass even if the rule under test were loosened.
  const validBase = { ...listItem, ...newListFields };
  const issuePaths = (payload: unknown): string[] => {
    const result = ResponsePurchaseOrderSchema.safeParse(payload);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
  };

  test("the baseline of the wrong-shape cases parses", () => {
    expect(ResponsePurchaseOrderSchema.safeParse(validBase).success).toBe(true);
  });

  test("no_additional_charges must be a boolean, not null", () => {
    expect(issuePaths({ ...validBase, no_additional_charges: null })).toEqual(["no_additional_charges"]);
  });

  test("an item_extras entry needs both manual_reason and wo_open_qty", () => {
    expect(issuePaths({ ...validBase, item_extras: { a: { manual_reason: null } } })).toEqual(["item_extras.a.wo_open_qty"]);
  });

  test("amend_choice_changes.field accepts only the two flags", () => {
    expect(issuePaths({
      ...validBase, amend_choice_changes: [{ change_created_at: "2026-10-28T10:00:00.000Z", field: "notes", before: false, after: true }],
    })).toEqual(["amend_choice_changes.0.field"]);
  });
});

describe("wo-single-approval: compatibility with the main schemas (AC32)", () => {
  test("a deployed web build parses the new detail and list responses with the main schema", () => {
    expect(MainResponsePurchaseOrderSchema.safeParse(detail).success).toBe(true);
    expect(MainResponsePurchaseOrderSchema.safeParse({ ...listItem, ...newListFields }).success).toBe(true);
  });

  test("the frozen main schema still refuses an item-level field (the item schema is strict)", () => {
    const withItemField = { ...detail, items: [{ ...detail.items[0], wo_open_qty: 12 }] };
    expect(MainResponsePurchaseOrderSchema.safeParse(withItemField).success).toBe(false);
  });

  test("S4-1 (AC19, BR18): the frozen main schema parses a detail with an item line and its item_lines map", () => {
    expect(MainResponsePurchaseOrderSchema.safeParse(itemDetail).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.safeParse(itemDetail).success).toBe(true);
  });
});

// S4-1 (ARC decision Q1): the item identity of a line lives in the PO-level map `item_lines`, keyed by the PO line
// slug, so the strict line object of the frozen schemas stays unchanged. The `rm` object carries the item (api.md).
const ITEM_ID = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
const itemLine = {
  item: { id: ITEM_ID, sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
  unit: { id: 2, name: "ROLL" },
  item_unit_ratio: { n: "500", d: "1" },
  item_unit: { id: 1, name: "PCS" },
  item_unit_qty: 5_000,
  unit_locked: false,
};
const itemDetail = {
  ...detail,
  items: [{ ...detail.items[0], rm: { slug: ITEM_ID, code: "SHR-10", name: "Shrink 10", uom: "ROLL", paired_fg: null } }],
  item_lines: { "po-item-a": itemLine },
};

describe("S4-1: item_lines on the PO detail (AC19, BR6, BR8, BR18, BR24)", () => {
  test("is optional: a detail or list row without it still parses", () => {
    expect(ResponsePurchaseOrderSchema.safeParse(detail).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.safeParse({ ...listItem, ...newListFields, item_lines: null }).success).toBe(true);
  });

  test("parses the item, the line unit, the frozen ratio, the item unit, and the lock flag", () => {
    const parsed = ResponsePurchaseOrderSchema.parse(itemDetail);
    expect(parsed.item_lines?.["po-item-a"]).toEqual(itemLine);
  });

  test("refuses a broken entry", () => {
    const withEntry = (entry: object) => ({ ...itemDetail, item_lines: { "po-item-a": { ...itemLine, ...entry } } });
    expect(ResponsePurchaseOrderSchema.safeParse(withEntry({ item_unit_ratio: { n: "0", d: "1" } })).success).toBe(false);
    expect(ResponsePurchaseOrderSchema.safeParse(withEntry({ item: { ...itemLine.item, type: "WIP" } })).success).toBe(false);
    expect(ResponsePurchaseOrderSchema.safeParse(withEntry({ unit_locked: "no" })).success).toBe(false);
    expect(ResponsePurchaseOrderSchema.safeParse(withEntry({ extra: 1 })).success).toBe(false);
  });
});

describe("wo-single-approval: error codes (api.md)", () => {
  // po.discount.schema.test.ts asserts the full code list since po-discount added PO_DISCOUNT_EXCEEDS_SUBTOTAL.
  test("names the four new codes", () => {
    expect(PURCHASE_ORDER_ERROR_CODE).toMatchObject({
      PO_INCOMPLETE: "PO_INCOMPLETE",
      PO_CHARGE_CHOICE_CONFLICT: "PO_CHARGE_CHOICE_CONFLICT",
      IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
      PURCHASE_ORDER_INVALID_STATUS: "PURCHASE_ORDER_INVALID_STATUS",
    });
  });
});
