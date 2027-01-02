import { describe, expect, test } from "bun:test";
import { PurchaseExchangeRateSchema, PurchaseNonnegativeDecimalSchema, PurchaseQuantitySchema } from "./po.schema.js";
import {
  ParamPurchaseOrderSchema,
  QueryPurchaseOrderApprovalSchema,
  QueryPurchaseOrderLineSchema,
  QueryPurchaseOrderSchema,
  QueryPurchaseOrderFieldsSchema,
  PURCHASE_ORDER_LIST_TAB,
  PURCHASE_ORDER_PRIORITY_SUMMARY,
  PURCHASE_ORDER_BLOCKER_CAUSE,
  PURCHASE_ORDER_BLOCKER_OWNER,
  PURCHASE_ORDER_BLOCKER_ACTION,
  PURCHASE_ORDER_BULK_OUTCOME,
  RequestPurchaseOrderSchema,
  RequestPurchaseOrderCancelSchema,
  PoRecommendationInRevisionDetailsSchema,
  RequestPurchaseOrderDeleteSchema,
  RequestPurchaseOrderPaymentCreateSchema,
  RequestPurchaseOrderPaymentCancelSchema,
  ParamPurchaseOrderPaymentSchema,
  PurchaseOrderPaymentResponseSchema,
  PurchaseOrderPaymentSummaryResponseSchema,
  PURCHASE_ORDER_ERROR_CODE,
  PurchaseOrderChargeInputSchema,
  PurchaseOrderPaymentTermInputSchema,
  PurchaseOrderChargeResponseSchema,
  PurchaseOrderPaymentTermResponseSchema,
  PurchaseOrderTimelineEntrySchema,
  PurchaseOrderAmendAuditSchema,
  PurchaseOrderQCSummarySchema,
  ResponsePurchaseOrderLineSchema,
  ResponsePurchaseOrderSchema,
  CancelCapacitySchema,
  PurchaseOrderCancellationSchema,
} from "./po.schema.js";
import type { CancelCapacityDTO, PurchaseOrderCancellationDTO } from "./po.schema.js";
import {
  PurchaseOrderChangeType,
  PurchaseChargeTreatmentEnumSchema,
  PurchaseOrderChargeTypeEnumSchema,
  PurchaseOrderPaymentStatusEnumSchema,
  PurchaseOrderPaymentTermStatusEnumSchema,
  PurchaseOrderChangeTypeEnumSchema,
} from "../../enums.js";
import { PERMISSIONS } from "../../rbac/permissions.js";

// T18 (wo-single-approval, plan N7): the PO-level fields every PO response carries; detail-only ones are null on a list row.
const WO_SINGLE_APPROVAL_FIELDS = {
  no_additional_charges: false, vat_exempt: false, published_without_approval: false,
  completeness_missing: null, item_extras: null, amend_choice_changes: null,
} as const;

// T34 (BR18, N8): the required item fields of a PO line row; the row carries no `rm` object.
const ITEM_LINE_FIELDS = {
  item: { id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", sku: "RM00001", name: "Alcohol Denatured 96%", type: "RM" as const },
  unit: { id: 3, name: "L" }, item_unit_ratio: { n: "1", d: "1" }, item_unit: { id: 3, name: "L" }, item_unit_qty: 100,
};
const DETAIL_ITEM_FIELDS = { ...ITEM_LINE_FIELDS, unit_locked: false };

const manualLine = {
  item_id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f",
  unit_id: 3,
  ordered_qty: 100,
  manual_qty: 100,
  manual_reason: "Penyesuaian kebutuhan",
  unit_price: 45_000,
  allocations: [],
};

const manualDraft = {
  supplier_slug: "supplier-idr",
  po_date: "2026-08-11",
  exchange_rate: 1,
  items: [manualLine],
};

describe("Purchase Order shared contract", () => {
  test("adds open and all as opt-in scopes and keeps the existing defaults", () => {
    expect(QueryPurchaseOrderSchema.parse({})).toEqual({
      page: 1, take: 25, sort_by: "created_at", sort_order: "desc",
    });
    for (const scope of ["draft", "lifecycle", "open", "all"] as const) {
      expect(QueryPurchaseOrderSchema.parse({ scope }).scope).toBe(scope);
    }
    expect(QueryPurchaseOrderLineSchema.safeParse({ scope: "open" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ scope: "all" }).success).toBe(false);
  });

  test.each([0.01, 33.33, 100])("public PO percentage consumers accept %p", (value) => {
    expect(PurchaseOrderChargeInputSchema.safeParse({
      label: "Diskon", charge_type: "PERCENT", percent_value: value, category_slug: "legacy-other",
    }).success).toBe(true);
    expect(PurchaseOrderPaymentTermInputSchema.safeParse({
      percent_of_total: value, due_date: "2026-09-30T00:00:00.000Z",
    }).success).toBe(true);
  });

  test.each([0.001, 33.333, 99.999])("public PO percentage consumers reject %p", (value) => {
    expect(PurchaseOrderChargeInputSchema.safeParse({
      label: "Diskon", charge_type: "PERCENT", percent_value: value, category_slug: "legacy-other",
    }).success).toBe(false);
    expect(PurchaseOrderPaymentTermInputSchema.safeParse({
      percent_of_total: value, due_date: "2026-09-30T00:00:00.000Z",
    }).success).toBe(false);
  });

  test("accepts and retains an existing payment-term slug", () => {
    const result = PurchaseOrderPaymentTermInputSchema.safeParse({
      slug: "pot-existing-paid",
      percent_of_total: 100,
      due_date: "2026-09-20",
    });

    expect(result.success).toBe(true);
    expect(result.success && result.data.slug).toBe("pot-existing-paid");
  });

  test("AMENDED timeline records ETA before and after with null supported", () => {
    const result = PurchaseOrderTimelineEntrySchema.safeParse({
      type: "AMENDED",
      reason: "Supplier mengubah jadwal kirim",
      actor: "buyer@example.test",
      created_at: "2026-09-28T10:00:00.000Z",
      before: { version: 2, expected_delivery_date: null },
      after: { version: 3, expected_delivery_date: "2026-10-05T00:00:00.000Z" },
    });

    expect(result.success).toBe(true);
    if (!result.success || result.data.type !== "AMENDED") throw new Error("Expected an AMENDED timeline entry");
    expect(result.data.before.expected_delivery_date).toBeNull();
    expect(result.data.after.expected_delivery_date).toEqual(new Date("2026-10-05T00:00:00.000Z"));
  });

  test("AMENDED timeline rejects obsolete total-only snapshots", () => {
    expect(PurchaseOrderTimelineEntrySchema.safeParse({
      type: "AMENDED",
      reason: "Ubah ETA",
      actor: "buyer@example.test",
      created_at: "2026-09-28T10:00:00.000Z",
      before: { version: 2, total_amount: 100, total_amount_idr: 100 },
      after: { version: 3, total_amount: 100, total_amount_idr: 100 },
    }).success).toBe(false);
  });


  test("requires a Supplier-derived category only in PO responses", () => {
    expect(ResponsePurchaseOrderSchema.shape.category.safeParse("LOCAL").success).toBe(true);
    expect(ResponsePurchaseOrderSchema.shape.category.safeParse("GENERAL").success).toBe(false);
  });

  test("single_item_name is an optional text: an older server leaves it out", () => {
    const field = ResponsePurchaseOrderSchema.shape.single_item_name;
    expect(field.parse("Botol 30 ml")).toBe("Botol 30 ml");
    expect(field.parse(undefined)).toBeUndefined();
    expect(field.safeParse(null).success).toBe(false);
    expect("category" in RequestPurchaseOrderSchema.shape).toBe(false);
  });

  test("accepts an IDR manual draft", () => {
    expect(RequestPurchaseOrderSchema.safeParse(manualDraft).success).toBe(true);
  });

  test("allows an internal draft command to omit a warehouse but rejects an explicit null", () => {
    expect(RequestPurchaseOrderSchema.safeParse(manualDraft).success).toBe(true);
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      destination_warehouse_slug: null,
    }).success).toBe(false);
  });

  test("accepts the Phase 0 pending approval status in a PO response", () => {
    expect(ResponsePurchaseOrderSchema.shape.status.safeParse("PENDING_APPROVAL").success).toBe(true);
  });

  test("retains ORDERED as a historical change-type value", () => {
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("ORDERED").success).toBe(true);
  });

  test("accepts sync_master_price as a boolean request command", () => {
    const result = RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], sync_master_price: true }],
    });

    expect(result.success).toBe(true);
    expect(result.success && result.data.items?.[0]?.sync_master_price).toBe(true);
  });

  test("rejects string sync_master_price values", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], sync_master_price: "true" }],
    }).success).toBe(false);
  });

  test("rejects an item and unit duplicated across PO items (BR7)", () => {
    const result = RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [
        manualDraft.items[0],
        { ...manualDraft.items[0], ordered_qty: 50, manual_qty: 50 },
      ],
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["items", 1, "unit_id"]);
    expect(result.error?.issues[0]?.message).toBe("Item dengan satuan yang sama tidak boleh duplikat dalam satu PO");
  });

  test("accepts one item in two units as two lines (BR7)", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [manualDraft.items[0], { ...manualDraft.items[0], unit_id: 4, ordered_qty: 3, manual_qty: 3 }],
    }).success).toBe(true);
  });

  test("a draft line names its item by item_id and its unit by unit_id (BR6, BR18)", () => {
    const { item_id: _itemId, ...withoutItem } = manualLine;
    const { unit_id: _unitId, ...withoutUnit } = manualLine;
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [withoutItem] }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [withoutUnit] }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [{ ...manualLine, item_id: "alcohol-96" }] }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [{ ...manualLine, unit_id: 0 }] }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [{ ...manualLine, unit_id: "3" }] }).success).toBe(false);
  });

  test("a draft line without a unit shows the Indonesian message, not the Zod default", () => {
    const result = RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [{ ...manualLine, unit_id: 0 }] });
    expect(result.success).toBe(false);
    const messages = result.error?.issues.filter((issue) => issue.path.join(".") === "items.0.unit_id").map((issue) => issue.message);
    expect(messages).toEqual(["Satuan wajib dipilih"]);
  });

  test("a draft line with only the old rm_slug is refused (BR18)", () => {
    const { item_id: _itemId, unit_id: _unitId, ...rest } = manualLine;
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [{ ...rest, rm_slug: "alcohol-denatured-96p" }] }).success).toBe(false);
  });

  test("the PO list filters by item_id, not rm_slug", () => {
    const itemId = manualLine.item_id;
    expect(QueryPurchaseOrderSchema.parse({ item_id: itemId }).item_id).toBe(itemId);
    expect(QueryPurchaseOrderSchema.safeParse({ item_id: "rm-1" }).success).toBe(false);
    expect("rm_slug" in QueryPurchaseOrderSchema.parse({ rm_slug: "rm-1" })).toBe(false);
  });

  test("rejects quantity precision above two decimals", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], ordered_qty: 10.001 }],
    }).success).toBe(false);
  });

  test("accepts a zero unit_price for a free sample line", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], unit_price: 0 }],
    }).success).toBe(true);
  });

  test("accepts unit_price up to four decimals and rejects a fifth", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], unit_price: 0.0035 }],
    }).success).toBe(true);
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], unit_price: 45_000.00001 }],
    }).success).toBe(false);
  });

  test("rejects manual_qty precision above two decimals", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], manual_qty: 1.239 }],
    }).success).toBe(false);
  });

  test("rejects string numeric inputs in request body", () => {
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{ ...manualDraft.items[0], ordered_qty: "100" }],
    }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      exchange_rate: "1",
    }).success).toBe(false);
    const order = RequestPurchaseOrderSchema.pick({ expected_version: true })
      .required({ expected_version: true });
    expect(order.safeParse({ expected_version: "1" }).success).toBe(false);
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

  test("derives a strict header-only amend request", () => {
    const amend = RequestPurchaseOrderSchema.pick({
      expected_version: true,
      reason: true,
      expected_delivery_date: true,
    }).required({ expected_version: true, reason: true }).strict();

    expect(amend.parse({
      expected_version: 4,
      reason: "Supplier mengubah jadwal kirim",
      expected_delivery_date: "2026-08-20",
    })).toMatchObject({ expected_version: 4, reason: "Supplier mengubah jadwal kirim" });
    expect(amend.safeParse({ expected_version: 4, reason: "Tidak boleh", items: [] }).success).toBe(false);
    expect(amend.safeParse({ expected_version: 4, reason: "Tidak boleh", supplier_slug: "supplier-b" }).success).toBe(false);
    expect(amend.safeParse({ expected_version: 4, reason: "Tidak boleh", notes: "Catatan ditolak" }).success).toBe(false);
  });

  test("rejects duplicate item_slug across cancellations", () => {
    const result = RequestPurchaseOrderSchema.safeParse({
      expected_version: 4,
      reason: "Supplier tidak dapat memenuhi sisa pesanan",
      cancellations: [
        { item_slug: "po-item-a", cancel_qty: 20, allocation_cancellations: [], manual_cancel_qty: 20 },
        { item_slug: "po-item-a", cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 },
      ],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["cancellations", 1, "item_slug"]);
  });

  test("rejects duplicate work_order_id inside one item's allocation_cancellations", () => {
    const result = RequestPurchaseOrderSchema.safeParse({
      expected_version: 4,
      reason: "Supplier tidak dapat memenuhi sisa pesanan",
      cancellations: [{
        item_slug: "po-item-a",
        cancel_qty: 20,
        allocation_cancellations: [
          { work_order_id: 42, cancel_qty: 10 },
          { work_order_id: 42, cancel_qty: 10 },
        ],
        manual_cancel_qty: 0,
      }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([
      "cancellations", 0, "allocation_cancellations", 1, "work_order_id",
    ]);
  });

  test("rejects duplicate work_order_id inside one item's allocations", () => {
    const result = RequestPurchaseOrderSchema.safeParse({
      ...manualDraft,
      items: [{
        ...manualDraft.items[0],
        ordered_qty: 20,
        manual_qty: 0,
        allocations: [
          { work_order_id: 42, allocated_qty: 10 },
          { work_order_id: 42, allocated_qty: 10 },
        ],
      }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([
      "items", 0, "allocations", 1, "work_order_id",
    ]);
  });

  test("strips removed open_only and accepts every exact PO status", () => {
    expect(QueryPurchaseOrderSchema.parse({ open_only: "true", status: "RECEIVED" })).toEqual({
      status: "RECEIVED",
      page: 1,
      take: 25,
      sort_by: "created_at",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderSchema.safeParse({ status: "CANCELLED" }).success).toBe(true);
  });

  test("accepts only canonical Purchase Order list scopes", () => {
    expect(QueryPurchaseOrderSchema.parse({ scope: "draft" })).toMatchObject({
      scope: "draft",
      page: 1,
      take: 25,
    });
    expect(QueryPurchaseOrderSchema.parse({ scope: "lifecycle", status: "ORDERED" }))
      .toMatchObject({ scope: "lifecycle", status: "ORDERED" });
    expect(QueryPurchaseOrderSchema.safeParse({ scope: "pending" }).success).toBe(false);
    expect(QueryPurchaseOrderSchema.safeParse({}).success).toBe(true);
  });

  test("derives delete draft request from expected version", () => {
    const deleteDraft = RequestPurchaseOrderSchema.pick({ expected_version: true })
      .required({ expected_version: true });
    expect(deleteDraft.parse({ expected_version: 3 })).toEqual({ expected_version: 3 });
    expect(deleteDraft.safeParse({}).success).toBe(false);
  });

  test("validates list query and public slug", () => {
    expect(QueryPurchaseOrderSchema.safeParse({
      page: 1, take: 25,
      sort_by: "created_at", sort_order: "desc",
    }).success).toBe(true);
    expect(ParamPurchaseOrderSchema.safeParse({ slug: "draft-po-a" }).success).toBe(true);
  });

  test("accepts only exact Supplier-derived category list filters", () => {
    expect(QueryPurchaseOrderSchema.parse({ category: "FRAGRANCE" }).category).toBe("FRAGRANCE");
    expect(QueryPurchaseOrderSchema.parse({ category: "IMPORT" }).category).toBe("IMPORT");
    expect(QueryPurchaseOrderSchema.parse({ category: "LOCAL" }).category).toBe("LOCAL");
    expect(QueryPurchaseOrderSchema.safeParse({ category: "GENERAL" }).success).toBe(false);
  });

  test("parses pagination from URL query strings", () => {
    expect(QueryPurchaseOrderSchema.parse({ page: "2", take: "50" })).toMatchObject({
      page: 2,
      take: 50,
    });
  });

  test("accepts every table page size up to 500", () => {
    expect(QueryPurchaseOrderSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryPurchaseOrderSchema.safeParse({ take: "501" }).success).toBe(false);
  });

  test("PO detail receipt history exposes reversal and reversibility links", () => {
    const receipt = {
      slug: "receipt-a", receipt_number: "RCV-202608-0001", type: "RECEIPT" as const,
      warehouse: { slug: "gudang-rm", name: "Gudang RM" },
      receipt_date: new Date("2026-08-11T00:00:00.000Z"), original_receipt_slug: null,
      created_by: "warehouse@test.local", created_at: new Date("2026-08-11T08:00:00.000Z"),
      items: [{
        slug: "receipt-item-a", po_item_slug: "po-item-a",
        ...ITEM_LINE_FIELDS,
        type: "RECEIPT" as const,
        qty: 10,
        missing_qty: 2,
        over_receipt_reason: "Kelebihan kirim dari supplier",
        reversal_reason: null,
        reversal_of_item_slug: null,
        reversed_by_item_slug: "receipt-item-reversal-a",
        is_reversible: false,
        created_by: "warehouse@test.local",
        created_at: new Date("2026-08-11T08:00:00.000Z"),
      }],
    };
    expect(ResponsePurchaseOrderSchema.shape.receipts.unwrap().element.parse(receipt).items[0]).toMatchObject({
      slug: "receipt-item-a", po_item_slug: "po-item-a",
      type: "RECEIPT",
      missing_qty: 2,
      over_receipt_reason: "Kelebihan kirim dari supplier",
      reversal_reason: null,
      reversed_by_item_slug: "receipt-item-reversal-a",
      is_reversible: false,
      created_by: "warehouse@test.local",
    });
  });

  // S4-2b T32 (BR29, AC35): a receipt row of an item line carries the required item identity and no rm object. The old
  // receipt endpoints keep rm in purchase/receipt/receipt.schema.ts.
  test("AC35: a PO detail receipt row carries the item identity without rm", () => {
    const row = {
      slug: "receipt-item-i", po_item_slug: "po-item-i", type: "RECEIPT" as const, qty: 3, missing_qty: 0,
      over_receipt_reason: null, reversal_reason: null, reversal_of_item_slug: null, reversed_by_item_slug: null,
      is_reversible: false, created_by: "qc@test.local", created_at: new Date("2026-12-15T03:00:00.000Z"),
      item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" as const },
      unit: { id: 12, name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { id: 3, name: "PCS" }, item_unit_qty: 1500,
    };
    const receipt = {
      slug: "receipt-i", receipt_number: "RCV-202612-0001", type: "RECEIPT" as const, warehouse: { slug: "gudang-qc", name: "Gudang QC" },
      receipt_date: new Date("2026-12-15T00:00:00.000Z"), original_receipt_slug: null,
      created_by: "qc@test.local", created_at: new Date("2026-12-15T03:00:00.000Z"), items: [row],
    };
    const element = ResponsePurchaseOrderSchema.shape.receipts.unwrap().element;
    const parsed = element.parse({ ...receipt, items: [{ ...row, rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" } }] }).items[0];
    expect(parsed).not.toHaveProperty("rm");
    expect("rm" in element.shape.items.element.shape).toBe(false);
    for (const key of ["item", "unit", "item_unit_ratio", "item_unit", "item_unit_qty"] as const) {
      const { [key]: _field, ...without } = row;
      expect(element.safeParse({ ...receipt, items: [without] }).success, key).toBe(false);
    }
    expect(parsed?.item.sku).toBe("SHR-10");
    expect(parsed?.unit).toEqual({ id: 12, name: "ROLL" });
    expect(parsed?.item_unit_qty).toBe(1500);
    expect(element.safeParse({ ...receipt, items: [{ ...row, item_unit_ratio: { n: "1.5", d: "1" } }] }).success).toBe(false);
  });

  test("parses a full PO detail response with typed timeline", () => {
    const detail = {
      ...WO_SINGLE_APPROVAL_FIELDS,
      slug: "po-202608-0001",
      po_number: "PO-202608-0001",
      supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
      category: "LOCAL" as const,
      source: "MANUAL" as const,
      status: "ORDERED" as const,
      currency: "IDR" as const,
      exchange_rate: 1,
      exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
      version: 2,
      po_date: new Date("2026-08-11T00:00:00.000Z"),
      expected_delivery_date: null,
       notes: null,
       subtotal_amount: 4_500_000,
       subtotal_amount_idr: 4_500_000,
       total_amount: 4_500_000,
       total_amount_idr: 4_500_000,
       supplier_payable_amount: 4_500_000,
       supplier_payable_amount_idr: 4_500_000,
       payment_status: "UNPAID" as const,
      ordered_by: "buyer@test.local",
      ordered_at: new Date("2026-08-12T09:00:00.000Z"),
      cancelled_by: null,
      cancelled_at: null,
      created_by: "buyer@test.local",
      updated_by: "buyer@test.local",
      created_at: new Date("2026-08-11T08:00:00.000Z"),
      updated_at: new Date("2026-08-12T09:00:00.000Z"),
      item_count: 1,
      ordered_qty: 100,
      net_received_qty: 0,
      missing_qty: 0,
      cancelled_qty: 0,
      open_qty: 100,
      items: [{
        slug: "po-item-a",
        ...DETAIL_ITEM_FIELDS,
        ordered_qty: 100, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 100,
        manual_qty: 100, unit_price: 45_000, unit_price_idr: 45_000, line_total: 4_500_000, line_total_idr: 4_500_000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null,
        allocations: [],
      }],
      receipts: [],
      timeline: [{
        type: "APPROVED" as const, reason: null, actor: "buyer@test.local",
        created_at: new Date("2026-08-12T09:00:00.000Z"),
        before: { status: "PENDING_APPROVAL" as const, version: 1 },
        after: { status: "ORDERED" as const, version: 2, po_number: "PO-202608-0001" },
      }],
    };
    const parsed = ResponsePurchaseOrderSchema.parse(detail);
    expect(parsed.slug).toBe("po-202608-0001");
    expect(parsed.timeline?.[0]).toMatchObject({ type: "APPROVED" });
  });

  test("requires historical missing quantities in PO line and total responses", () => {
    const response = {
      ...WO_SINGLE_APPROVAL_FIELDS,
      slug: "po-missing-coverage", po_number: "PO-202608-0002",
      supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
      category: "LOCAL" as const,
      source: "MANUAL" as const, status: "PARTIALLY_RECEIVED" as const,
      currency: "IDR" as const, exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
       version: 2, po_date: new Date("2026-08-11T00:00:00.000Z"),
       expected_delivery_date: null, notes: null, subtotal_amount: 8_000, subtotal_amount_idr: 8_000,
       total_amount: 8_000, total_amount_idr: 8_000, supplier_payable_amount: 8_000, supplier_payable_amount_idr: 8_000, payment_status: "UNPAID" as const,
      ordered_by: "buyer@test.local", ordered_at: new Date("2026-08-12T09:00:00.000Z"),
      cancelled_by: null, cancelled_at: null, created_by: "buyer@test.local",
      updated_by: "buyer@test.local", created_at: new Date("2026-08-11T08:00:00.000Z"),
      updated_at: new Date("2026-08-12T09:00:00.000Z"), item_count: 1,
      ordered_qty: 8_000, net_received_qty: 770, cancelled_qty: 0, open_qty: 7_200,
      items: [{
        slug: "po-item-missing", ...DETAIL_ITEM_FIELDS,
        ordered_qty: 8_000, net_received_qty: 770, cancelled_qty: 0, open_qty: 7_200,
        manual_qty: 8_000, unit_price: 1, unit_price_idr: 1, line_total: 8_000, line_total_idr: 8_000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
      }], receipts: [], timeline: [],
    };

    expect(ResponsePurchaseOrderSchema.safeParse({
      ...response,
      missing_qty: 30,
      items: response.items.map((item) => ({ ...item, missing_qty: 30 })),
    }).success).toBe(true);
  });

  test("parses a free-sample detail line with zero unit_price", () => {
    const detail = ResponsePurchaseOrderSchema.parse({
      ...WO_SINGLE_APPROVAL_FIELDS,
      slug: "po-free-sample", po_number: null,
      supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
      category: "LOCAL",
      source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
      exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
       expected_delivery_date: null, notes: null, subtotal_amount: 0, subtotal_amount_idr: 0,
       total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, payment_status: "UNPAID" as const,
      ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
      created_by: "buyer@test.local", updated_by: "buyer@test.local",
      created_at: new Date("2026-08-11T08:00:00.000Z"),
      updated_at: new Date("2026-08-11T08:00:00.000Z"),
      item_count: 1, ordered_qty: 1, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 1,
      items: [{
        slug: "po-free-sample-item",
        ...DETAIL_ITEM_FIELDS,
        ordered_qty: 1, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 1,
        manual_qty: 1, unit_price: 0, unit_price_idr: 0, line_total: 0, line_total_idr: 0,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
      }],
      receipts: [], timeline: [],
    });

    expect(detail.items?.[0]?.unit_price).toBe(0);
  });

  test("accepts estimated arrival dates on regular PO items", () => {
    const itemSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
    const item = {
      slug: "po-item-a",
      ...DETAIL_ITEM_FIELDS,
      ordered_qty: 100, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 100,
      manual_qty: 100, unit_price: 45_000, unit_price_idr: 45_000, line_total: 4_500_000, line_total_idr: 4_500_000,
      expected_delivery_date: null, estimated_arrival_date: new Date("2026-08-18T00:00:00.000Z"),
      notes: null, override_reason: null, allocations: [],
    };

    expect(itemSchema.parse(item).estimated_arrival_date).toEqual(
      new Date("2026-08-18T00:00:00.000Z"),
    );
    expect(itemSchema.parse({ ...item, estimated_arrival_date: null }).estimated_arrival_date).toBeNull();
  });

});

describe("purchase order charge & payment enums", () => {
  test("charge type accepts PERCENT and FIXED only", () => {
    expect(PurchaseOrderChargeTypeEnumSchema.safeParse("PERCENT").success).toBe(true);
    expect(PurchaseOrderChargeTypeEnumSchema.safeParse("FIXED").success).toBe(true);
    expect(PurchaseOrderChargeTypeEnumSchema.safeParse("DISCOUNT").success).toBe(false);
  });

  test("charge treatment has the five values, DISCOUNT last (po-discount G12)", () => {
    expect(PurchaseChargeTreatmentEnumSchema.options).toEqual(["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE", "DISCOUNT"]);
  });

  test("aggregate payment status has three states", () => {
    for (const value of ["UNPAID", "PARTIALLY_PAID", "PAID"]) {
      expect(PurchaseOrderPaymentStatusEnumSchema.safeParse(value).success).toBe(true);
    }
    expect(PurchaseOrderPaymentStatusEnumSchema.safeParse("OVERDUE").success).toBe(false);
  });

  test("per-term status has two states", () => {
    expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("UNPAID").success).toBe(true);
    expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("PAID").success).toBe(true);
    expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("PARTIALLY_PAID").success).toBe(false);
  });

  test("change type gains the two new audit kinds", () => {
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERMS_AMENDED").success).toBe(true);
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERM_PAID").success).toBe(true);
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERM_UNPAID").success).toBe(true);
  });
});

describe("PurchaseOrderChargeInputSchema", () => {
  const percentCharge = { label: "PPN", charge_type: "PERCENT", percent_value: 11, category_slug: "ppn-lokal-11" };
  const fixedCharge = { label: "Ongkir", charge_type: "FIXED", fixed_amount: 250000, category_slug: "freight" };

  test("accepts percent and fixed charges", () => {
    expect(PurchaseOrderChargeInputSchema.safeParse(percentCharge).success).toBe(true);
    expect(PurchaseOrderChargeInputSchema.safeParse(fixedCharge).success).toBe(true);
  });

  test("rejects invalid charge shape", () => {
    expect(PurchaseOrderChargeInputSchema.safeParse({ ...percentCharge, label: "   " }).success).toBe(false);
    expect(PurchaseOrderChargeInputSchema.safeParse({ label: "PPN", charge_type: "PERCENT", category_slug: "ppn-lokal-11" }).success).toBe(false);
    expect(PurchaseOrderChargeInputSchema.safeParse({ ...percentCharge, fixed_amount: 1000 }).success).toBe(false);
    expect(PurchaseOrderChargeInputSchema.safeParse({ ...fixedCharge, fixed_amount: 0 }).success).toBe(false);
  });
});

describe("PurchaseOrderPaymentTermInputSchema", () => {
  const base = {
    supplier_slug: "sup-1",
    items: [{ item_id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", unit_id: 3, ordered_qty: 10, manual_qty: 10, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
  };

  test("requires a positive percent and absolute due date", () => {
    expect(PurchaseOrderPaymentTermInputSchema.safeParse({ percent_of_total: 30, due_date: "2026-10-01" }).success).toBe(true);
    expect(PurchaseOrderPaymentTermInputSchema.safeParse({ percent_of_total: 0, due_date: "2026-10-01" }).success).toBe(false);
    expect(PurchaseOrderPaymentTermInputSchema.safeParse({ percent_of_total: 30 }).success).toBe(false);
  });

  test("payment terms must total exactly 100 percent when supplied", () => {
    expect(RequestPurchaseOrderSchema.safeParse({ ...base, items: [{ ...base.items[0], manual_reason: "Penyesuaian kebutuhan" }], payment_terms: [
      { percent_of_total: 30, due_date: "2026-10-01" },
      { percent_of_total: 70, due_date: "2026-11-01" },
    ] }).success).toBe(true);
    expect(RequestPurchaseOrderSchema.safeParse({ ...base, payment_terms: [
      { percent_of_total: 30, due_date: "2026-10-01" },
    ] }).success).toBe(false);
    expect(RequestPurchaseOrderSchema.safeParse(base).success).toBe(true);
  });
});

describe("pay endpoint and response contracts", () => {
  test("validates the payment status query", () => {
    expect(QueryPurchaseOrderSchema.safeParse({ payment_status: "UNPAID" }).success).toBe(true);
    expect(QueryPurchaseOrderSchema.safeParse({ payment_status: "OVERDUE" }).success).toBe(false);
  });

  test("parses charge and payment term responses", () => {
    expect(PurchaseOrderChargeResponseSchema.parse({
      slug: "poc-1", label: "PPN", charge_type: "PERCENT", percent_value: 11,
      amount: 110000, amount_idr: 110000,
      category: { slug: "ppn-lokal-11", name: "PPN Lokal 11%" }, treatment: "INPUT_VAT", billed_by: "SUPPLIER",
    }).amount).toBe(110000);
    expect(PurchaseOrderPaymentTermResponseSchema.parse({
      slug: "pot-1", percent_of_total: 30, due_date: "2026-10-01", amount: 330000,
      amount_idr: 330000, status: "UNPAID", paid_at: null,
    }).status).toBe("UNPAID");
  });

  test("parses new timeline entries using the existing timeline wire shape", () => {
    expect(PurchaseOrderTimelineEntrySchema.parse({
      type: "PAYMENT_TERMS_AMENDED", reason: "reschedule", actor: "ops@test", created_at: "2026-09-03T00:00:00.000Z",
      before: { version: 1, term_count: 1 }, after: { version: 2, term_count: 2 },
    }).type).toBe("PAYMENT_TERMS_AMENDED");
    expect(PurchaseOrderTimelineEntrySchema.parse({
      type: "PAYMENT_TERM_PAID", reason: null, actor: "ops@test", created_at: "2026-09-03T00:00:00.000Z",
      before: { version: 1 }, after: { version: 2, term_slug: "pot-1", amount: 330000 },
    }).type).toBe("PAYMENT_TERM_PAID");
  });

  test("requires non-null paid snapshot and nonblank reason for unpay timeline", () => {
    const valid = {
      type: "PAYMENT_TERM_UNPAID",
      reason: "Kesalahan input pembayaran",
      actor: "ops@test",
      created_at: "2026-09-03T00:00:00.000Z",
      before: {
        version: 1,
        term_slug: "pot-1",
        amount: 330000,
        paid_at: "2026-09-02T00:00:00.000Z",
        paid_by: "cashier@test",
      },
      after: { version: 2 },
    };
    expect(PurchaseOrderTimelineEntrySchema.safeParse(valid).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...valid, reason: " " }).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({
      ...valid,
      before: { ...valid.before, paid_at: null },
    }).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({
      ...valid,
      before: { ...valid.before, paid_by: null },
    }).success).toBe(false);
  });

  test("provides category-specific pay permissions", () => {
    expect(PERMISSIONS.purchase.fragrancePay).toBe("purchase:po:fragrance:pay");
    expect(PERMISSIONS.purchase.importPay).toBe("purchase:po:import:pay");
    expect(PERMISSIONS.purchase.localPay).toBe("purchase:po:local:pay");
  });
});

describe("Purchase Order approval Phase 1 contract", () => {
  const submittedAt = new Date("2026-09-22T08:00:00.000Z");
  const basePendingResponse = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-pending-1",
    po_number: null,
    supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
    category: "LOCAL" as const,
    source: "MANUAL" as const,
    status: "PENDING_APPROVAL" as const,
    currency: "IDR" as const,
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_history_id: null,
    rate_locked: false,
    version: 2,
    po_date: new Date("2026-09-22T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    total_amount: 1000,
    total_amount_idr: 1000,
    supplier_payable_amount: 1000,
    supplier_payable_amount_idr: 1000,
    payment_status: "UNPAID" as const,
    ordered_by: null,
    ordered_at: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "staff@test.local",
    updated_by: "staff@test.local",
    created_at: new Date("2026-09-22T07:00:00.000Z"),
    updated_at: submittedAt,
    item_count: 1,
    ordered_qty: 1,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 1,
  };

  test("parses approval inbox defaults and strict query boundaries", () => {
    expect(QueryPurchaseOrderApprovalSchema.parse({})).toEqual({
      page: 1,
      take: 25,
      sort_by: "submitted_at",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderApprovalSchema.parse({ page: "3", take: "50" })).toMatchObject({
      page: 3,
      take: 50,
    });
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ take: "100000" }).success).toBe(false);
    expect(QueryPurchaseOrderApprovalSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ page: "-1" }).success).toBe(false);
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ sort_by: "total_amount;DROP TABLE" }).success).toBe(false);
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ status: "HACKED" }).success).toBe(false);
  });

  test("corrects the approval timeline union", () => {
    const submitted = PurchaseOrderTimelineEntrySchema.parse({
      type: "SUBMITTED",
      reason: null,
      actor: "staff@test.local",
      created_at: submittedAt,
      before: { status: "DRAFT", version: 1 },
      after: { status: "PENDING_APPROVAL", version: 2 },
    });
    expect("po_number" in submitted.after).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({
      type: "APPROVED",
      reason: null,
      actor: "kepala@test.local",
      created_at: submittedAt,
      before: { status: "PENDING_APPROVAL", version: 2 },
      after: { status: "ORDERED", version: 3, po_number: "" },
    }).success).toBe(false);
    const approved = PurchaseOrderTimelineEntrySchema.parse({
      type: "APPROVED",
      reason: null,
      actor: "kepala@test.local",
      created_at: submittedAt,
      before: { status: "PENDING_APPROVAL", version: 2 },
      after: { status: "ORDERED", version: 3, po_number: "PO-202609-0001" },
    });
    expect(approved.type).toBe("APPROVED");
    if (approved.type === "APPROVED") {
      expect(approved.after.po_number).toBe("PO-202609-0001");
    }
    expect(PurchaseOrderTimelineEntrySchema.safeParse({
      type: "ORDERED",
      reason: null,
      actor: "kepala@test.local",
      created_at: submittedAt,
      before: { status: "DRAFT", version: 1 },
      after: { status: "ORDERED", version: 2, po_number: "PO-202609-0001" },
    }).success).toBe(false);
  });

  test("parses detail-only approval history fields", () => {
    const omitted = ResponsePurchaseOrderSchema.parse(basePendingResponse);
    expect(omitted.approvals).toBeUndefined();
    expect(omitted.pending_submission).toBeUndefined();

    const parsed = ResponsePurchaseOrderSchema.parse({
      ...basePendingResponse,
      pending_submission: {
        submitted_by: "staff@test.local",
        submitted_at: submittedAt.toISOString(),
        submission_no: 1,
      },
      approvals: [{
        id: "approval-1",
        submission_no: 1,
        po_version: 2,
        submitted_by: "staff@test.local",
        submitted_at: submittedAt,
        decision: "PENDING",
        decided_by: null,
        decided_at: null,
        reason: null,
        created_at: submittedAt,
        corrections: [{
          id: "correction-1",
          scope: "PO_HEADER",
          field: null,
          anchor_sort_order: null,
          anchor_label: null,
          previous_value: null,
          suggested_value: null,
          reason: "Mohon lengkapi catatan",
          status: "OPEN",
          outcome: null,
          outcome_value: null,
          is_legacy: true,
          addressed_at: null,
          created_at: submittedAt,
        }],
      }],
    });
    expect(parsed.pending_submission?.submitted_at).toBeInstanceOf(Date);
    expect(parsed.approvals?.[0]?.corrections[0]?.status).toBe("OPEN");
    expect(ResponsePurchaseOrderSchema.parse({ ...basePendingResponse, pending_submission: null }).pending_submission).toBeNull();
  });

  test("rate lock header keys are required; the old correction count is dropped", () => {
    const { rate_locked: _rateLocked, ...withoutRateLocked } = basePendingResponse;
    expect(ResponsePurchaseOrderSchema.safeParse(withoutRateLocked).success).toBe(false);
    const { exchange_rate_history_id: _snapshot, ...withoutSnapshot } = basePendingResponse;
    expect(ResponsePurchaseOrderSchema.safeParse(withoutSnapshot).success).toBe(false);
    const parsed = ResponsePurchaseOrderSchema.parse({ ...basePendingResponse, open_correction_count: 2 });
    expect("open_correction_count" in parsed).toBe(false);
  });

  test("list row accepts correction_requested, rate_locked and exchange_rate_history_id", () => {
    const row = { ...basePendingResponse, correction_requested: true, rate_locked: false, exchange_rate_history_id: null };
    const parsed = ResponsePurchaseOrderSchema.parse(row);
    // The header schema strips unknown keys, so assert the values survive parsing.
    expect(parsed.correction_requested).toBe(true);
    expect(parsed.rate_locked).toBe(false);
    expect(parsed.exchange_rate_history_id).toBeNull();
  });
});

describe("Purchase Order line contract", () => {
  const validLine = {
    po: {
      slug: "po-a",
      po_number: "PO-202609-0001",
      category: "LOCAL",
      status: "ORDERED",
      currency: "IDR",
      po_date: "2026-09-10T00:00:00.000Z",
      supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    },
    line: {
      slug: "poi-a",
      ...ITEM_LINE_FIELDS,
      ordered_qty: 100,
      net_received_qty: 40,
      missing_qty: 10,
      cancelled_qty: 0,
      open_qty: 50,
      unit_price: 1000,
      unit_price_idr: 1000,
      line_total: 100000,
      line_total_idr: 100000,
      expected_delivery_date: null,
      estimated_arrival_date: "2026-09-17T00:00:00.000Z",
      notes: null,
    },
    continues_from_previous: false,
    continues_on_next: true,
  };

  test("requires a lifecycle status and parses URL numbers", () => {
    expect(QueryPurchaseOrderLineSchema.parse({ status: "ORDERED", page: "2", take: "50" }))
      .toMatchObject({ status: "ORDERED", page: 2, take: 50 });
    expect(QueryPurchaseOrderLineSchema.safeParse({}).success).toBe(false);
  });

  test("accepts every table page size up to 500", () => {
    expect(QueryPurchaseOrderLineSchema.parse({ status: "ORDERED", take: "500" }).take).toBe(500);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", take: "501" }).success).toBe(false);
  });

  test.each(["DRAFT", "PENDING_APPROVAL"])("rejects non-lifecycle status %p", (status) => {
    expect(QueryPurchaseOrderLineSchema.safeParse({ status }).success).toBe(false);
  });

  test("rejects scope, unknown fields and take above 500", () => {
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", scope: "draft" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", foo: "bar" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", take: "501" }).success).toBe(false);
  });

  test("accepts every PO list filter except scope", () => {
    expect(QueryPurchaseOrderLineSchema.parse({
      status: "PARTIALLY_RECEIVED", search: "abc", category: "IMPORT", supplier_slug: "sup",
      item_id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f",
      po_month: "9", po_year: "2026", sort_by: "po_number", sort_order: "asc", payment_status: "UNPAID",
    })).toMatchObject({ status: "PARTIALLY_RECEIVED", po_month: 9, po_year: 2026, sort_by: "po_number" });
  });

  test("the line list refuses the old rm_slug filter (strict, BR18)", () => {
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", rm_slug: "rm" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", item_id: "rm" }).success).toBe(false);
  });

  test("parses a valid line row into dates", () => {
    const parsed = ResponsePurchaseOrderLineSchema.parse(validLine);
    expect(parsed.po.po_date).toBeInstanceOf(Date);
    expect(parsed.line.estimated_arrival_date).toBeInstanceOf(Date);
  });

  test("keeps every PO list filter except scope and tab so the item view never drops one", () => {
    // tab is a status tab of the PO list (draft-po-management BR1); the item view has its own required status.
    const listKeys = Object.keys(QueryPurchaseOrderSchema.shape).filter((key) => key !== "scope" && key !== "tab").sort();
    expect(Object.keys(QueryPurchaseOrderLineSchema.shape).sort()).toEqual(listKeys);
  });

  test("rejects unknown fields inside nested item and supplier objects", () => {
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, line: { ...validLine.line, item: { ...validLine.line.item, cost: 1 } } }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, po: { ...validLine.po, supplier: { ...validLine.po.supplier, email: "x" } } }).success).toBe(false);
  });

  test("rejects unknown fields and detail-only line fields", () => {
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, extra: 1 }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, line: { ...validLine.line, allocations: [] } }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, po: { ...validLine.po, total_amount: 1 } }).success).toBe(false);
  });
});

describe("AMENDED timeline audit", () => {
  const entry = (before: object, after: object) => ({
    type: "AMENDED", reason: "Revisi", actor: "a@x.id", created_at: "2026-10-13T00:00:00.000Z", before, after,
  });

  test("legacy ETA-only rows still parse", () => {
    expect(PurchaseOrderTimelineEntrySchema.safeParse(entry(
      { version: 2, expected_delivery_date: null },
      { version: 3, expected_delivery_date: "2026-11-02T00:00:00.000Z" },
    )).success).toBe(true);
  });

  test("price, currency, charge and total snapshots parse", () => {
    const parsed = PurchaseOrderTimelineEntrySchema.safeParse(entry(
      { version: 2, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, exchange_rate_history_id: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
        items: [{ item_slug: "poi-1", sku: "RM-ETH", item_name: "Ethanol", unit_name: "L", unit_price: 12.5 }],
        charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 165 }],
        subtotal_amount: 1500, total_amount: 1665, total_amount_idr: 26640000 },
      { version: 3, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, exchange_rate_history_id: null,
        items: [{ item_slug: "poi-1", sku: "RM-ETH", item_name: "Ethanol", unit_name: "L", unit_price: 200000 }],
        charges: [], subtotal_amount: 24000000, total_amount: 24000000, total_amount_idr: 24000000 },
    ));
    expect(parsed.success).toBe(true);
  });

  test("PurchaseOrderAmendAuditSchema rejects unknown keys", () => {
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 1, expected_delivery_date: null, qty: 4 }).success).toBe(false);
  });

  test("detail supplier currency is optional", () => {
    expect(ResponsePurchaseOrderSchema.shape.supplier.safeParse({ slug: "s", code: "S", name: "Sup" }).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.shape.supplier.safeParse({ slug: "s", code: "S", name: "Sup", currency: "USD" }).success).toBe(true);
  });
});

describe("charge category contract", () => {
  test("charge input requires category_slug", () => {
    const result = PurchaseOrderChargeInputSchema.safeParse({ label: "Freight", charge_type: "FIXED", fixed_amount: 10 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("category_slug");
    expect(PurchaseOrderChargeInputSchema.safeParse({ label: "Freight", charge_type: "FIXED", fixed_amount: 10, category_slug: "freight" }).success).toBe(true);
  });
  test("charge response carries category snapshot", () => {
    expect(PurchaseOrderChargeResponseSchema.safeParse({ slug: "poc-1", label: "Freight", charge_type: "FIXED", percent_value: null, amount: 10, amount_idr: 10 }).success).toBe(false);
    expect(PurchaseOrderChargeResponseSchema.parse({ slug: "poc-1", label: "Freight", charge_type: "FIXED", percent_value: null, amount: 10, amount_idr: 10, category: { slug: "freight", name: "Freight" }, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }).billed_by).toBe("THIRD_PARTY");
  });
  test("PO response requires supplier payable and accepts an optional breakdown", () => {
    const valid = {
      ...WO_SINGLE_APPROVAL_FIELDS,
      slug: "po-1", po_number: null, supplier: { slug: "s", code: "S", name: "S" }, category: "LOCAL", source: "MANUAL", status: "DRAFT",
      currency: "IDR", exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 1,
      po_date: "2026-10-14T00:00:00.000Z", expected_delivery_date: null, notes: null, subtotal_amount: 100, subtotal_amount_idr: 100,
      total_amount: 100, total_amount_idr: 100, supplier_payable_amount: 100, supplier_payable_amount_idr: 100, payment_status: "UNPAID",
      ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null, created_by: "a", updated_by: "a",
      created_at: "2026-10-14T00:00:00.000Z", updated_at: "2026-10-14T00:00:00.000Z", item_count: 0, ordered_qty: 0,
      net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    };
    const { supplier_payable_amount: _a, supplier_payable_amount_idr: _b, ...withoutPayable } = valid;
    expect(ResponsePurchaseOrderSchema.safeParse(withoutPayable).success).toBe(false);
    const parsed = ResponsePurchaseOrderSchema.parse({ ...valid,
      charge_breakdown: { third_party: { amount: 0, amount_idr: 0 }, landed_cost: { amount: 100, amount_idr: 100 }, input_vat: { amount: 0, amount_idr: 0 }, prepaid_tax: { amount: 0, amount_idr: 0 }, period_expense: { amount: 0, amount_idr: 0 } } });
    expect(parsed.charge_breakdown?.landed_cost.amount).toBe(100);
  });
  test("AMENDED audit keeps accepting legacy charge entries and the new category fields", () => {
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 2, expected_delivery_date: null, charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, amount: 2000 }] }).success).toBe(true);
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 2, expected_delivery_date: null, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
      charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 500, category_name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] }).success).toBe(true);
  });
});

describe("payment term documents on the PO contract", () => {
  const term = { slug: "pot-1", percent_of_total: 100, due_date: "2026-11-01", amount: 1000, amount_idr: 1000, status: "UNPAID", paid_at: null };
  test("documents are optional on a term", () => {
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse(term).success).toBe(true);
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse({ ...term, documents: [{
      slug: "potd-1", term_slug: "pot-1", document_type: "SUPPLIER_INVOICE", title: "INV", original_name: "inv.pdf",
      mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z",
    }] }).success).toBe(true);
  });
  test("document timeline entries parse", () => {
    const after = { version: 4, term_slug: "pot-1", document_slug: "potd-1", document_type: "PAYMENT_PROOF", title: "Bukti" };
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah", actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: null, actor: "u", created_at: "2026-10-14T03:00:00.000Z", before: { version: 4 }, after }).success).toBe(false);
  });
});

describe("QC supplier coverage summary on PO responses (additive)", () => {
  const qc = {
    active_incoming_qty: 0, received_qc_qty: 100, count_adjustment_qty: -2, in_qc_qty: 93,
    supplier_received_qty: 98, legacy_settled_missing_qty: 0, supplier_open_qty: 2,
  };
  const order = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-qc", po_number: "PO-202610-0001",
    supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
    category: "LOCAL" as const, source: "MANUAL" as const, status: "PARTIALLY_RECEIVED" as const,
    currency: "IDR" as const, exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 7, po_date: new Date("2026-10-01T00:00:00.000Z"), expected_delivery_date: null, notes: null,
    subtotal_amount: 100, subtotal_amount_idr: 100, total_amount: 100, total_amount_idr: 100,
    supplier_payable_amount: 100, supplier_payable_amount_idr: 100, payment_status: "UNPAID" as const,
    ordered_by: "buyer@test.local", ordered_at: new Date("2026-10-01T09:00:00.000Z"), cancelled_by: null, cancelled_at: null,
    created_by: "buyer@test.local", updated_by: "buyer@test.local", created_at: new Date("2026-10-01T08:00:00.000Z"),
    updated_at: new Date("2026-10-06T09:00:00.000Z"), item_count: 1,
    ordered_qty: 100, net_received_qty: 100, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
  };
  const item = {
    slug: "poi-qc", ...DETAIL_ITEM_FIELDS,
    ordered_qty: 100, net_received_qty: 100, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    manual_qty: 100, unit_price: 1, unit_price_idr: 1, line_total: 100, line_total_idr: 100,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
  };

  test("a count shortage is a signed adjustment; supplier open quantity stays nonnegative", () => {
    expect(PurchaseOrderQCSummarySchema.parse(qc).count_adjustment_qty).toBe(-2);
    expect(PurchaseOrderQCSummarySchema.safeParse({ ...qc, supplier_open_qty: -1 }).success).toBe(false);
    expect(PurchaseOrderQCSummarySchema.safeParse({ ...qc, in_qc_qty: 1.001 }).success).toBe(false);
    expect(PurchaseOrderQCSummarySchema.safeParse({ ...qc, count_adjustment_qty: 0.005 }).success).toBe(false);
  });

  test("PO header and items accept the QC summary and keep parsing without it", () => {
    expect(ResponsePurchaseOrderSchema.safeParse({ ...order, items: [item] }).success).toBe(true);
    const parsed = ResponsePurchaseOrderSchema.parse({ ...order, qc, items: [{ ...item, qc }] });
    expect(parsed.qc?.supplier_open_qty).toBe(2);
    expect(parsed.items?.[0]?.qc?.received_qc_qty).toBe(100);
  });

  test("receipt summaries link the QC Incoming and lot when present", () => {
    const receipt = {
      slug: "receipt-a", receipt_number: "RCV-202610-0001", type: "RECEIPT" as const,
      warehouse: { slug: "gudang-qc", name: "Gudang QC" }, receipt_date: new Date("2026-10-05T00:00:00.000Z"),
      original_receipt_slug: null, created_by: "qc@test.local", created_at: new Date("2026-10-05T02:00:00.000Z"),
      items: [{
        slug: "receipt-item-a", po_item_slug: "poi-qc", ...ITEM_LINE_FIELDS,
        type: "RECEIPT" as const, qty: 100, missing_qty: 0, over_receipt_reason: null, reversal_reason: null,
        reversal_of_item_slug: null, reversed_by_item_slug: null, is_reversible: false,
        created_by: "qc@test.local", created_at: new Date("2026-10-05T02:00:00.000Z"),
      }],
    };
    expect(ResponsePurchaseOrderSchema.safeParse({ ...order, receipts: [receipt] }).success).toBe(true);
    const parsed = ResponsePurchaseOrderSchema.parse({
      ...order,
      receipts: [{
        ...receipt,
        qc_incoming: { slug: "incoming-a", incoming_number: "QCI-202610-0001" },
        items: receipt.items.map((row) => ({ ...row, qc_lot: { slug: "lot-a", lot_code: "LOT-202610-0001" }, count_adjustment_qty: -2 })),
      }],
    });
    expect(parsed.receipts?.[0]?.qc_incoming?.incoming_number).toBe("QCI-202610-0001");
    expect(parsed.receipts?.[0]?.items[0]?.count_adjustment_qty).toBe(-2);
  });

  test("PO line accepts the QC summary and keeps parsing without it", () => {
    const line = {
      po: {
        slug: "po-qc", po_number: "PO-202610-0001", category: "LOCAL", status: "PARTIALLY_RECEIVED", currency: "IDR",
        po_date: "2026-10-01T00:00:00.000Z", supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
      },
      line: {
        slug: "poi-qc", ...ITEM_LINE_FIELDS,
        ordered_qty: 100, net_received_qty: 98, missing_qty: 0, cancelled_qty: 0, open_qty: 2,
        unit_price: 1, unit_price_idr: 1, line_total: 100, line_total_idr: 100,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null,
      },
      continues_from_previous: false, continues_on_next: false,
    };
    expect(ResponsePurchaseOrderLineSchema.safeParse(line).success).toBe(true);
    expect(ResponsePurchaseOrderLineSchema.parse({ ...line, line: { ...line.line, qc } }).line.qc?.count_adjustment_qty).toBe(-2);
  });
});

describe("ResponsePurchaseOrderSchema viewer_can_decide (#110)", () => {
  const field = ResponsePurchaseOrderSchema.shape.viewer_can_decide;

  test("accepts a boolean from the detail endpoint", () => {
    expect(field.safeParse(true).success).toBe(true);
    expect(field.safeParse(false).success).toBe(true);
  });

  test("stays optional so list items omit it", () => {
    expect(field.safeParse(undefined).success).toBe(true);
  });

  test("rejects a non-boolean value", () => {
    expect(field.safeParse("yes").success).toBe(false);
  });
});

describe("po-draft-idempotency contract (N1, BR1, BR11)", () => {
  const key = "4f42e875-6912-4239-a98e-e589e9240564";

  test("the base request keeps a UUID idempotency_key", () => {
    const parsed = RequestPurchaseOrderSchema.parse({ ...manualDraft, idempotency_key: key });

    expect(parsed.idempotency_key).toBe(key);
  });

  test("the base request refuses a non-UUID idempotency_key", () => {
    const result = RequestPurchaseOrderSchema.safeParse({ ...manualDraft, idempotency_key: "not-a-uuid" });

    expect(result.success).toBe(false);
  });

  test("the base request keeps the key optional, so replace and cancel do not need it", () => {
    const parsed = RequestPurchaseOrderSchema.parse(manualDraft);

    expect("idempotency_key" in parsed).toBe(false);
  });

  test("the PO error codes include WORK_ORDER_ALLOCATION_OVERFLOW", () => {
    expect(PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW).toBe("WORK_ORDER_ALLOCATION_OVERFLOW");
  });
});

describe("receipt flow additive PO detail fields", () => {
  const quantities = { shipped_qty: 100, in_qc_qty: 20, received_qty: 30, open_qty: 50 };
  const followup = {
    slug: "rf-a", po_item_slug: "poi-a", lot_code: "LOT-202611-0001", qc_incoming_code: "QCI-202611-0001",
    reject_qty: 10, qc_reason: "Kemasan rusak", defects: [], status: "PENDING", outcome: null, reason: null,
    decided_by: null, decided_at: null, voided_by: null, voided_at: null, voided_reason: null, viewer_can_follow_up: true,
  };

  test("the four item quantities are keyed by item slug at PO level, so the strict item schema keeps its keys (L034)", () => {
    const quantitiesSchema = ResponsePurchaseOrderSchema.shape.item_quantities;
    expect(quantitiesSchema.parse({ "poi-a": quantities })).toEqual({ "poi-a": quantities });
    expect(quantitiesSchema.parse(null)).toBeNull();
    expect(quantitiesSchema.parse(undefined)).toBeUndefined();
    expect(quantitiesSchema.safeParse({ "poi-a": { ...quantities, open_qty: -1 } }).success).toBe(false);
    const itemSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
    expect("in_qc_qty" in itemSchema.shape).toBe(false);
  });

  test("reject_followups is optional and parses PENDING, DONE, and VOIDED rows", () => {
    const schema = ResponsePurchaseOrderSchema.shape.reject_followups;
    expect(schema.parse(undefined)).toBeUndefined();
    const rows = schema.unwrap().parse([
      followup,
      { ...followup, slug: "rf-b", status: "DONE", outcome: "REPLACE", reason: "Ganti", decided_by: "buyer@test.local", decided_at: "2026-11-21T02:00:00.000Z" },
      { ...followup, slug: "rf-c", status: "VOIDED", voided_by: "qc@test.local", voided_at: "2026-11-22T02:00:00.000Z", voided_reason: "Salah putusan" },
    ]);
    expect(rows.map((row) => row.status)).toEqual(["PENDING", "DONE", "VOIDED"]);
    expect(schema.safeParse([{ ...followup, status: "OPEN" }]).success).toBe(false);
  });

  test("destination_warehouse_slug stays accepted in the request (deprecated, ignored by the server)", () => {
    expect(RequestPurchaseOrderSchema.safeParse({ destination_warehouse_slug: "gudang-rm" }).success).toBe(true);
    expect(RequestPurchaseOrderSchema.safeParse({}).success).toBe(true);
  });
});

const messagesAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string): string[] =>
  result.success ? [] : (result.error?.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message) ?? []);

describe("Catatan messages of the PO request reason fields (BR8, AC12)", () => {
  const line = RequestPurchaseOrderSchema.shape.items.unwrap().element;
  const lineBase = { item_id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", unit_id: 3, ordered_qty: 1, manual_qty: 0, unit_price: 1, allocations: [] };
  const long = "x".repeat(501);

  test.each([
    ["manual_reason", "Catatan qty beda WO tidak boleh kosong", "Catatan qty beda WO maksimal 500 karakter"],
    ["override_reason", "Catatan override harga tidak boleh kosong", "Catatan override harga maksimal 500 karakter"],
  ])("the line field %s has Catatan messages", (field, empty, tooLong) => {
    expect(messagesAt(line.safeParse({ ...lineBase, [field]: "  " }), field)).toEqual([empty]);
    expect(messagesAt(line.safeParse({ ...lineBase, [field]: 5 }), field)).toEqual([empty]);
    expect(messagesAt(line.safeParse({ ...lineBase, [field]: long }), field)).toEqual([tooLong]);
    expect(line.safeParse({ ...lineBase, [field]: null }).success).toBe(true);
    expect(line.safeParse(lineBase).success).toBe(true);
  });

  // A missing reason on the route schema (`.required()` wraps the field in a nonoptional check) keeps the Zod default
  // text, because `.required()` takes no message. The plan did not foresee this (see the ledger of T4).
  test("the cancel reason (required by the route) says Catatan pembatalan wajib diisi when empty", () => {
    const cancel = RequestPurchaseOrderSchema.pick({ expected_version: true, reason: true }).required();
    expect(messagesAt(cancel.safeParse({ expected_version: 1, reason: " " }), "reason")).toEqual(["Catatan pembatalan wajib diisi"]);
    expect(messagesAt(cancel.safeParse({ expected_version: 1, reason: long }), "reason")).toEqual(["Catatan pembatalan maksimal 500 karakter"]);
  });

  test("the delete reason is optional, and an empty or long one has Catatan penghapusan messages", () => {
    expect(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1 }).success).toBe(true);
    expect(messagesAt(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: " " }), "reason")).toEqual(["Catatan penghapusan tidak boleh kosong"]);
    expect(messagesAt(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: long }), "reason")).toEqual(["Catatan penghapusan maksimal 500 karakter"]);
  });

  // A3-R2-F1 (BR17, AB6, S26): a reason of Unicode control or line separator characters is no reason; inside a text they are removed.
  test("the delete reason loses every Unicode control and line separator character before the check", () => {
    for (const bad of ["\u0007", "\u0085", "\u2028", "\u2029", " \u0085\u2028 ", "\u007f", "\u009f"]) {
      expect(messagesAt(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: bad }), "reason")).toEqual(["Catatan penghapusan tidak boleh kosong"]);
    }
    const parsed = RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: "Salah\u0085 supplier\u2028 lagi" });
    expect(parsed.success && parsed.data.reason).toBe("Salah supplier lagi");
    expect(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: null }).success).toBe(true);
  });

});

describe("PO number edit additions (T4: BR2, BR3, BR6, BR11, BR12)", () => {
  test("number_change_block accepts the three block reasons and null, and may be absent", () => {
    const field = ResponsePurchaseOrderSchema.shape.number_change_block;
    for (const value of ["STATUS", "HAS_RECEIPT", "HAS_QC_INCOMING", null, undefined]) {
      expect(field.safeParse(value).success).toBe(true);
    }
    expect(field.safeParse("OTHER").success).toBe(false);
  });

  test("po_date_rule accepts both kinds and may be absent", () => {
    const field = ResponsePurchaseOrderSchema.shape.po_date_rule;
    expect(field.safeParse({ kind: "WO_MONTH", month: 10, year: 2026 }).success).toBe(true);
    expect(field.safeParse({ kind: "UP_TO_MONTH", month: 11, year: 2026 }).success).toBe(true);
    expect(field.safeParse(undefined).success).toBe(true);
    expect(field.safeParse({ kind: "WO_MONTH", month: 13, year: 2026 }).success).toBe(false);
    expect(field.safeParse({ kind: "ANY", month: 10, year: 2026 }).success).toBe(false);
  });

  test("retired_po_numbers is a list of strings and may be absent", () => {
    const field = ResponsePurchaseOrderSchema.shape.retired_po_numbers;
    expect(field.safeParse(["PO-202610-0013"]).success).toBe(true);
    expect(field.safeParse([]).success).toBe(true);
    expect(field.safeParse(undefined).success).toBe(true);
    expect(field.safeParse([1]).success).toBe(false);
  });

  test("the amend audit side carries po_date and po_number when they changed", () => {
    const parsed = PurchaseOrderAmendAuditSchema.safeParse({
      version: 3,
      expected_delivery_date: null,
      po_date: "2026-10-15T00:00:00.000Z",
      po_number: "PO-202610-0013",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error("Expected the audit side to parse");
    expect(parsed.data.po_date).toEqual(new Date("2026-10-15T00:00:00.000Z"));
    expect(parsed.data.po_number).toBe("PO-202610-0013");
  });

  test("the amend audit side still parses without po_date and po_number", () => {
    expect(PurchaseOrderAmendAuditSchema.safeParse({ version: 2, expected_delivery_date: null }).success).toBe(true);
  });
});

describe("PO number format additions (T4: BR2, BR6, BR8, BR14)", () => {
  test("number_series accepts a general and a fragrance series, null, and absence (H06, AC69)", () => {
    const field = ResponsePurchaseOrderSchema.shape.number_series;
    for (const value of [{ prefix: "POL", format: "GENERAL" }, { prefix: "FOM", format: "FRAGRANCE" }, null, undefined]) {
      expect(field.safeParse(value).success).toBe(true);
    }
  });

  test("number_series refuses another format and a missing format", () => {
    const field = ResponsePurchaseOrderSchema.shape.number_series;
    expect(field.safeParse({ prefix: "POL", format: "DAILY" }).success).toBe(false);
    expect(field.safeParse({ prefix: "POL" }).success).toBe(false);
  });

  test("adds the three number codes to the PO lifecycle codes (api.md → Error cases)", () => {
    expect(PURCHASE_ORDER_ERROR_CODE).toMatchObject({
      PURCHASE_ORDER_NUMBER_TAKEN: "PURCHASE_ORDER_NUMBER_TAKEN",
      PURCHASE_ORDER_NUMBER_EXHAUSTED: "PURCHASE_ORDER_NUMBER_EXHAUSTED",
      PURCHASE_FRAGRANCE_PREFIX_NOT_SET: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET",
    });
  });
});

describe("PO decimal messages (BR10, AC16)", () => {
  test("quantity, rate, money, percent, and coverage refuse one decimal too many with the same messages", () => {
    const messagesOf = (result: { error?: { issues: { message: string }[] } }): string[] => result.error?.issues.map((issue) => issue.message) ?? [];
    expect(messagesOf(PurchaseQuantitySchema.safeParse(1.234))).toContain("Maksimal 2 angka desimal");
    expect(messagesOf(PurchaseExchangeRateSchema.safeParse(1.2345678))).toContain("Maksimal 6 angka desimal");
    expect(messagesOf(PurchaseNonnegativeDecimalSchema.safeParse(3.255))).toContain("Maksimal 2 angka desimal");
    expect(messagesOf(PurchaseOrderPaymentTermInputSchema.shape.percent_of_total.safeParse(12.345))).toContain("Maksimal 2 angka di belakang koma");
    expect(messagesOf(PurchaseOrderQCSummarySchema.shape.active_incoming_qty.safeParse(1.234))).toContain("Maksimal 2 angka desimal");
    expect(messagesOf(PurchaseOrderQCSummarySchema.shape.count_adjustment_qty.safeParse(-1.234))).toContain("Maksimal 2 angka desimal");
  });
});

describe("payment ledger contract (termin tracking S1)", () => {
  const createBody = {
    amount: 600, paid_on: "2026-12-11", note: "DP", expected_version: 3,
    idempotency_key: "11111111-1111-4111-8111-111111111111", term_slug: "pot-1",
  };

  test("accepts a payment create body and a string amount with 2 decimals", () => {
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse(createBody).success).toBe(true);
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, amount: "3000.01" }).success).toBe(true);
    const parsed = RequestPurchaseOrderPaymentCreateSchema.parse({ ...createBody, note: undefined });
    expect(parsed.paid_on).toBeInstanceOf(Date);
  });

  test("S12: the number path accepts only cents a double holds exactly; a string stays accepted to the column limit", () => {
    const parse = (amount: unknown) => RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, amount });
    expect(parse(1234.56).success).toBe(true);
    expect(parse(9999999999999.99).success).toBe(true);
    expect(parse(90071992547409.91).success).toBe(false);
    expect(parse(10000000000000).success).toBe(false);
    expect(parse(100000000000000.01).success).toBe(false);
    expect(parse("90071992547409.91").success).toBe(true);
    expect(parse("100000000000000.01").success).toBe(true);
  });

  test("AC6: refuses amount 0, a negative amount, more than 2 decimals, and a non-number", () => {
    for (const amount of [0, -5, 1.234, "0", "-5", "1.234", "abc", "", null]) {
      expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, amount }).success).toBe(false);
    }
  });

  test("requires expected_version, idempotency_key (uuid), and paid_on", () => {
    for (const key of ["expected_version", "idempotency_key", "paid_on", "amount"] as const) {
      const { [key]: _omit, ...rest } = createBody;
      expect(RequestPurchaseOrderPaymentCreateSchema.safeParse(rest).success).toBe(false);
    }
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, expected_version: 0 }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, paid_on: "not-a-date" }).success).toBe(false);
  });

  test("keeps the note optional and at most 500 characters", () => {
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, note: "x".repeat(500) }).success).toBe(true);
    expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, note: "x".repeat(501) }).success).toBe(false);
  });

  test("AB1: the create body is strict: term amounts, a term state, or an IDR amount are refused", () => {
    for (const extra of [
      { terms: [{ amount: 1 }] }, { term_amounts: [1] }, { status: "PAID" }, { amount_idr: 1000 }, { source: "LEGACY" }, { po_id: "x" },
    ]) {
      expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...createBody, ...extra }).success).toBe(false);
    }
  });

  test("AC9, AC8b: cancel needs a note of 1 to 500 characters, a version, and an idempotency key; the body is strict", () => {
    const cancelBody = { note: "salah input", expected_version: 4, idempotency_key: "7d5b3c52-6f0e-4d8a-9a41-2b8f1c3e9a10" };
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse(cancelBody).success).toBe(true);
    const { idempotency_key: _key, ...withoutKey } = cancelBody;
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse(withoutKey).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ ...cancelBody, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ expected_version: 4, idempotency_key: cancelBody.idempotency_key }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ ...cancelBody, note: "   " }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ ...cancelBody, note: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ ...cancelBody, expected_version: 0 }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ note: "ok", idempotency_key: cancelBody.idempotency_key }).success).toBe(false);
    expect(RequestPurchaseOrderPaymentCancelSchema.safeParse({ ...cancelBody, amount: 1 }).success).toBe(false);
  });

  test("AC1b: the PO detail response carries an optional recorded_payment { slug, first_term_slug }", () => {
    const shape = ResponsePurchaseOrderSchema.shape;
    expect(shape.recorded_payment.safeParse(undefined).success).toBe(true);
    expect(shape.recorded_payment.safeParse({ slug: "pay-1", first_term_slug: "t1" }).success).toBe(true);
    expect(shape.recorded_payment.safeParse({ slug: "pay-1", first_term_slug: null }).success).toBe(true);
    expect(shape.recorded_payment.safeParse({ slug: "pay-1" }).success).toBe(false);
    expect(shape.recorded_payment.safeParse({ first_term_slug: "t1" }).success).toBe(false);
    expect(shape.recorded_payment.safeParse({ slug: "pay-1", first_term_slug: "t1", extra: 1 }).success).toBe(false);
  });

  test("AC10: no amount edit shape exists in the cancel schema", () => {
    expect("amount" in RequestPurchaseOrderPaymentCancelSchema.shape).toBe(false);
  });

  test("params carry the PO slug and the payment slug", () => {
    expect(ParamPurchaseOrderPaymentSchema.safeParse({ slug: "po-1", payment_slug: "pay-1" }).success).toBe(true);
    expect(ParamPurchaseOrderPaymentSchema.safeParse({ slug: "po-1" }).success).toBe(false);
    expect(ParamPurchaseOrderPaymentSchema.safeParse({ slug: "po-1", payment_slug: "" }).success).toBe(false);
  });

  const paymentRow = {
    slug: "pay-1", amount: 600, amount_idr: 600, paid_on: "2026-12-11", note: null, status: "ACTIVE", source: "MANUAL",
    term_index: null, created_by: "a@example.test", created_at: "2026-12-11T01:00:00.000Z",
    cancel_note: null, cancelled_by: null, cancelled_at: null,
  };

  test("parses a payment response row and the payment summary", () => {
    expect(PurchaseOrderPaymentResponseSchema.safeParse(paymentRow).success).toBe(true);
    expect(PurchaseOrderPaymentResponseSchema.safeParse({ ...paymentRow, source: "LEGACY", term_index: 1 }).success).toBe(true);
    expect(PurchaseOrderPaymentResponseSchema.safeParse({ ...paymentRow, status: "VOID" }).success).toBe(false);
    expect(PurchaseOrderPaymentSummaryResponseSchema.safeParse({ total_amount: 3000, paid_amount: 600, remaining_amount: 2400 }).success).toBe(true);
  });

  test("L212: the new PO response fields are optional, so an old payload still parses", () => {
    expect(ResponsePurchaseOrderSchema.shape.payments.safeParse(undefined).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.shape.payment_summary.safeParse(undefined).success).toBe(true);
    expect(ResponsePurchaseOrderSchema.shape.payments.safeParse([paymentRow]).success).toBe(true);
    const oldTerm = { slug: "t1", percent_of_total: 100, due_date: "2026-12-30", amount: 100, amount_idr: 100, status: "UNPAID", paid_at: null };
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse(oldTerm).success).toBe(true);
    expect(PurchaseOrderPaymentTermResponseSchema.safeParse({
      ...oldTerm, planned_amount: 100, planned_amount_idr: 100, paid_amount: 0, paid_amount_idr: 0,
    }).success).toBe(true);
  });

  test("change types and the new enums match Prisma", () => {
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_RECORDED").success).toBe(true);
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_CANCELLED").success).toBe(true);
    expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERM_PAID").success).toBe(true);
  });
});

describe("termin-tracking S2: estimated_completion_date on the PO list row (BR14)", () => {
  const shape = ResponsePurchaseOrderSchema.shape.estimated_completion_date;

  test("accepts a calendar date or null, and stays optional", () => {
    expect(shape.safeParse("2027-03-31").success).toBe(true);
    expect(shape.safeParse(null).success).toBe(true);
    expect(shape.safeParse(undefined).success).toBe(true);
  });

  test("refuses a non-date text", () => {
    expect(shape.safeParse("soon").success).toBe(false);
  });
});

describe("recommendation-approval: PO detail Recommendation fields (api.md:215-216, BR17, BR22, PP2)", () => {
  const detail = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-draft-1", po_number: null,
    supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
    category: "LOCAL" as const, source: "MANUAL" as const, status: "DRAFT" as const, currency: "IDR" as const,
    exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 1,
    po_date: new Date("2027-01-10T00:00:00.000Z"), expected_delivery_date: null, notes: null,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, total_amount: 1000, total_amount_idr: 1000,
    supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, payment_status: "UNPAID" as const,
    ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
    created_by: "system", updated_by: "system",
    created_at: new Date("2027-01-10T07:00:00.000Z"), updated_at: new Date("2027-01-10T07:00:00.000Z"),
    item_count: 1, ordered_qty: 1, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 1,
  };
  const lines = {
    "line-1": {
      priority: "PRIORITY" as const,
      source_units: [{ label: "FFO Januari 2027", work_order_ids: [7, 8] }],
    },
  };

  test("keeps has_recommendation_lines and recommendation_lines with their values, false included", () => {
    const parsed = ResponsePurchaseOrderSchema.parse({ ...detail, has_recommendation_lines: true, recommendation_lines: lines });
    expect(parsed.has_recommendation_lines).toBe(true);
    expect(parsed.recommendation_lines).toEqual(lines);
    expect(ResponsePurchaseOrderSchema.parse({ ...detail, has_recommendation_lines: false, recommendation_lines: {} }).has_recommendation_lines).toBe(false);
  });

  test("an old detail without the two fields still parses", () => {
    const parsed = ResponsePurchaseOrderSchema.parse(detail);
    expect(parsed).not.toHaveProperty("has_recommendation_lines");
    expect(parsed).not.toHaveProperty("recommendation_lines");
  });

  test("refuses a wrong Priority, an empty source unit list, and a non-positive WO id", () => {
    const line = lines["line-1"];
    for (const broken of [
      { ...line, priority: "HIGH" },
      { ...line, source_units: [] },
      { ...line, source_units: [{ label: "FFO Januari 2027", work_order_ids: [0] }] },
    ]) {
      expect(ResponsePurchaseOrderSchema.safeParse({ ...detail, recommendation_lines: { "line-1": broken } }).success).toBe(false);
    }
  });

  test("the delete request schema stays as it is: reason is optional in the schema; the service checks it (PP2)", () => {
    expect(RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1 }).success).toBe(true);
    expect(Object.keys(RequestPurchaseOrderDeleteSchema.shape).sort()).toEqual(["expected_version", "reason"]);
  });
});

describe("D9 PO cancel allocation unit contract (T5, H06, BR5, BR16)", () => {
  const allocation = {
    work_order_id: 41, month: 12, year: 2026, approved_qty: 100, allocated_qty: 100, cancelled_qty: 0, active_qty: 100,
  };
  const detailItem = {
    slug: "po-item-1", ...DETAIL_ITEM_FIELDS,
    ordered_qty: 2, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 2,
    manual_qty: 1, unit_price: 1_000, unit_price_idr: 1_000, line_total: 2_000, line_total_idr: 2_000,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null,
    allocations: [allocation],
  };
  const detail = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-d9", po_number: "PO-202612-0001",
    supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
    category: "LOCAL" as const, source: "MANUAL" as const, status: "ORDERED" as const,
    currency: "IDR" as const, exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 2, po_date: new Date("2026-12-01T00:00:00.000Z"), expected_delivery_date: null, notes: null,
    subtotal_amount: 2_000, subtotal_amount_idr: 2_000, total_amount: 2_000, total_amount_idr: 2_000,
    supplier_payable_amount: 2_000, supplier_payable_amount_idr: 2_000, payment_status: "UNPAID" as const,
    ordered_by: "buyer@test.local", ordered_at: new Date("2026-12-02T09:00:00.000Z"),
    cancelled_by: null, cancelled_at: null, created_by: "buyer@test.local", updated_by: "buyer@test.local",
    created_at: new Date("2026-12-01T08:00:00.000Z"), updated_at: new Date("2026-12-02T09:00:00.000Z"),
    item_count: 1, ordered_qty: 2, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 2,
    items: [detailItem], receipts: [], timeline: [],
  };
  const itemSchema = ResponsePurchaseOrderSchema.shape.items.unwrap().element;
  const allocationSchema = itemSchema.shape.allocations.element;

  test("keeps every cancel_capacity value after the parse, also 0", () => {
    const capacity = { "po-item-1": { room_qty: 0, allocations: { "41": 0 } } };
    const parsed = ResponsePurchaseOrderSchema.parse({ ...detail, cancel_capacity: capacity });
    expect(parsed.cancel_capacity).toEqual(capacity);
    const filled = ResponsePurchaseOrderSchema.parse({
      ...detail, cancel_capacity: { "po-item-1": { room_qty: 2, allocations: { "41": 1 } } },
    });
    expect(filled.cancel_capacity?.["po-item-1"]).toEqual({ room_qty: 2, allocations: { "41": 1 } });
  });

  test("parses a detail without the map or with null (room unknown)", () => {
    expect(ResponsePurchaseOrderSchema.parse(detail).cancel_capacity).toBeUndefined();
    expect(ResponsePurchaseOrderSchema.parse({ ...detail, cancel_capacity: null }).cancel_capacity).toBeNull();
  });

  test("refuses a negative room, a negative allocation value, and an extra key in a capacity entry", () => {
    expect(CancelCapacitySchema.safeParse({ room_qty: -0.01, allocations: {} }).success).toBe(false);
    expect(CancelCapacitySchema.safeParse({ room_qty: 1, allocations: { "41": -0.01 } }).success).toBe(false);
    expect(CancelCapacitySchema.safeParse({ room_qty: 1, allocations: {}, open_qty: 1 }).success).toBe(false);
    expect(ResponsePurchaseOrderSchema.safeParse({
      ...detail, cancel_capacity: { "po-item-1": { room_qty: 1, allocations: {}, extra: true } },
    }).success).toBe(false);
  });

  test("still refuses a room key on the strict item object", () => {
    expect(itemSchema.safeParse({ ...detailItem, cancel_room_qty: 2 }).success).toBe(false);
    expect(itemSchema.safeParse({ ...detailItem, active_line_qty: 1 }).success).toBe(false);
  });

  test("strips a new key on an allocation entry (a plain z.object, unchanged, DE1)", () => {
    const parsed = allocationSchema.parse({ ...allocation, active_line_qty: 1 });
    expect(parsed).not.toHaveProperty("active_line_qty");
    expect(parsed).toEqual(allocation);
  });

  test("the exported cancellation schema parses the AC8 bodies with and without the marker", () => {
    const close = { item_slug: "po-item-1", cancel_qty: 2, allocation_cancellations: [], manual_cancel_qty: 0 };
    const partial = {
      item_slug: "po-item-1", cancel_qty: 1, allocation_cancellations: [{ work_order_id: 41, cancel_qty: 1 }],
      manual_cancel_qty: 0,
    };
    expect(PurchaseOrderCancellationSchema.parse(close)).toEqual(close);
    expect(PurchaseOrderCancellationSchema.parse({ ...close, cancel_unit: "LINE" }).cancel_unit).toBe("LINE");
    expect(PurchaseOrderCancellationSchema.parse({ ...partial, cancel_unit: "LINE" })).toEqual({ ...partial, cancel_unit: "LINE" });
    expect(PurchaseOrderCancellationSchema.parse(partial).cancel_unit).toBeUndefined();
    expect(PurchaseOrderCancellationSchema.safeParse({ ...partial, cancel_unit: "ITEM" }).success).toBe(false);
  });

  test("exports the DTO of each new schema export", () => {
    const capacity: CancelCapacityDTO = { room_qty: 1, allocations: { "41": 1 } };
    const cancellation: PurchaseOrderCancellationDTO = {
      item_slug: "po-item-1", cancel_qty: 1, allocation_cancellations: [], manual_cancel_qty: 1, cancel_unit: "LINE",
    };
    expect(CancelCapacitySchema.parse(capacity)).toEqual(capacity);
    expect(PurchaseOrderCancellationSchema.parse(cancellation)).toEqual(cancellation);
  });

  test("an old parser (the schema without the new key) parses a new detail and drops the map (H06)", () => {
    const oldParser = ResponsePurchaseOrderSchema.omit({ cancel_capacity: true });
    const parsed = oldParser.parse({
      ...detail, cancel_capacity: { "po-item-1": { room_qty: 2, allocations: { "41": 1 } } },
    });
    expect(parsed).not.toHaveProperty("cancel_capacity");
    expect(parsed.items?.[0]?.allocations[0]).toEqual(allocation);
  });
});

describe("PU1 contract lock (draft-po-management api.md)", () => {
  test("the list tab and its refine (BR1)", () => {
    expect(QueryPurchaseOrderFieldsSchema.parse({ tab: "revision" }).tab).toBe("revision");
    expect(QueryPurchaseOrderSchema.safeParse({ tab: "other" }).success).toBe(false);
    expect(QueryPurchaseOrderSchema.safeParse({ tab: "draft" }).success).toBe(true);
    for (const status of ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"]) {
      expect(QueryPurchaseOrderSchema.safeParse({ tab: "ordered", status }).success).toBe(true);
    }
    for (const status of ["CANCELLED", "DRAFT", "PENDING_APPROVAL"]) {
      expect(QueryPurchaseOrderSchema.safeParse({ tab: "ordered", status }).success).toBe(false);
    }
    expect(QueryPurchaseOrderSchema.safeParse({ tab: "draft", status: "ORDERED" }).success).toBe(false);
    expect(QueryPurchaseOrderSchema.safeParse({ tab: "draft", scope: "draft" }).success).toBe(false);
    expect(QueryPurchaseOrderSchema.safeParse({ scope: "draft", status: "ORDERED" }).success).toBe(true);
    expect(QueryPurchaseOrderSchema.safeParse({ tab: "draft", page: 101, take: 100 }).success).toBe(false);
  });

  test("the wire enums of tab, Priority summary, blocker, and bulk outcome (G12)", () => {
    expect([...PURCHASE_ORDER_LIST_TAB]).toEqual(["draft", "waiting_approval", "revision", "ordered", "cancelled"]);
    expect([...PURCHASE_ORDER_PRIORITY_SUMMARY]).toEqual(["PRIORITY", "NON_PRIORITY", "MIXED"]);
    expect([...PURCHASE_ORDER_BLOCKER_CAUSE]).toEqual([
      "SUPPLIER_INACTIVE", "LINES_INCOMPLETE", "ITEM_INACTIVE", "WO_QTY_NOTE_MISSING",
      "EXCHANGE_RATE_INVALID", "ETA_MISSING", "PAYMENT_TERMS_INVALID", "IN_APPROVAL",
      // PU2 (draft-flexibility api.md → Blockers)
      "SUPPLIER_NOT_LINKED", "SUPPLIER_PRICE_MISSING", "CURRENCY_ADJUSTMENT_NEEDED", "INCOMPATIBLE_SUPPLIER",
      "CURRENCY_MISMATCH", "PAID_TERM", "LEGACY_LINE", "RESULT_OVER_LIMIT", "SAME_ITEM_OTHER_MONTH_WO",
      "SAME_ITEM_OTHER_WO", "UNALLOCATED_QUANTITY", "QUANTITY_MISMATCH", "NOT_MIXED_PRIORITY", "ONE_ACTIVE_PO_PER_MONTH",
      // PU3 (transaction-control api.md → Blocker)
      "RECOMMENDATION_IN_REVISION",
      // draft-move-panel api.md → Blockers
      "BELOW_MIN_ORDER_QUANTITY", "NOTHING_LEFT_IN_ORIGIN",
    ]);
    expect([...PURCHASE_ORDER_BLOCKER_OWNER]).toEqual(["PURCHASE_STAFF", "PO_APPROVER", "PPIC"]);
    expect([...PURCHASE_ORDER_BLOCKER_ACTION]).toEqual([
      "CHANGE_SUPPLIER", "COMPLETE_LINES", "REPLACE_ITEM", "FILL_WO_QTY_NOTE",
      "UPDATE_RATE", "FILL_ETA", "SET_PAYMENT_TERMS", "VIEW_APPROVAL",
      "PICK_ACTIVE_SUPPLIER", "ADD_SUPPLIER_LINK", "FILL_PRICE", "FILL_PRICE_IN_DRAFT_CURRENCY", "PICK_SAME_SUPPLIER",
      "PICK_SAME_CURRENCY", "REMOVE_DRAFT_FROM_SELECTION", "REDUCE_DRAFTS", "PPIC_REVISION", "SPLIT_PER_WO",
      "ALLOCATE_ALL_QUANTITY", "MATCH_ORIGINAL_QUANTITY", "USE_LINE_SPLIT", "MOVE_MANUAL_LINES",
      "WAIT_PPIC_REVISION",
      "CHECK_MIN_ORDER_QUANTITY", "KEEP_QUANTITY_IN_ORIGIN",
    ]);
    expect([...PURCHASE_ORDER_BULK_OUTCOME]).toEqual(["SUBMITTED", "PUBLISHED", "FAILED"]);
  });

  test("the three draft change types exist (D06)", () => {
    for (const type of ["DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"]) {
      expect(PurchaseOrderChangeTypeEnumSchema.safeParse(type).success).toBe(true);
    }
  });

  test("the three PU2 change types exist (D06)", () => {
    for (const type of ["SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT"]) {
      expect(PurchaseOrderChangeTypeEnumSchema.safeParse(type).success).toBe(true);
    }
  });

  test("the seven PU3 change types exist after the PU2 types (D06)", () => {
    expect([...PurchaseOrderChangeType].slice(-10)).toEqual([
      "SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT",
      "REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED",
      "WORK_ORDERS_RETURNED", "DRAFT_ADJUSTED",
    ]);
  });

  test("PU2: the PO response keeps supplier_changes and supplier_changed optional (H06)", () => {
    const shape = ResponsePurchaseOrderSchema.shape;
    expect(shape.supplier_changes).toBeDefined();
    expect(shape.supplier_changes.safeParse(undefined).success).toBe(true);
    expect(shape.supplier_changes.safeParse([]).success).toBe(true);
    expect(shape.supplier_changed.safeParse(undefined).success).toBe(true);
    expect(shape.supplier_changed.safeParse(true).success).toBe(true);
    expect(shape.supplier_changed.safeParse("yes").success).toBe(false);
    const row = {
      created_at: "2026-12-29T01:00:00.000Z", actor: "a@b.co", actor_name: null,
      from_supplier: { slug: "pt-a", name: "PT A" }, to_supplier: { slug: "pt-b", name: "PT B" },
      note: "Harga lebih baik", moved_from: null, moved_to: "dpo-9",
      lines: [{ line_slug: "l-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: null }],
      currency_before: "IDR", currency_after: "USD",
    };
    expect(shape.supplier_changes.safeParse([row]).success).toBe(true);
    expect(shape.supplier_changes.safeParse([{ ...row, note: undefined }]).success).toBe(false);
    // BR21, AC31: each row names the currency of both prices (a supplier change can change the draft currency).
    expect(shape.supplier_changes.safeParse([{ ...row, currency_before: undefined }]).success).toBe(false);
    expect(shape.supplier_changes.safeParse([{ ...row, currency_after: "XXX" }]).success).toBe(false);
  });

  test("the response keys are additive and optional (H06)", () => {
    const shape = ResponsePurchaseOrderSchema.shape;
    for (const value of ["PRIORITY", "NON_PRIORITY", "MIXED", null, undefined]) expect(shape.priority_summary.safeParse(value).success).toBe(true);
    expect(shape.priority_summary.safeParse("OTHER").success).toBe(false);
    for (const value of [0, 3, null, undefined]) expect(shape.blocker_count.safeParse(value).success).toBe(true);
    expect(shape.blocker_count.safeParse(-1).success).toBe(false);
    const blocker = { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] };
    expect(shape.blockers.safeParse([blocker]).success).toBe(true);
    expect(shape.blockers.safeParse([{ ...blocker, owners: [] }]).success).toBe(false);
    expect(shape.blockers.safeParse([{ ...blocker, cause: "OTHER" }]).success).toBe(false);
    const detail = { priority: "PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 5, above_allocation: false };
    expect(shape.line_details.safeParse({ "po-a-1": detail }).success).toBe(true);
    expect(shape.line_details.safeParse({ "po-a-1": { ...detail, priority_origin: "MANUAL", allocated_qty: null } }).success).toBe(true);
    expect(shape.line_details.safeParse(null).success).toBe(true);
    expect(shape.line_details.safeParse({ "po-a-1": { ...detail, priority_origin: "OTHER" } }).success).toBe(false);
  });

  test("a stored draft line may hold ordered_qty 0 in the detail response (README D8)", () => {
    const itemShape = ResponsePurchaseOrderSchema.shape.items.unwrap().element.shape;
    expect(itemShape.ordered_qty.safeParse(0).success).toBe(true);
    expect(itemShape.ordered_qty.safeParse(-1).success).toBe(false);
  });

  test("RequestPurchaseOrderSchema stays unchanged (L212)", () => {
    expect(RequestPurchaseOrderSchema.safeParse({ ...manualDraft, items: [] }).success).toBe(false);
  });
});

// PU3 (docs/modules/purchase/transaction-control/api.md → Response fields, Error cases; plan N2).
describe("PU3 transaction control: PO contract additions", () => {
  const shape = ResponsePurchaseOrderSchema.shape;
  const pendingRevision = {
    slug: "rev-1", type: "AMEND", reason: "Harga naik", requested_by: "staff@test.local", requested_by_name: "Staff",
    requested_at: "2027-01-05T08:00:00.000Z", viewer_can_decide: true, viewer_can_withdraw: false,
  };
  const signedDocument = {
    slug: "sd-1", revision_no: 0, original_name: "po-ttd.pdf", mime_type: "application/pdf", size_bytes: 1024,
    uploaded_by: "boss@test.local", uploaded_by_name: "Boss", uploaded_at: "2027-01-05T08:00:00.000Z",
  };

  test("the detail keys stay optional (H06, L212)", () => {
    for (const key of ["revision_no", "signed_document", "pending_revision", "split", "approval_kind"] as const) {
      expect(shape[key].safeParse(undefined).success).toBe(true);
    }
    expect(shape.revision_no.safeParse(0).success).toBe(true);
    expect(shape.revision_no.safeParse(-1).success).toBe(false);
  });

  test("signed_document is null or the row of api.md", () => {
    expect(shape.signed_document.safeParse(null).success).toBe(true);
    expect(shape.signed_document.safeParse(signedDocument).success).toBe(true);
    expect(shape.signed_document.safeParse({ ...signedDocument, mime_type: "image/webp" }).success).toBe(false);
    expect(shape.signed_document.safeParse({ ...signedDocument, file_key: "purchase-signed-documents/x" }).success).toBe(false);
  });

  test("pending_revision is null or the summary of the waiting revision", () => {
    expect(shape.pending_revision.safeParse(null).success).toBe(true);
    expect(shape.pending_revision.safeParse(pendingRevision).success).toBe(true);
    expect(shape.pending_revision.safeParse({ ...pendingRevision, type: "OTHER" }).success).toBe(false);
    expect(shape.pending_revision.safeParse({ ...pendingRevision, viewer_can_decide: undefined }).success).toBe(false);
  });

  test("split is null or the family ordered by suffix", () => {
    const split = {
      base_number: "PO-202701-000001", suffix: "A",
      family: [{ slug: "po-a", po_number: "PO-202701-000001-A", status: "ORDERED" }, { slug: "po-b", po_number: "PO-202701-000001-B", status: "ORDERED" }],
    };
    expect(shape.split.safeParse(null).success).toBe(true);
    expect(shape.split.safeParse(split).success).toBe(true);
    expect(shape.split.safeParse({ ...split, suffix: "a" }).success).toBe(false);
    expect(shape.split.safeParse({ ...split, family: [] }).success).toBe(false);
  });

  test("approval_kind takes the four kinds", () => {
    for (const kind of ["NEW_PO", "REVISION", "SPLIT", "CANCEL_REMAINDER"]) expect(shape.approval_kind.safeParse(kind).success).toBe(true);
    expect(shape.approval_kind.safeParse("AMEND").success).toBe(false);
  });

  test("items[].splittable_qty is a decimal string or null", () => {
    const item = shape.items.unwrap().element.shape.splittable_qty;
    expect(item.safeParse(undefined).success).toBe(true);
    expect(item.safeParse(null).success).toBe(true);
    expect(item.safeParse("12.50").success).toBe(true);
    expect(item.safeParse(12.5).success).toBe(false);
    expect(item.safeParse("-1").success).toBe(false);
    expect(item.safeParse("abc").success).toBe(false);
  });

  test("recommendation_lines source units may list allocations with a decimal string quantity", () => {
    const lines = shape.recommendation_lines.unwrap();
    const unit = (extra: object) => ({ "line-1": { priority: "PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [7], ...extra }] } });
    expect(lines.safeParse(unit({})).success).toBe(true);
    expect(lines.safeParse(unit({ allocations: [{ work_order_id: 7, allocated_qty: "10.5" }] })).success).toBe(true);
    expect(lines.safeParse(unit({ allocations: [{ work_order_id: 7, allocated_qty: 10.5 }] })).success).toBe(false);
    expect(lines.safeParse(unit({ allocations: [{ work_order_id: 0, allocated_qty: "1" }] })).success).toBe(false);
  });

  test("a detail blocker takes the cause RECOMMENDATION_IN_REVISION with its details keys (L676)", () => {
    const blockers = shape.blockers.unwrap();
    const row = {
      cause: "RECOMMENDATION_IN_REVISION", owners: ["PPIC"], action: "WAIT_PPIC_REVISION", item_slugs: ["line-1"],
      details: { unit_label: "FFO Januari 2027", work_order_ids: [7, 9] },
    };
    expect(blockers.safeParse([row]).success).toBe(true);
    expect(blockers.safeParse([{ ...row, details: null }]).success).toBe(true);
    expect(blockers.safeParse([{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }]).success).toBe(true);
    expect(PoRecommendationInRevisionDetailsSchema.parse(row.details).work_order_ids).toEqual([7, 9]);
    expect(PoRecommendationInRevisionDetailsSchema.safeParse({ unit_label: "FFO", work_order_ids: [9, 7] }).success).toBe(false);
    expect(PoRecommendationInRevisionDetailsSchema.safeParse({ unit_label: "FFO", work_order_ids: [] }).success).toBe(false);
    expect(PoRecommendationInRevisionDetailsSchema.safeParse({ unit_label: "", work_order_ids: [1] }).success).toBe(false);
  });

  test("the timeline maps the five PU3 types that an Ordered PO can hold (api.md → History rows, H06)", () => {
    const at = "2027-01-05T08:00:00.000Z";
    const entry = (type: string, reason: string | null, before: object, after: object) => ({ type, reason, actor: "staff@test.local", created_at: at, before, after });
    const rows = [
      entry("REVISION_REQUESTED", "Harga naik", { version: 3 }, { revision_slug: "rev-1", type: "AMEND", fields: ["unit_price"] }),
      entry("REVISION_RETURNED", "Harga salah", {}, { revision_slug: "rev-1", type: "AMEND" }),
      entry("REVISION_WITHDRAWN", "Tidak jadi", {}, { revision_slug: "rev-1", type: "SPLIT" }),
      entry("SPLIT_APPLIED", "Pisah kiriman", { po_number: "PO-1" }, { po_number: "PO-1-A", split_to: { po_id: "p2", slug: "po-b", po_number: "PO-1-B" }, revision_no: 1, signed_document_slug: "sd-1" }),
      entry("SPLIT_CREATED", "Pisah kiriman", { version: 0 }, { split_from: { po_id: "p1", slug: "po-a", po_number: "PO-1-A" }, signed_document_slug: "sd-2" }),
    ];
    for (const row of rows) expect(PurchaseOrderTimelineEntrySchema.safeParse(row).success).toBe(true);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...rows[0], reason: null }).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...rows[0], after: { revision_slug: "rev-1" } }).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...rows[4], after: { signed_document_slug: "sd-2" } }).success).toBe(false);
    // `version` keeps its number type on both sides, so the existing "v1 → v2" line of the web timeline still type-checks (N3).
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...rows[0], before: { version: "3" } }).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse({ ...rows[0], after: { ...rows[0]?.after, version: "4" } }).success).toBe(false);
    const withVersions = PurchaseOrderTimelineEntrySchema.parse({ ...rows[0], after: { ...rows[0]?.after, version: 4 } });
    expect(withVersions.after.version).toBe(4);
    // The draft types stay out of the timeline, as PU1 does for DRAFT_* (H06).
    expect(PurchaseOrderTimelineEntrySchema.safeParse(entry("WORK_ORDERS_RETURNED", "x", {}, {})).success).toBe(false);
    expect(PurchaseOrderTimelineEntrySchema.safeParse(entry("DRAFT_ADJUSTED", "x", {}, {})).success).toBe(false);
  });

  test("the approvals query takes kind (api.md → Endpoints)", () => {
    expect(QueryPurchaseOrderApprovalSchema.parse({ kind: "REVISION" }).kind).toBe("REVISION");
    expect(QueryPurchaseOrderApprovalSchema.parse({}).kind).toBeUndefined();
    expect(QueryPurchaseOrderApprovalSchema.safeParse({ kind: "AMEND" }).success).toBe(false);
  });

  test("the cancel request needs expected_version, cancellations, reason, and a UUID idempotency_key (N2, N3)", () => {
    const body = {
      expected_version: 3, reason: "Supplier tidak sanggup",
      cancellations: [{ item_slug: "line-1", cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
      idempotency_key: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
    };
    expect(RequestPurchaseOrderCancelSchema.safeParse(body).success).toBe(true);
    for (const missing of ["expected_version", "reason", "cancellations", "idempotency_key"]) {
      expect(RequestPurchaseOrderCancelSchema.safeParse({ ...body, [missing]: undefined }).success).toBe(false);
    }
    expect(RequestPurchaseOrderCancelSchema.safeParse({ ...body, idempotency_key: "nope" }).success).toBe(false);
    expect(RequestPurchaseOrderCancelSchema.safeParse({ ...body, extra: 1 }).success).toBe(false);
    expect(RequestPurchaseOrderCancelSchema.safeParse({ ...body, reason: "   " }).success).toBe(false);
    expect(RequestPurchaseOrderCancelSchema.safeParse({ ...body, cancellations: [] }).success).toBe(false);
    // The schema has no object-level refinement, so it is its own unrefined base (L397): `.pick` and `.omit` work.
    const { idempotency_key: _key, ...withoutKey } = body;
    expect(RequestPurchaseOrderCancelSchema.omit({ idempotency_key: true }).safeParse(withoutKey).success).toBe(true);
  });
});
