import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { PurchaseTrackingProductionStage, PurchaseTrackingProductionStageEnumSchema } from "../../enums.js";
import { PERMISSIONS } from "../../rbac/permissions.js";
import {
  ParamPurchaseTrackingPoSchema,
  ParamPurchaseTrackingProductionSchema,
  ParamPurchaseTrackingShipmentSchema,
  PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
  PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
  PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
  PURCHASE_TRACKING_CHANGE_TARGET,
  PURCHASE_TRACKING_ERROR_CODE,
  PURCHASE_TRACKING_CHANGE_OPERATION,
  PURCHASE_TRACKING_DELIVERY_STATUS,
  PURCHASE_TRACKING_DELIVERY_TAB,
  PURCHASE_TRACKING_ARRIVAL_STATUS,
  PURCHASE_TRACKING_FOLLOW_UP,
  PURCHASE_TRACKING_QUANTITY_FLAG,
  PURCHASE_TRACKING_TIMELINE_STATUS,
  QueryPurchaseTrackingChangeSchema,
  QueryPurchaseTrackingDeliverySchema,
  QueryPurchaseTrackingProductionItemSchema,
  ResponsePurchaseTrackingDeliverySchema,
  ResponsePurchaseTrackingProductionItemSchema,
  QueryPurchaseTrackingSchema,
  ResponsePurchaseTrackingDeliveryListSchema,
  ResponsePurchaseTrackingProductionItemListSchema,
  QueryPurchaseTrackingShipmentSchema,
  ParamPurchaseTrackingBatchSchema,
  RequestPurchaseTrackingBatchCreateSchema,
  RequestPurchaseTrackingBatchDeleteSchema,
  RequestPurchaseTrackingBatchUpdateBaseSchema,
  RequestPurchaseTrackingBatchUpdateSchema,
  ResponsePurchaseTrackingBatchDeleteSchema,
  ResponsePurchaseTrackingBatchSchema,
  ResponsePurchaseTrackingItemSchema,
  RequestPurchaseTrackingProductionBaseSchema,
  RequestPurchaseTrackingProductionSchema,
  RequestPurchaseTrackingRemarkSchema,
  RequestPurchaseTrackingShipmentCreateBaseSchema,
  RequestPurchaseTrackingShipmentCreateSchema,
  RequestPurchaseTrackingShipmentUpdateSchema,
  ResponsePurchaseTrackingChangeListSchema,
  ResponsePurchaseTrackingDetailSchema,
  ResponsePurchaseTrackingListSchema,
  ResponsePurchaseTrackingProductionSchema,
  ResponsePurchaseTrackingRemarkResultSchema,
  ResponsePurchaseTrackingRemarkSchema,
  ResponsePurchaseTrackingRowSchema,
  ResponsePurchaseTrackingDestinationWarehouseListSchema,
  type ResponsePurchaseTrackingDestinationWarehouseListDTO,
  ResponsePurchaseTrackingShipmentListSchema,
  ResponsePurchaseTrackingShipmentItemSchema,
  ResponsePurchaseTrackingShipmentSchema,
} from "./tracking.schema.js";
import { PurchaseItemQuantitiesSchema } from "../po/item-quantities.schema.js";
import {
  PURCHASE_TRACKING_ETA_HISTORY_KIND,
  PURCHASE_TRACKING_ETA_HISTORY_SOURCE,
  PURCHASE_TRACKING_INDICATOR,
  PURCHASE_TRACKING_NEXT_ACTION,
  PURCHASE_TRACKING_PO_STATUS,
  QueryPurchaseTrackingEtaHistorySchema,
  RequestPurchaseTrackingPoEtaSchema,
  ResponsePurchaseTrackingEtaHistoryListSchema,
  ResponsePurchaseTrackingEtaSchema,
  ResponsePurchaseTrackingPoEtaResultSchema,
  RequestPurchaseTrackingPoEtaDaysSchema,
  ResponsePurchaseTrackingShipmentEtaSchema,
} from "./tracking.schema.js";

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";
// T34 (BR18, N8): the required item fields of a tracking row; the row carries no rm, rm_code, rm_name, or paired_fg.
const ROW_ITEM_FIELDS = {
  item: { id: "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f", sku: "RM-1", name: "Botol", type: "RM" as const },
  unit_id: 4, item_unit_ratio: { n: "1", d: "1" }, item_unit: { id: 4, name: "pcs" }, item_unit_qty: 600,
};
const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }): string[] =>
  result.success ? [] : (result.error?.issues.map((issue) => issue.message) ?? []);

describe("registry", () => {
  test("production stage enum has the three stages", () => {
    expect([...PurchaseTrackingProductionStage]).toEqual(["WAITING", "IN_PRODUCTION", "READY_TO_SHIP"]);
    expect(PurchaseTrackingProductionStageEnumSchema.safeParse("READY_TO_SHIP").success).toBe(true);
    expect(PurchaseTrackingProductionStageEnumSchema.safeParse("SHIPPED").success).toBe(false);
  });

  test("tracking read and write permission keys", () => {
    expect(PERMISSIONS.purchase.trackingRead).toBe("purchase:tracking:read");
    expect(PERMISSIONS.purchase.trackingWrite).toBe("purchase:tracking:write");
  });

  test("error codes", () => {
    expect(PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION).toBe("STALE_VERSION");
    expect(PURCHASE_TRACKING_ERROR_CODE.IDEMPOTENCY_CONFLICT).toBe("IDEMPOTENCY_CONFLICT");
  });
});

describe("list query", () => {
  test("defaults to the active tab, page 1 and take 25", () => {
    expect(QueryPurchaseTrackingSchema.parse({})).toEqual({ tab: "active", page: 1, take: 25 });
  });

  test("parses string paging and category", () => {
    expect(QueryPurchaseTrackingSchema.parse({ page: "2", take: "100", category: "IMPORT", search: "  PO-1 " })).toEqual({
      tab: "active", category: "IMPORT", search: "PO-1", page: 2, take: 100,
    });
  });

  test("accepts a status that belongs to the tab", () => {
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", status: "PARTIALLY_RECEIVED" }).success).toBe(true);
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "history", status: "CANCELLED" }).success).toBe(true);
  });

  test("rejects a status from the other tab", () => {
    // PU4 api.md → Query: `active` also accepts RECEIVED (a RECEIVED PO that is not Selesai stays open).
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", status: "RECEIVED" }).success).toBe(true);
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "history", status: "ORDERED" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
    expect(messages(QueryPurchaseTrackingSchema.safeParse({ status: "CANCELLED" }))).toContain("Status tidak sesuai dengan tab");
  });

  test("rejects draft statuses, bad tab, bad category and unknown keys", () => {
    expect(QueryPurchaseTrackingSchema.safeParse({ status: "DRAFT" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "all" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ category: "OTHER" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ sort_by: "po_date" }).success).toBe(false);
  });

  test("bounds paging and search", () => {
    expect(QueryPurchaseTrackingSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ page: "1.5" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ page: "abc" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
    expect(messages(QueryPurchaseTrackingSchema.safeParse({ take: "501" }))).toContain("Jumlah per halaman maksimal 500");
  });

  test("BR5: the list, shipments, and changes accept take 500 and default to 25", () => {
    expect(QueryPurchaseTrackingSchema.parse({ take: "500" })).toMatchObject({ take: 500 });
    expect(QueryPurchaseTrackingShipmentSchema.parse({ take: "500" })).toEqual({ page: 1, take: 500 });
    expect(QueryPurchaseTrackingChangeSchema.parse({ take: "500" })).toEqual({ page: 1, take: 500 });
    expect(QueryPurchaseTrackingChangeSchema.safeParse({ take: "501" }).success).toBe(false);
  });

  test("shipment and change lists page only", () => {
    expect(QueryPurchaseTrackingShipmentSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryPurchaseTrackingChangeSchema.parse({ page: "3", take: "10" })).toEqual({ page: 3, take: 10 });
    expect(QueryPurchaseTrackingShipmentSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryPurchaseTrackingChangeSchema.safeParse({ tab: "active" }).success).toBe(false);
  });
});

describe("params", () => {
  test("trims and bounds slugs", () => {
    expect(ParamPurchaseTrackingPoSchema.parse({ poSlug: " po-1 " })).toEqual({ poSlug: "po-1" });
    expect(ParamPurchaseTrackingPoSchema.safeParse({ poSlug: "" }).success).toBe(false);
    expect(ParamPurchaseTrackingPoSchema.safeParse({ poSlug: "x".repeat(256) }).success).toBe(false);
    expect(ParamPurchaseTrackingProductionSchema.safeParse({ poSlug: "po-1", poItemSlug: "item-1" }).success).toBe(true);
    expect(ParamPurchaseTrackingProductionSchema.safeParse({ poSlug: "po-1" }).success).toBe(false);
    expect(ParamPurchaseTrackingShipmentSchema.safeParse({ poSlug: "po-1", shipmentSlug: "shp-1" }).success).toBe(true);
  });
});

describe("production command", () => {
  const base = { idempotency_key: KEY, expected_revision: 0, stage: "IN_PRODUCTION" };

  test("accepts the initial revision marker and a full body", () => {
    const parsed = RequestPurchaseTrackingProductionSchema.parse({
      ...base,
      production_days: 19,
      finished: false,
      blocker_note: "  Menunggu bahan  ",
      reason: " Koreksi ",
    });
    expect(parsed.expected_revision).toBe(0);
    expect(parsed.blocker_note).toBe("Menunggu bahan");
    expect(parsed.reason).toBe("Koreksi");
  });

  test("requires a command key and a revision", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ stage: "WAITING", expected_revision: 0 }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ idempotency_key: KEY, stage: "WAITING" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(messages(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, idempotency_key: "x" }))).toContain("Kunci perintah harus UUID");
  });

  test("bounds the revision to whole numbers from 0", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, expected_revision: -1 }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, expected_revision: 1.5 }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, expected_revision: 3 }).success).toBe(true);
  });

  test("rejects an unknown stage and server-owned fields", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, stage: "SHIPPED" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, revision: 2 }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, po_id: "x" }).success).toBe(false);
  });

  test("refuses client dates; the system sets them (BR35)", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, planned_start_date: "2026-11-01" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, actual_finish_date: "2026-11-09" }).success).toBe(false);
  });

  test("bounds the blocker note and the reason", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, blocker_note: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, blocker_note: "x".repeat(500) }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, blocker_note: null }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, blocker_note: "   " }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, reason: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, reason: "  " }).success).toBe(false);
  });
});

describe("shipment create command", () => {
  const base = {
    idempotency_key: KEY,
    transport_method: "SEA",
    items: [{ po_item_slug: "item-1", quantity: 600 }],
  };

  test("accepts a minimal planned shipment and a confirmed one", () => {
    const planned = RequestPurchaseTrackingShipmentCreateSchema.parse(base);
    expect(planned.items).toHaveLength(1);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({
      ...base,
      reference: " BL-001 ",
      transit_days: 15,
    }).success).toBe(true);
  });

  test("refuses arrived_on: only the arrival command sets it", () => {
    for (const arrived_on of ["2026-11-21", null]) {
      expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, arrived_on }).success).toBe(false);
      expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse({ ...base, arrived_on }).success).toBe(false);
    }
  });

  test("keeps transport descriptive: any trimmed non-empty text up to 30 characters", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.parse({ ...base, transport_method: "  kurir darat " }).transport_method).toBe("kurir darat");
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, transport_method: "   " }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, transport_method: "x".repeat(31) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, transport_method: "x".repeat(30) }).success).toBe(true);
    expect(messages(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, transport_method: "" }))).toContain("Metode transportasi wajib diisi");
  });

  test("bounds the reference", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, reference: "x".repeat(101) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, reference: "   " }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, reference: null }).success).toBe(true);
  });

  test("checks quantity boundaries with two decimals", () => {
    const qty = (quantity: number) => RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: [{ po_item_slug: "item-1", quantity }] }).success;
    expect(qty(0.01)).toBe(true);
    expect(qty(1_000_000_000)).toBe(true);
    expect(qty(0)).toBe(false);
    expect(qty(-1)).toBe(false);
    expect(qty(0.001)).toBe(false);
    expect(qty(1_000_000_000.01)).toBe(false);
    expect(qty(Number.NaN)).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: [{ po_item_slug: "item-1", quantity: "5" }] }).success).toBe(false);
  });

  test("bounds the item array and rejects duplicate PO Items", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(messages(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: [] }))).toContain("Minimal 1 item");
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ po_item_slug: `item-${index}`, quantity: 1 }));
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: many(100) }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, items: many(101) }).success).toBe(false);
    const duplicate = RequestPurchaseTrackingShipmentCreateSchema.safeParse({
      ...base,
      items: [{ po_item_slug: "item-1", quantity: 1 }, { po_item_slug: " item-1 ", quantity: 2 }],
    });
    expect(duplicate.success).toBe(false);
    expect(messages(duplicate)).toContain("Item PO tidak boleh duplikat dalam satu pengiriman");
  });

  test("rejects impossible dates", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, shipped_on: "2026-13-01" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, shipped_on: "10/11/2026" }).success).toBe(false);
  });

  test("requires a key and rejects server-owned fields", () => {
    const { idempotency_key: _key, ...withoutKey } = base;
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(withoutKey).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, slug: "x" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, revision: 1 }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, po_id: "x" }).success).toBe(false);
  });
});

describe("shipment update command", () => {
  const base = { idempotency_key: KEY, expected_revision: 2 };

  test("requires a revision of at least 1 and at least one change", () => {
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: 10 }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, expected_revision: 0, transit_days: 10 }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ idempotency_key: KEY, transit_days: 10 }).success).toBe(false);
    const empty = RequestPurchaseTrackingShipmentUpdateSchema.safeParse(base);
    expect(empty.success).toBe(false);
    expect(messages(empty)).toContain("Minimal satu data pengiriman harus diubah");
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, reason: "Koreksi" }).success).toBe(false);
  });

  test("clears optional dates and reference with null", () => {
    const parsed = RequestPurchaseTrackingShipmentUpdateSchema.parse({ ...base, transit_days: null, reference: null });
    expect(parsed.transit_days).toBeNull();
    expect(parsed.reference).toBeNull();
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transport_method: null }).success).toBe(false);
  });

  test("refuses arrived_on: only the arrival command sets it", () => {
    for (const arrived_on of ["2026-11-21", null]) {
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: 10, arrived_on }).success).toBe(false);
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, arrived_on }).success).toBe(false);
    }
  });

  test("bounds allocations", () => {
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({
      ...base,
      items: [{ po_item_slug: "a", quantity: 1 }, { po_item_slug: "a", quantity: 1 }],
    }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, items: [{ po_item_slug: "a", quantity: 1 }] }).success).toBe(true);
  });
});

describe("responses", () => {
  const production = {
    po_item_slug: "item-1",
    stage: "IN_PRODUCTION",
    planned_start_date: "2026-11-01",
    planned_finish_date: "2026-11-20",
    actual_start_date: null,
    actual_finish_date: null,
    blocker_note: null,
    revision: 1,
    updated_by: "buyer@example.test",
    updated_at: "2026-11-18T10:00:00.000Z",
  };
  const shipment = {
    slug: "shp-1",
    po_slug: "po-1",
    transport_method: "SEA",
    reference: null,
    shipped_on: "2026-11-05",
    eta_date: null,
    arrived_on: null,
    is_shipped: true,
    overdue_days: null,
    missing_eta: true,
    revision: 1,
    items: [{ po_item_slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs", quantity: 600, count_result: null }],
    created_by: "buyer@example.test",
    updated_by: "buyer@example.test",
    created_at: "2026-11-18T10:00:00.000Z",
    updated_at: "2026-11-18T10:00:00.000Z",
  };
  const row = {
    slug: "po-1",
    po_number: "PO-2026-0001",
    category: "IMPORT",
    status: "ORDERED",
    payment_status: "UNPAID",
    supplier: { slug: "sup-1", name: "Supplier A" },
    po_date: "2026-11-01",
    tracking_available: true,
    next_eta_date: "2026-11-20",
    overdue_days: null,
    missing_eta: false,
    follow_up: ["OVERDUE_ARRIVAL"],
    quantity_flags: [],
    totals: [{ unit: "pcs", ordered_qty: 1000, shipped_qty: 1025, remaining_to_ship_qty: 0, excess_shipped_qty: 25, received_qty: 0, supplier_open_qty: 1000 }],
  };
  const detail = {
    ...row,
    expected_delivery_date: null,
    shipment_data_available: true,
    items: [{
      slug: "item-1",
      ...ROW_ITEM_FIELDS,
      unit: "pcs",
      ordered_qty: 1000,
      cancelled_qty: 0,
      net_ordered_qty: 1000,
      shipped_qty: 1025,
      remaining_to_ship_qty: 0,
      excess_shipped_qty: 25,
      received_qty: 0,
      supplier_open_qty: 1000,
      shippable_qty: 0,
      quantity_flag: null,
      count_surplus_qty: 0,
      production,
    }],
    capabilities: { mode: "EDIT", can_write: true },
  };
  const change = {
    id: KEY,
    target: "SHIPMENT",
    target_id: KEY,
    operation: "UPDATE",
    actor_email: "buyer@example.test",
    act_as_target_email: null,
    reason: "Koreksi tanggal tiba",
    before: { arrived_on: "2026-11-20" },
    after: { arrived_on: "2026-11-21" },
    created_at: "2026-11-18T10:00:00.000Z",
  };

  test("production and shipment resources carry the revision", () => {
    expect(ResponsePurchaseTrackingProductionSchema.parse(production).revision).toBe(1);
    expect(ResponsePurchaseTrackingShipmentSchema.parse(shipment).items[0]?.quantity).toBe(600);
    expect(ResponsePurchaseTrackingProductionSchema.safeParse({ ...production, stage: "DONE" }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, revision: undefined }).success).toBe(false);
  });

  test("shipment carries server-computed overdue_days and missing_eta flags", () => {
    expect(ResponsePurchaseTrackingShipmentSchema.parse(shipment).missing_eta).toBe(true);
    const overdue = ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, eta_date: "2026-01-10", overdue_days: 2, missing_eta: false });
    expect(overdue.overdue_days).toBe(2);
    expect(overdue.missing_eta).toBe(false);
    const { overdue_days: _overdue, ...withoutOverdue } = shipment;
    const { missing_eta: _missing, ...withoutMissing } = shipment;
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse(withoutOverdue).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse(withoutMissing).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, overdue_days: 0 }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, overdue_days: 1.5 }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, overdue_days: -1 }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, missing_eta: "yes" }).success).toBe(false);
  });

  test("list, detail and paged collections parse a representative payload", () => {
    const paging = { total: 1, page: 1, take: 25 };
    expect(ResponsePurchaseTrackingListSchema.parse({ items: [row], ...paging, query: { tab: "active", page: 1, take: 25 } }).items).toHaveLength(1);
    expect(ResponsePurchaseTrackingDetailSchema.parse(detail).items[0]?.excess_shipped_qty).toBe(25);
    expect(ResponsePurchaseTrackingShipmentListSchema.parse({ items: [shipment], ...paging }).items).toHaveLength(1);
    expect(ResponsePurchaseTrackingChangeListSchema.parse({ items: [change], ...paging }).items[0]?.operation).toBe("UPDATE");
  });

  test("history rows without tracking show shipment quantities as unavailable", () => {
    const unavailable = ResponsePurchaseTrackingDetailSchema.parse({
      ...detail,
      status: "RECEIVED",
      shipment_data_available: false,
      items: [{ ...detail.items[0], shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null, production: null }],
      capabilities: { mode: "CORRECTION", can_write: true },
    });
    expect(unavailable.items[0]?.shipped_qty).toBeNull();
    expect(unavailable.items[0]?.production).toBeNull();
  });

  test("detail item parses shippable_qty 0 and a positive value, refuses a negative one (BR31, BR32)", () => {
    const withQty = (shippable_qty: number) => ({ ...detail, items: [{ ...detail.items[0], shippable_qty }] });
    expect(ResponsePurchaseTrackingDetailSchema.parse(withQty(0)).items[0]?.shippable_qty).toBe(0);
    expect(ResponsePurchaseTrackingDetailSchema.parse(withQty(40)).items[0]?.shippable_qty).toBe(40);
    expect(ResponsePurchaseTrackingDetailSchema.safeParse(withQty(-1)).success).toBe(false);
  });

  test("rejects an unknown follow-up flag and a draft status", () => {
    expect(ResponsePurchaseTrackingListSchema.safeParse({ items: [{ ...row, follow_up: ["LATE"] }], total: 1, page: 1, take: 25, query: {} }).success).toBe(false);
    expect(ResponsePurchaseTrackingDetailSchema.safeParse({ ...detail, status: "DRAFT" }).success).toBe(false);
  });
});

describe("base request schemas (no refinement)", () => {
  const production = { idempotency_key: KEY, expected_revision: 0, stage: "IN_PRODUCTION" };
  const shipment = { idempotency_key: KEY, transport_method: "darat", items: [{ po_item_slug: "item-1", quantity: 1 }] };

  test("production: base and request schema agree on every case", () => {
    const cases: unknown[] = [
      production,
      { ...production, stage: "SHIPPED" },
      { ...production, expected_revision: -1 },
      { ...production, idempotency_key: "x" },
      { ...production, planned_start_date: "2026-11-01" },
      { ...production, po_id: "x" },
      { stage: "WAITING", expected_revision: 0 },
    ];
    for (const example of cases) {
      expect(RequestPurchaseTrackingProductionBaseSchema.safeParse(example).success).toBe(
        RequestPurchaseTrackingProductionSchema.safeParse(example).success,
      );
    }
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse(production).success).toBe(true);
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse({ ...production, stage: "SHIPPED" }).success).toBe(false);
  });


  test("shipment create: base and request schema agree on every case", () => {
    const cases: unknown[] = [
      shipment,
      { ...shipment, transport_method: "   " },
      { ...shipment, items: [] },
      { ...shipment, items: [shipment.items[0], shipment.items[0]] },
      { ...shipment, shipped_on: "2026-11-01" },
      { ...shipment, extra: 1 },
      { transport_method: "darat", items: shipment.items },
    ];
    for (const example of cases) {
      expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse(example).success).toBe(
        RequestPurchaseTrackingShipmentCreateSchema.safeParse(example).success,
      );
    }
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse(shipment).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse({ ...shipment, items: [] }).success).toBe(false);
  });

  test("shipment create: the base and the request schema both refuse an arrival date", () => {
    const withArrival = { ...shipment, arrived_on: "2026-11-11" };
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse(withArrival).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(withArrival).success).toBe(false);
  });

  test("the base schemas can be omitted and extended", () => {
    expect(() => RequestPurchaseTrackingProductionBaseSchema.omit({ idempotency_key: true, expected_revision: true })).not.toThrow();
    expect(() => RequestPurchaseTrackingShipmentCreateBaseSchema.omit({ idempotency_key: true }).extend({ items: RequestPurchaseTrackingShipmentCreateBaseSchema.shape.note })).not.toThrow();
  });
});

describe("shipment save multipart parts", () => {
  test("names the three multipart parts of api.md → Shipment create and edit", () => {
    expect(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD).toBe("payload");
    expect(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD).toBe("sj_files");
    expect(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD).toBe("packing_list_files");
    expect(new Set([
      PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
      PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
      PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    ]).size).toBe(3);
  });
});

// GET /destination-warehouses (part B): a bare array of { slug, name, kind }, no paging.
describe("destination warehouse options response", () => {
  const options: ResponsePurchaseTrackingDestinationWarehouseListDTO = [{ slug: "gudang-rm", name: "Gudang RM", kind: "RM" }, { slug: "gudang-fg", name: "Gudang FG", kind: "FG" }];

  test("parses an array of slug, name, and kind, and an empty array", () => {
    expect(ResponsePurchaseTrackingDestinationWarehouseListSchema.parse(options)).toEqual(options);
    expect(ResponsePurchaseTrackingDestinationWarehouseListSchema.parse([])).toEqual([]);
  });

  test("an option carries slug, name, and kind only: other fields are dropped", () => {
    const first = { slug: "gudang-rm", name: "Gudang RM", kind: "RM" } as const;
    const parsed = ResponsePurchaseTrackingDestinationWarehouseListSchema.parse([{ ...first, stock_role: "STANDARD", address: "Jl. A" }]);
    expect(parsed).toEqual([first]);
  });

  test("refuses a missing field, an unknown kind, and a non-array body", () => {
    expect(ResponsePurchaseTrackingDestinationWarehouseListSchema.safeParse([{ slug: "gudang-rm", name: "Gudang RM" }]).success).toBe(false);
    expect(ResponsePurchaseTrackingDestinationWarehouseListSchema.safeParse([{ slug: "gudang-rm", name: "Gudang RM", kind: "WIP" }]).success).toBe(false);
    expect(ResponsePurchaseTrackingDestinationWarehouseListSchema.safeParse({ items: options }).success).toBe(false);
  });
});

describe("tracking additive fields (receipt flow)", () => {
  const shipment = {
    slug: "ship-1", po_slug: "po-1", transport_method: "SEA", reference: null, shipped_on: "2026-11-19", eta_date: null, arrived_on: null,
    is_shipped: true, overdue_days: null, missing_eta: true, revision: 1,
    items: [{ po_item_slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs", quantity: 600, count_result: null }],
    created_by: "buyer@example.test", updated_by: "buyer@example.test",
    created_at: "2026-11-18T10:00:00.000Z", updated_at: "2026-11-18T10:00:00.000Z",
  };

  test("an old shipment payload still parses; the new fields are absent", () => {
    const parsed = ResponsePurchaseTrackingShipmentSchema.parse(shipment);
    expect(parsed.qc_incoming).toBeUndefined();
    expect(parsed.items[0]?.arrival_room_qty).toBeUndefined();
  });

  test("an arrived shipment carries qc_incoming and an arrival room per item", () => {
    const parsed = ResponsePurchaseTrackingShipmentSchema.parse({
      ...shipment,
      qc_incoming: { slug: "incoming-a", code: "QCI-202611-0001", status: "QUANTITY_CHECK" },
      items: [{ ...shipment.items[0], arrival_room_qty: 400 }],
    });
    expect(parsed.qc_incoming?.status).toBe("QUANTITY_CHECK");
    expect(parsed.items[0]?.arrival_room_qty).toBe(400);
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, qc_incoming: null }).qc_incoming).toBeNull();
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, items: [{ ...shipment.items[0], arrival_room_qty: -1 }] }).success).toBe(false);
  });

  test("BR67: a received shipment carries the mark of an internal SJ number beside delivery_note_number and delivery_note_date (H06)", () => {
    const received = { ...shipment, delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-22" };

    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...received, delivery_note_number_internal: true })).toMatchObject({
      delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true,
    });
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...received, delivery_note_number_internal: false })).toMatchObject({ delivery_note_number_internal: false });
    expect(ResponsePurchaseTrackingShipmentSchema.parse(received)).not.toHaveProperty("delivery_note_number_internal");
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...received, delivery_note_number_internal: "ya" }).success).toBe(false);
  });

  test("the four item quantities share one schema", () => {
    const quantities = { shipped_qty: 100, in_qc_qty: 20, received_qty: 30, open_qty: 50 };
    expect(PurchaseItemQuantitiesSchema.parse(quantities)).toEqual(quantities);
    for (const field of Object.keys(quantities)) {
      expect(PurchaseItemQuantitiesSchema.safeParse({ ...quantities, [field]: -1 }).success).toBe(false);
      expect(PurchaseItemQuantitiesSchema.safeParse({ ...quantities, [field]: undefined }).success).toBe(false);
    }
  });

  test("a tracking item adds in_qc_qty and open_qty beside shipped_qty and received_qty", () => {
    const itemSchema = ResponsePurchaseTrackingDetailSchema.shape.items.element;
    expect(itemSchema.shape.in_qc_qty.safeParse(20).success).toBe(true);
    expect(itemSchema.shape.open_qty.safeParse(50).success).toBe(true);
    expect(itemSchema.shape.open_qty.safeParse(-1).success).toBe(false);
    expect(itemSchema.shape.in_qc_qty.safeParse(undefined).success).toBe(true);
  });
});

describe("quantity flags and count result (lot-inspection BR27 to BR33)", () => {
  const itemSchema = ResponsePurchaseTrackingItemSchema;
  const shipmentItem = { po_item_slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs", quantity: 1_800 };
  const countResult = {
    received_qty: 1_800, counted_qty: 1_860, difference_qty: 60,
    lots: [{ lot_code: "LOT-0012", note: "2 box lebih (+60)", opened_box_reason: null, over_receipt_reason: "Bonus supplier" }],
  };

  test("the flags are a surplus, a surplus over the tolerance, or a shortage", () => {
    expect([...PURCHASE_TRACKING_QUANTITY_FLAG]).toEqual(["SURPLUS", "SURPLUS_OVER_TOLERANCE", "SHORTAGE"]);
  });

  test("the follow-up of a PO has no shipped excess: the item flag replaces it", () => {
    expect([...PURCHASE_TRACKING_FOLLOW_UP]).toEqual(["OVERDUE_ARRIVAL", "PRODUCTION_BLOCKER"]);
  });

  test("an item has one flag or none, and its count surplus", () => {
    for (const flag of [...PURCHASE_TRACKING_QUANTITY_FLAG, null]) expect(itemSchema.shape.quantity_flag.safeParse(flag).success).toBe(true);
    expect(itemSchema.shape.quantity_flag.safeParse("EXCESS_SHIPPED").success).toBe(false);
    expect(itemSchema.shape.count_surplus_qty.safeParse(60).success).toBe(true);
    expect(itemSchema.shape.count_surplus_qty.safeParse(-60).success).toBe(false);
  });

  test("a PO row and a delivery row have the flags of their items", () => {
    for (const schema of [ResponsePurchaseTrackingRowSchema.shape.quantity_flags, ResponsePurchaseTrackingDeliverySchema.shape.quantity_flags]) {
      expect(schema.safeParse(["SURPLUS", "SHORTAGE"]).success).toBe(true);
      expect(schema.safeParse([]).success).toBe(true);
      expect(schema.safeParse(undefined).success).toBe(false);
      expect(schema.safeParse(["X"]).success).toBe(false);
    }
  });

  test("a shipment item has no count result before the receive, and no counted quantity before every lot is counted", () => {
    const schema = ResponsePurchaseTrackingShipmentItemSchema;
    expect(schema.safeParse(shipmentItem).success).toBe(false);
    expect(schema.parse({ ...shipmentItem, count_result: null }).count_result).toBeNull();
    expect(schema.parse({ ...shipmentItem, count_result: countResult }).count_result).toEqual(countResult);
    const waiting = { ...countResult, counted_qty: null, difference_qty: null, lots: [] };
    expect(schema.parse({ ...shipmentItem, count_result: waiting }).count_result).toEqual(waiting);
    expect(schema.safeParse({ ...shipmentItem, count_result: { ...countResult, counted_qty: -1 } }).success).toBe(false);
  });
});

// The paired FG of part B (BR13) left the tracking rows in S4-1 T34 (BR18, N8): an item line names its item instead.
describe("tracking paired FG removed (S4-1 BR18, N8)", () => {
  test("the shipment item and the PO item have no paired_fg, rm, rm_code, or rm_name key", () => {
    for (const shape of [ResponsePurchaseTrackingShipmentItemSchema.shape, ResponsePurchaseTrackingItemSchema.shape]) {
      for (const key of ["paired_fg", "rm", "rm_code", "rm_name"]) expect(key in shape, key).toBe(false);
    }
  });
});

describe("shipment arrival in one form: request additions (N2)", () => {
  const base = { idempotency_key: KEY, transport_method: "SEA", items: [{ po_item_slug: "item-1", quantity: 600 }] };
  const update = { idempotency_key: KEY, expected_revision: 1 };

  test("create accepts note, SJ data, and destinations; every new field is optional", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(base).success).toBe(true);
    const parsed = RequestPurchaseTrackingShipmentCreateSchema.parse({
      ...base,
      note: "  Kapal terlambat ",
      delivery_note_number: " SJ-001 ",
      delivery_note_date: "2026-12-01",
      destination_warehouse_slug: "gudang-rm",
      items: [{ po_item_slug: "item-1", quantity: 600, destination_warehouse_slug: "gudang-fg" }],
    });
    expect(parsed.note).toBe("Kapal terlambat");
    expect(parsed.delivery_note_number).toBe("SJ-001");
    expect(parsed.items[0]?.destination_warehouse_slug).toBe("gudang-fg");
  });

  test("create bounds note 1-500, SJ number 1-100, and refuses a bad SJ date", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "   " }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "x".repeat(500) }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, delivery_note_number: "" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, delivery_note_number: "x".repeat(101) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, delivery_note_date: "01-12-2026" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, destination_warehouse_slug: "" }).success).toBe(false);
  });

  test("update counts note, SJ data, and destination as a change; null clears SJ data", () => {
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse(update).success).toBe(false);
    for (const change of [{ note: "Revisi jadwal" }, { delivery_note_number: "SJ-9" }, { delivery_note_date: "2026-12-02" }, { destination_warehouse_slug: "gudang-rm" }]) {
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, ...change }).success).toBe(true);
    }
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, delivery_note_number: null, delivery_note_date: null }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, note: "" }).success).toBe(false);
  });

  test("create and update refuse the removed reason field; note replaces it", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, reason: "Kelebihan kirim" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, transit_days: 10, reason: "Revisi" }).success).toBe(false);
  });
});

describe("PO remark (BR21)", () => {
  const request = { idempotency_key: KEY, expected_version: 0, remark: "  Menunggu dokumen  " };

  test("accepts a trimmed remark of 0-1,000 characters; empty clears it", () => {
    expect(RequestPurchaseTrackingRemarkSchema.parse(request).remark).toBe("Menunggu dokumen");
    expect(RequestPurchaseTrackingRemarkSchema.parse({ ...request, remark: "   " }).remark).toBe("");
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, remark: "x".repeat(1000) }).success).toBe(true);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, remark: "x".repeat(1001) }).success).toBe(false);
  });

  test("expected_version is an integer of 0 or more and the key is a UUID", () => {
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, expected_version: 3 }).success).toBe(true);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, expected_version: -1 }).success).toBe(false);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, expected_version: 1.5 }).success).toBe(false);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, idempotency_key: "x" }).success).toBe(false);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, expected_version: undefined }).success).toBe(false);
  });

  test("note is optional, trimmed 1-500; unknown keys are refused", () => {
    expect(RequestPurchaseTrackingRemarkSchema.parse({ ...request, note: " Koreksi " }).note).toBe("Koreksi");
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, note: "  " }).success).toBe(false);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, note: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseTrackingRemarkSchema.safeParse({ ...request, extra: 1 }).success).toBe(false);
  });

  test("response carries text, version, updated_by, and updated_at", () => {
    const remark = { text: "Menunggu dokumen", version: 2, updated_by: "buyer@example.test", updated_at: "2026-12-11T10:00:00.000Z" };
    expect(ResponsePurchaseTrackingRemarkSchema.parse(remark).version).toBe(2);
    expect(ResponsePurchaseTrackingRemarkSchema.safeParse({ ...remark, version: 0 }).success).toBe(false);
    expect(ResponsePurchaseTrackingRemarkResultSchema.parse({ remark, replayed: true }).replayed).toBe(true);
  });

  test("the change history target adds REMARK, written with operation SET", () => {
    expect([...PURCHASE_TRACKING_CHANGE_TARGET]).toEqual(["PRODUCTION", "SHIPMENT", "REMARK", "PRODUCTION_BATCH", "PO_ETA"]);
    const change = {
      id: KEY, target: "REMARK", target_id: "po-1", operation: "SET", actor_email: "buyer@example.test", act_as_target_email: null,
      reason: "Koreksi", before: { text: "lama", version: 1 }, after: { text: "baru", version: 2 }, created_at: "2026-12-11T10:00:00.000Z",
    };
    expect(ResponsePurchaseTrackingChangeListSchema.safeParse({ items: [change], total: 1, page: 1, take: 25 }).success).toBe(true);
    expect(ResponsePurchaseTrackingChangeListSchema.safeParse({ items: [{ ...change, target: "NOTE" }], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
});

describe("shipment arrival in one form: response additions (N2)", () => {
  const shipment = {
    slug: "ship-1", po_slug: "po-1", transport_method: "SEA", reference: null, shipped_on: "2026-11-19", eta_date: null, arrived_on: null,
    is_shipped: true, overdue_days: null, missing_eta: true, revision: 1,
    items: [{ po_item_slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs", quantity: 600, count_result: null }],
    created_by: "buyer@example.test", updated_by: "buyer@example.test",
    created_at: "2026-11-18T10:00:00.000Z", updated_at: "2026-11-18T10:00:00.000Z",
  };
  const row = {
    slug: "po-1", po_number: "PO-2026-0001", category: "IMPORT", status: "ORDERED", payment_status: "UNPAID",
    supplier: { slug: "sup-1", name: "Supplier A" }, po_date: "2026-11-01", tracking_available: true, next_eta_date: null,
    overdue_days: null, missing_eta: false, follow_up: [], quantity_flags: [], totals: [],
  };
  const remark = { text: "Menunggu dokumen", version: 1, updated_by: "buyer@example.test", updated_at: "2026-12-11T10:00:00.000Z" };

  test("an old shipment payload still parses; every new field is absent", () => {
    const parsed = ResponsePurchaseTrackingShipmentSchema.parse(shipment);
    expect(parsed.note).toBeUndefined();
    expect(parsed.delivery_note_number).toBeUndefined();
    expect(parsed.destination).toBeUndefined();
    expect(parsed.documents).toBeUndefined();
    expect(parsed.is_received).toBeUndefined();
    expect(parsed.incoming_created).toBeUndefined();
  });

  test("the shipment qc_incoming carries an optional integer version", () => {
    const incoming = { slug: "incoming-a", code: "QCI-1", status: "AWAITING_RECEIPT" as const };
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, qc_incoming: { ...incoming, version: 3 } }).qc_incoming?.version).toBe(3);
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, qc_incoming: incoming }).qc_incoming?.version).toBeUndefined();
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, qc_incoming: { ...incoming, version: 1.5 } }).success).toBe(false);
  });

  test("a shipment carries note, SJ data, destinations, documents, is_received, and the incoming number", () => {
    const parsed = ResponsePurchaseTrackingShipmentSchema.parse({
      ...shipment,
      note: "Kapal terlambat",
      delivery_note_number: "SJ-001",
      delivery_note_date: "2026-12-01",
      destination: { slug: "gudang-rm", name: "Gudang RM" },
      items: [{ ...shipment.items[0], destination: { slug: "gudang-fg", name: "Gudang FG", kind: "FG" } }],
      documents: [{ slug: "doc-1", file_name: "sj.pdf", document_type: "DELIVERY_NOTE", size: 1024, url: "https://files.example.test/sj.pdf" }],
      is_received: false,
      qc_incoming: { slug: "incoming-a", code: "QCI-1", incoming_number: "QCI-202612-0001", status: "AWAITING_RECEIPT" },
      incoming_created: true,
    });
    expect(parsed.destination?.slug).toBe("gudang-rm");
    expect(parsed.items[0]?.destination?.kind).toBe("FG");
    expect(parsed.documents?.[0]?.document_type).toBe("DELIVERY_NOTE");
    expect(parsed.qc_incoming?.incoming_number).toBe("QCI-202612-0001");
    expect(parsed.incoming_created).toBe(true);
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, note: null, destination: null, delivery_note_date: null }).destination).toBeNull();
  });

  test("a document with an unknown type or a negative size is refused", () => {
    const document = { slug: "doc-1", file_name: "sj.pdf", document_type: "DELIVERY_NOTE", size: 1024, url: "https://files.example.test/sj.pdf" };
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, documents: [{ ...document, document_type: "INVOICE" }] }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, documents: [{ ...document, size: -1 }] }).success).toBe(false);
  });

  test("a list row adds eta_date, ata_date, and remark; the detail adds remark through the row", () => {
    expect(ResponsePurchaseTrackingRowSchema.parse(row).remark).toBeUndefined();
    const parsed = ResponsePurchaseTrackingRowSchema.parse({ ...row, eta_date: "2026-12-20", ata_date: null, remark });
    expect(parsed.eta_date).toEqual(new Date("2026-12-20T00:00:00.000Z"));
    expect(parsed.ata_date).toBeNull();
    expect(parsed.remark?.text).toBe("Menunggu dokumen");
    expect(ResponsePurchaseTrackingRowSchema.parse({ ...row, remark: null }).remark).toBeNull();
    expect(ResponsePurchaseTrackingDetailSchema.shape.remark.safeParse(remark).success).toBe(true);
  });
});

// S4-1 (BR6, BR8, BR18, BR22, api.md): a tracking item and a shipment item of an item line carry the required item (T34),
// the line unit id, the frozen line ratio, the item unit, and the quantity in the item unit. `unit` stays the line unit name.
describe("S4-1: item identity on tracking rows", () => {
  const ITEM_ID = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
  const itemFields = {
    item: { id: ITEM_ID, sku: "SHR-10", name: "Shrink 10", type: "RM" },
    unit_id: 2,
    item_unit_ratio: { n: "500", d: "1" },
    item_unit: { id: 1, name: "PCS" },
    item_unit_qty: 1_500,
  };
  const trackingItem = {
    slug: "poi-1", unit: "ROLL",
    ordered_qty: 3, cancelled_qty: 0, net_ordered_qty: 3, shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null,
    received_qty: 0, supplier_open_qty: 3, shippable_qty: 3, quantity_flag: null, count_surplus_qty: 0, production: null,
  };
  const shipmentItem = { po_item_slug: "poi-1", unit: "ROLL", quantity: 1, count_result: null };
  const itemKeys = ["item", "unit_id", "item_unit_ratio", "item_unit", "item_unit_qty"] as const;
  const withoutKey = (row: object, key: (typeof itemKeys)[number]) => {
    const { [key]: _omitted, ...rest } = { ...row, ...itemFields };
    return rest;
  };

  test("T34: a tracking item parses the item fields and is refused without one of them", () => {
    expect(ResponsePurchaseTrackingItemSchema.parse({ ...trackingItem, ...itemFields })).toMatchObject(itemFields);
    for (const key of itemKeys) expect(ResponsePurchaseTrackingItemSchema.safeParse(withoutKey(trackingItem, key)).success, key).toBe(false);
  });

  test("T34: a shipment item parses the item fields and is refused without one of them", () => {
    const shipmentFields = { ...itemFields, item_unit_qty: 500 };
    expect(ResponsePurchaseTrackingShipmentItemSchema.parse({ ...shipmentItem, ...shipmentFields })).toMatchObject(shipmentFields);
    for (const key of itemKeys) expect(ResponsePurchaseTrackingShipmentItemSchema.safeParse(withoutKey(shipmentItem, key)).success, key).toBe(false);
  });

  test("refuses a broken ratio or item type", () => {
    expect(ResponsePurchaseTrackingItemSchema.safeParse({ ...trackingItem, ...itemFields, item_unit_ratio: { n: "1", d: "0" } }).success).toBe(false);
    expect(ResponsePurchaseTrackingItemSchema.safeParse({ ...trackingItem, ...itemFields, item: { ...itemFields.item, type: "X" } }).success).toBe(false);
  });

  test("T34: a production item row (Delivery list) parses the item fields and is refused without one of them", () => {
    const row = {
      po: { slug: "po-1", po_number: "PO-1", po_date: "2027-03-01", category: "IMPORT", supplier: { slug: "sup-1", name: "Supplier A" } },
      po_item_slug: "poi-1", unit: "ROLL",
      net_ordered_qty: 3, shipped_qty: 0, outstanding_qty: -3,
      production: null, timeline_status: null, days_left: null, can_edit_production: true,
    };
    expect(ResponsePurchaseTrackingProductionItemSchema.parse({ ...row, ...itemFields })).toMatchObject(itemFields);
    for (const key of itemKeys) expect(ResponsePurchaseTrackingProductionItemSchema.safeParse(withoutKey(row, key)).success, key).toBe(false);
    expect(ResponsePurchaseTrackingProductionItemSchema.safeParse({ ...row, ...itemFields, item_unit_ratio: { n: "0", d: "1" } }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentItemSchema.safeParse({ ...shipmentItem, ...itemFields, item_unit_ratio: { n: "2", d: "x" } }).success).toBe(false);
  });

  test("T34 (AC19, BR26, N8): the rows drop rm, rm_code, rm_name, and paired_fg", () => {
    const rm = { rm: { code: "SHR-10", name: "Shrink 10" }, rm_code: "SHR-10", rm_name: "Shrink 10", paired_fg: null };
    expect(ResponsePurchaseTrackingItemSchema.parse({ ...trackingItem, ...itemFields, ...rm })).not.toHaveProperty("rm");
    const shipment = ResponsePurchaseTrackingShipmentItemSchema.parse({ ...shipmentItem, ...itemFields, ...rm });
    for (const key of ["rm_code", "rm_name", "paired_fg"]) expect(shipment).not.toHaveProperty(key);
  });

  test("S4-2b T32 (BR27): the BR22 error code QC_ITEM_FLOW_PENDING is retired", () => {
    expect("QC_ITEM_FLOW_PENDING" in PURCHASE_TRACKING_ERROR_CODE).toBe(false);
  });
});

describe("termin-tracking S2 and S3 contract lock", () => {
  const production = { idempotency_key: KEY, expected_revision: 0, stage: "IN_PRODUCTION" };
  const shipment = { idempotency_key: KEY, transport_method: "SEA", items: [{ po_item_slug: "item-1", quantity: 10 }] };

  test("registry gains AUTO_START and the three S3 enums", () => {
    expect([...PURCHASE_TRACKING_CHANGE_OPERATION]).toEqual(["SET", "CREATE", "UPDATE", "AUTO_START", "DELETE"]);
    expect([...PURCHASE_TRACKING_TIMELINE_STATUS]).toEqual(["FINISHED", "OVERDUE", "NOT_STARTED", "NEAR_FINISH", "FOLLOW_UP", "IN_PRODUCTION"]);
    expect([...PURCHASE_TRACKING_DELIVERY_TAB]).toEqual(["in_transit", "all"]);
    expect([...PURCHASE_TRACKING_DELIVERY_STATUS]).toEqual(["NOT_SHIPPED", "IN_TRANSIT", "LATE", "ARRIVED"]);
  });

  test("T26: a production request with planned_finish_date is refused; the response keeps the field", () => {
    const body = { ...production, production_days: 30 };
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...body, planned_finish_date: "2027-04-04" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...body, planned_finish_date: null }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse({ ...body, planned_finish_date: "2027-04-04" }).success).toBe(false);
    expect("planned_finish_date" in RequestPurchaseTrackingProductionBaseSchema.shape).toBe(false);
    expect("planned_finish_date" in ResponsePurchaseTrackingProductionSchema.shape).toBe(true);
  });

  test("production request: days 1-999", () => {
    const ok = { ...production, production_days: 30 };
    expect(RequestPurchaseTrackingProductionSchema.safeParse(ok).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...ok, production_days: 1 }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...ok, production_days: 999 }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...ok, production_days: null }).success).toBe(true);
  });

  test("AC22: production days 0, 1000, a decimal, or a text are refused", () => {
    const base = { ...production };
    for (const production_days of [0, 1000, 1.5, "30"]) {
      expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, production_days }).success).toBe(false);
    }
    expect(messages(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, production_days: 0 }))).toContain("Hari produksi minimal 1");
  });


  test("the production base schema takes production_days without a refinement", () => {
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse({ ...production, production_days: 30 }).success).toBe(true);
    expect(() => RequestPurchaseTrackingProductionBaseSchema.omit({ reason: true })).not.toThrow();
  });

  test("AC30, AC31, AC43: shipment create takes transit days 0-365", () => {
    const ok = { ...shipment, transit_days: 35 };
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(ok).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...ok, transit_days: 0 }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...ok, transit_days: 365 }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...ok, transit_days: null }).success).toBe(true);
    for (const transit_days of [-1, 366, 1.5]) {
      expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...ok, transit_days }).success).toBe(false);
    }
  });

  test("T40: create and update refuse eta_date (strict, 422)", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...shipment, eta_date: "2027-04-05" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...shipment, eta_date: null }).success).toBe(false);
    const update = { idempotency_key: KEY, expected_revision: 1, transit_days: 10 };
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, eta_date: "2027-04-05" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, eta_date: null }).success).toBe(false);
  });

  test("shipment create base schema stays extendable and takes transit_days", () => {
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse({ ...shipment, transit_days: 35 }).success).toBe(true);
    expect(() => RequestPurchaseTrackingShipmentCreateBaseSchema.extend({ extra: z.string().optional() })).not.toThrow();
  });

  test("shipment update takes transit days 0-365 and counts it as a change", () => {
    const base = { idempotency_key: KEY, expected_revision: 1 };
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: 10 }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: null }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: 366 }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transit_days: -1 }).success).toBe(false);
  });

  test("responses carry the new fields as optional", () => {
    const row = {
      po_item_slug: "item-1", stage: "IN_PRODUCTION", planned_start_date: "2027-03-05", planned_finish_date: "2027-04-04",
      actual_start_date: null, actual_finish_date: null, blocker_note: null, revision: 1, updated_by: "a@test.local", updated_at: "2027-03-05T00:00:00.000Z",
    };
    expect(ResponsePurchaseTrackingProductionSchema.safeParse(row).success).toBe(true);
    const parsed = ResponsePurchaseTrackingProductionSchema.parse({ ...row, production_days: 30, check_required: true });
    expect(parsed.production_days).toBe(30);
    expect(parsed.check_required).toBe(true);
    expect(ResponsePurchaseTrackingProductionSchema.parse({ ...row, production_days: null }).production_days).toBeNull();
  });

  test("production-items query: default take 50, category, trimmed search, window and unknown keys", () => {
    expect(QueryPurchaseTrackingProductionItemSchema.parse({})).toEqual({ page: 1, take: 50 });
    expect(QueryPurchaseTrackingProductionItemSchema.parse({ category: "IMPORT", search: "  rm-1 ", page: "2", take: "100" })).toEqual({
      category: "IMPORT", search: "rm-1", page: 2, take: 100,
    });
    expect(QueryPurchaseTrackingProductionItemSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryPurchaseTrackingProductionItemSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
    expect(QueryPurchaseTrackingProductionItemSchema.safeParse({ category: "OTHER" }).success).toBe(false);
    expect(QueryPurchaseTrackingProductionItemSchema.safeParse({ tab: "all" }).success).toBe(false);
    expect(QueryPurchaseTrackingProductionItemSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });

  test("deliveries query: tab in_transit by default, take 50, search and category", () => {
    expect(QueryPurchaseTrackingDeliverySchema.parse({})).toEqual({ tab: "in_transit", page: 1, take: 50 });
    expect(QueryPurchaseTrackingDeliverySchema.parse({ tab: "all", category: "LOCAL", search: " SEA " })).toEqual({
      tab: "all", category: "LOCAL", search: "SEA", page: 1, take: 50,
    });
    expect(QueryPurchaseTrackingDeliverySchema.safeParse({ tab: "history" }).success).toBe(false);
    expect(QueryPurchaseTrackingDeliverySchema.safeParse({ status: "LATE" }).success).toBe(false);
  });

  const productionRow = {
    po: { slug: "po-1", po_number: "PO-1", po_date: "2027-03-01", category: "IMPORT", supplier: { slug: "sup-1", name: "Supplier A" } },
    po_item_slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs",
    net_ordered_qty: 900, shipped_qty: 600, outstanding_qty: -300,
    production: null, timeline_status: "IN_PRODUCTION", days_left: 21, can_edit_production: true,
  };

  test("AC26, AC29: production-items response with negative outstanding and positive summary quantities", () => {
    const body = {
      items: [productionRow], total: 1, page: 1, take: 50,
      summary: { po_count: 2, item_count: 3, supplier_count: 2, outstanding_by_unit: [{ unit: "pcs", qty: "350" }, { unit: "L", qty: "2.5" }] },
    };
    expect(ResponsePurchaseTrackingProductionItemListSchema.safeParse(body).success).toBe(true);
    expect(ResponsePurchaseTrackingProductionItemListSchema.safeParse({ ...body, items: [{ ...productionRow, outstanding_qty: 0 }] }).success).toBe(false);
    expect(ResponsePurchaseTrackingProductionItemListSchema.safeParse({ ...body, items: [{ ...productionRow, timeline_status: null, days_left: null }] }).success).toBe(true);
    expect(ResponsePurchaseTrackingProductionItemListSchema.safeParse({ ...body, items: [{ ...productionRow, timeline_status: "LATE" }] }).success).toBe(false);
    for (const qty of ["-350", "0", "abc", "1,5"]) {
      expect(ResponsePurchaseTrackingProductionItemListSchema.safeParse({ ...body, summary: { ...body.summary, outstanding_by_unit: [{ unit: "pcs", qty }] } }).success).toBe(false);
    }
  });

  test("AC33: deliveries response row has transit days, status and late days", () => {
    const row = {
      slug: "shp-1", transport_method: "SEA", reference: null, shipped_on: "2027-03-01", eta_date: "2027-04-05", transit_days: 35, arrived_on: null,
      po: { slug: "po-1", po_number: "PO-1", category: "IMPORT", status: "ORDERED", supplier: { slug: "sup-1", name: "Supplier A" } },
      item_count: 2, status: "IN_TRANSIT", late_days: 0, quantity_flags: [],
    };
    const body = { items: [row, { ...row, slug: "shp-2", status: "ARRIVED", arrived_on: "2027-04-07", late_days: 2 }], total: 2, page: 1, take: 50 };
    expect(ResponsePurchaseTrackingDeliveryListSchema.safeParse(body).success).toBe(true);
    expect(ResponsePurchaseTrackingDeliveryListSchema.safeParse({ ...body, items: [{ ...row, late_days: null, eta_date: null, transit_days: null }] }).success).toBe(true);
    expect(ResponsePurchaseTrackingDeliveryListSchema.safeParse({ ...body, items: [{ ...row, status: "WAITING" }] }).success).toBe(false);
    expect(ResponsePurchaseTrackingDeliveryListSchema.safeParse({ ...body, items: [{ ...row, late_days: -1 }] }).success).toBe(false);
  });
});

describe("S3 amendment: finish and arrival status fields (BR33, BR34, T48)", () => {
  test("the enum lists the three statuses", () => {
    expect([...PURCHASE_TRACKING_ARRIVAL_STATUS]).toEqual(["ON_TIME", "LATE", "EARLY"]);
  });

  test("a production item row takes finish_deviation_days and finish_status, both optional", () => {
    const row = ResponsePurchaseTrackingProductionItemSchema.shape;
    expect(row.finish_deviation_days.safeParse(-3).success).toBe(true);
    expect(row.finish_deviation_days.safeParse(null).success).toBe(true);
    expect(row.finish_deviation_days.safeParse(undefined).success).toBe(true);
    expect(row.finish_deviation_days.safeParse(1.5).success).toBe(false);
    expect(row.finish_status.safeParse("EARLY").success).toBe(true);
    expect(row.finish_status.safeParse(null).success).toBe(true);
    expect(row.finish_status.safeParse(undefined).success).toBe(true);
    expect(row.finish_status.safeParse("DONE").success).toBe(false);
  });

  test("a delivery row takes arrival_deviation_days and arrival_status, both optional", () => {
    const row = ResponsePurchaseTrackingDeliverySchema.shape;
    expect(row.arrival_deviation_days.safeParse(3).success).toBe(true);
    expect(row.arrival_deviation_days.safeParse(null).success).toBe(true);
    expect(row.arrival_deviation_days.safeParse(undefined).success).toBe(true);
    expect(row.arrival_deviation_days.safeParse(0.5).success).toBe(false);
    expect(row.arrival_status.safeParse("LATE").success).toBe(true);
    expect(row.arrival_status.safeParse(null).success).toBe(true);
    expect(row.arrival_status.safeParse("ARRIVED").success).toBe(false);
  });
});

describe("S3 amendment B: requests without client dates (BR35, AC52, T53)", () => {
  const production = { idempotency_key: KEY, expected_revision: 0, stage: "IN_PRODUCTION" as const };
  const shipment = { idempotency_key: KEY, transport_method: "SEA", items: [{ po_item_slug: "item-1", quantity: 1 }] };

  test("the production request takes finished and production_days", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...production, finished: true }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...production, finished: false }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...production, finished: "yes" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...production, production_days: 30 }).success).toBe(true);
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse({ ...production, finished: true }).success).toBe(true);
  });

  test("AC52: the production request refuses the start and actual dates", () => {
    for (const field of ["planned_start_date", "actual_start_date", "actual_finish_date"]) {
      for (const value of ["2027-03-05", null]) {
        expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...production, [field]: value }).success).toBe(false);
        expect(RequestPurchaseTrackingProductionBaseSchema.safeParse({ ...production, [field]: value }).success).toBe(false);
      }
    }
  });

  test("AC59 (BR39, supersedes the AC52 refusal): the shipment requests take an optional business-day shipped_on", () => {
    const update = { idempotency_key: KEY, expected_revision: 1 };
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...shipment, shipped_on: "2027-03-05" }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse({ ...shipment, shipped_on: "2027-03-05" }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(shipment).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, shipped_on: "2027-03-07" }).success).toBe(true);
  });

  test("AC60 (BR39): shipped_on refuses null and a value that is not a business day", () => {
    const update = { idempotency_key: KEY, expected_revision: 1 };
    for (const value of [null, "2027-13-01", "05/03/2027", ""]) {
      expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...shipment, shipped_on: value }).success).toBe(false);
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, shipped_on: value }).success).toBe(false);
    }
  });

  test("AC53: shipment create takes transit_days without a ship date", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...shipment, transit_days: 35 }).success).toBe(true);
  });

  test("the response schemas keep the date fields", () => {
    for (const key of ["planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date"]) {
      expect(key in ResponsePurchaseTrackingProductionSchema.shape).toBe(true);
    }
    expect("shipped_on" in ResponsePurchaseTrackingShipmentSchema.shape).toBe(true);
  });
});

describe("production batches (PB-BR1 to PB-BR12)", () => {
  const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

  test("the change journal knows the target PRODUCTION_BATCH and the operation DELETE", () => {
    expect(PURCHASE_TRACKING_CHANGE_TARGET).toContain("PRODUCTION_BATCH");
    expect(PURCHASE_TRACKING_CHANGE_OPERATION).toContain("DELETE");
  });

  test("the batch error codes exist", () => {
    expect(PURCHASE_TRACKING_ERROR_CODE.BATCH_REQUIRED).toBe("BATCH_REQUIRED");
    expect(PURCHASE_TRACKING_ERROR_CODE.QUANTITY_ALREADY_SHIPPED).toBe("QUANTITY_ALREADY_SHIPPED");
    expect(PURCHASE_TRACKING_ERROR_CODE.QUANTITY_NOT_FINISHED).toBe("QUANTITY_NOT_FINISHED");
  });

  describe("create command", () => {
    test("needs a key and a quantity; days and note are optional", () => {
      expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY, quantity: 600 }).success).toBe(true);
      expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY, quantity: 600, production_days: 7, blocker_note: "Menunggu bahan" }).success).toBe(true);
      expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ quantity: 600 }).success).toBe(false);
      expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    });

    test("refuses a zero, negative, or three decimal quantity, and days outside 1 to 999", () => {
      for (const quantity of [0, -1, 1.234]) expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY, quantity }).success).toBe(false);
      for (const production_days of [0, 1000, 1.5]) expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY, quantity: 1, production_days }).success).toBe(false);
    });

    test("is strict: no date, no stage, no revision", () => {
      for (const extra of [{ planned_start_date: "2026-12-14" }, { stage: "WAITING" }, { expected_revision: 1 }]) {
        expect(RequestPurchaseTrackingBatchCreateSchema.safeParse({ idempotency_key: KEY, quantity: 1, ...extra }).success).toBe(false);
      }
    });
  });

  describe("update command", () => {
    test("needs a key and the revision of the batch (at least 1)", () => {
      expect(RequestPurchaseTrackingBatchUpdateSchema.safeParse({ idempotency_key: KEY, expected_revision: 1 }).success).toBe(true);
      expect(RequestPurchaseTrackingBatchUpdateSchema.safeParse({ idempotency_key: KEY, expected_revision: 0 }).success).toBe(false);
      expect(RequestPurchaseTrackingBatchUpdateSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    });

    test("carries quantity, days, note, finished, and reason; the base has no refinement and is strict", () => {
      const body = { idempotency_key: KEY, expected_revision: 2, quantity: 400, production_days: 10, blocker_note: null, finished: true, reason: "Koreksi" };
      expect(RequestPurchaseTrackingBatchUpdateSchema.safeParse(body).success).toBe(true);
      expect(RequestPurchaseTrackingBatchUpdateSchema.safeParse({ ...body, stage: "READY_TO_SHIP" }).success).toBe(false);
      expect(RequestPurchaseTrackingBatchUpdateBaseSchema.omit({ idempotency_key: true }).safeParse({ expected_revision: 1 }).success).toBe(true);
    });
  });

  describe("delete command", () => {
    test("needs a key and the revision; the reason is optional", () => {
      expect(RequestPurchaseTrackingBatchDeleteSchema.safeParse({ idempotency_key: KEY, expected_revision: 1 }).success).toBe(true);
      expect(RequestPurchaseTrackingBatchDeleteSchema.safeParse({ idempotency_key: KEY, expected_revision: 1, reason: "Salah input" }).success).toBe(true);
      expect(RequestPurchaseTrackingBatchDeleteSchema.safeParse({ expected_revision: 1 }).success).toBe(false);
    });
  });

  describe("params", () => {
    test("the batch route has the PO, item, and batch slugs", () => {
      expect(ParamPurchaseTrackingBatchSchema.safeParse({ poSlug: "po-a", poItemSlug: "item-a", batchSlug: "pbt-abc" }).success).toBe(true);
      expect(ParamPurchaseTrackingBatchSchema.safeParse({ poSlug: "po-a", poItemSlug: "item-a" }).success).toBe(false);
    });
  });

  describe("response", () => {
    const batch = {
      slug: "pbt-abc",
      batch_no: 1,
      quantity: 600,
      stage: "READY_TO_SHIP",
      planned_start_date: new Date("2026-12-14T00:00:00.000Z"),
      planned_finish_date: new Date("2026-12-21T00:00:00.000Z"),
      production_days: 7,
      check_required: false,
      actual_start_date: new Date("2026-12-14T00:00:00.000Z"),
      actual_finish_date: new Date("2026-12-20T00:00:00.000Z"),
      blocker_note: null,
      revision: 3,
      updated_by: "buyer@test.local",
      updated_at: new Date("2026-12-20T03:00:00.000Z"),
    };

    test("a batch response has the number, quantity, stage, dates, days, note, and revision", () => {
      expect(ResponsePurchaseTrackingBatchSchema.safeParse(batch).success).toBe(true);
      expect(ResponsePurchaseTrackingBatchSchema.safeParse({ ...batch, quantity: 0 }).success).toBe(false);
    });

    test("an item gains optional batches, finished_qty, and unallocated_qty (additive, H06)", () => {
      for (const key of ["batches", "finished_qty", "unallocated_qty"]) expect(key in ResponsePurchaseTrackingItemSchema.shape).toBe(true);
      const old = { ...ResponsePurchaseTrackingItemSchema.shape };
      expect(old.batches.isOptional()).toBe(true);
      expect(old.finished_qty.isOptional()).toBe(true);
      expect(old.unallocated_qty.isOptional()).toBe(true);
    });

    test("a delete response names the removed batch", () => {
      expect(ResponsePurchaseTrackingBatchDeleteSchema.safeParse({ slug: "pbt-abc", batch_no: 2 }).success).toBe(true);
    });
  });
});

// PU4 contract lock (docs/modules/purchase/tracking-simplify/api.md → Contract changes).
describe("PO Tracking simplify (PU4)", () => {
  const poEta = { idempotency_key: KEY, expected_version: 0, eta_date: "2027-01-15", reason: "Kendala produksi" };

  test("constants hold the values of the design", () => {
    expect([...PURCHASE_TRACKING_PO_STATUS]).toEqual([
      "ORDERED", "WAITING_SHIPMENT", "IN_TRANSIT", "PARTIALLY_RECEIVED", "FULLY_RECEIVED", "COMPLETED", "CANCELLED",
    ]);
    expect([...PURCHASE_TRACKING_INDICATOR]).toEqual(["OVERDUE", "UPCOMING_ETA", "MISSING_PACKING_LIST", "PENDING_QC", "DELIVERY_ISSUE", "ON_SCHEDULE"]);
    expect([...PURCHASE_TRACKING_NEXT_ACTION]).toEqual([
      "FOLLOW_UP_SUPPLIER", "COMPLETE_PACKING_LIST", "DECIDE_REJECT_FOLLOWUP", "CREATE_DELIVERY", "MONITOR_QC", "MONITOR",
    ]);
    expect([...PURCHASE_TRACKING_ETA_HISTORY_KIND]).toEqual(["INITIAL", "PO_REVISION", "SHIPMENT_SET", "SHIPMENT_REVISION"]);
    expect([...PURCHASE_TRACKING_ETA_HISTORY_SOURCE]).toEqual(["PO", "TRACKING", "PO_AMEND", "SHIPMENT"]);
    expect(PURCHASE_TRACKING_ERROR_CODE.ETA_NOT_REVISABLE).toBe("ETA_NOT_REVISABLE");
  });

  describe("PUT /:poSlug/eta body", () => {
    test("accepts the first set without a reason and a revision with one", () => {
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, reason: undefined }).success).toBe(true);
      expect(RequestPurchaseTrackingPoEtaSchema.parse({ ...poEta, reason: "  Kendala produksi  " }).reason).toBe("Kendala produksi");
    });

    test("bounds the reason to 1-500 characters after trim", () => {
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, reason: "   " }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, reason: "x".repeat(501) }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, reason: "x".repeat(500) }).success).toBe(true);
    });

    test("AB3: refuses tracking_status, initial_eta_date, and any count key (strict)", () => {
      for (const extra of [
        { tracking_status: "COMPLETED" }, { initial_eta_date: "2027-01-01" }, { version: 5 }, { po_slug: "po-2" },
        { open: 3 }, { in_transit: 1 }, { completed: 9 }, { cards: { open: 1 } },
      ]) {
        expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, ...extra }).success).toBe(false);
      }
    });

    test("needs the key, a version of 0 or more, and a valid business date", () => {
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, idempotency_key: "x" }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, expected_version: -1 }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, expected_version: 1.5 }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, eta_date: "2027-02-30" }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, eta_date: "15-01-2027" }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...poEta, eta_date: undefined }).success).toBe(false);
    });
  });

  describe("GET / query", () => {
    test("tracking_status belongs to its tab; a value outside the tab is refused at tracking_status", () => {
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", tracking_status: "WAITING_SHIPMENT" }).success).toBe(true);
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", tracking_status: "FULLY_RECEIVED" }).success).toBe(true);
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "history", tracking_status: "COMPLETED" }).success).toBe(true);
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "history", tracking_status: "CANCELLED" }).success).toBe(true);
      for (const query of [{ tab: "active", tracking_status: "COMPLETED" }, { tab: "active", tracking_status: "CANCELLED" }, { tab: "history", tracking_status: "IN_TRANSIT" }]) {
        const result = QueryPurchaseTrackingSchema.safeParse(query);
        expect(result.success).toBe(false);
        expect(result.error?.issues.some((issue) => issue.path[0] === "tracking_status")).toBe(true);
      }
      expect(QueryPurchaseTrackingSchema.safeParse({ tracking_status: "DRAFT" }).success).toBe(false);
    });

    test("indicator is OVERDUE or UPCOMING_ETA, on the active tab only", () => {
      expect(QueryPurchaseTrackingSchema.safeParse({ indicator: "OVERDUE" }).success).toBe(true);
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", indicator: "UPCOMING_ETA", tracking_status: "IN_TRANSIT" }).success).toBe(true);
      expect(QueryPurchaseTrackingSchema.safeParse({ indicator: "PENDING_QC" }).success).toBe(false);
      const history = QueryPurchaseTrackingSchema.safeParse({ tab: "history", indicator: "OVERDUE" });
      expect(history.success).toBe(false);
      expect(history.error?.issues.some((issue) => issue.path[0] === "indicator")).toBe(true);
    });

    test("the old query still parses and adds no default key", () => {
      expect(QueryPurchaseTrackingSchema.parse({})).toEqual({ tab: "active", page: 1, take: 25 });
      expect(QueryPurchaseTrackingSchema.safeParse({ tab: "history", status: "RECEIVED" }).success).toBe(true);
    });
  });

  describe("GET /:poSlug/eta-history query", () => {
    test("defaults to page 1 and take 25 and refuses unknown keys", () => {
      expect(QueryPurchaseTrackingEtaHistorySchema.parse({})).toEqual({ page: 1, take: 25 });
      expect(QueryPurchaseTrackingEtaHistorySchema.safeParse({ kind: "INITIAL" }).success).toBe(false);
    });
  });

  describe("responses: new fields are optional and kept when sent", () => {
    const row = {
      slug: "po-1", po_number: "PO-2026-0001", category: "IMPORT", status: "ORDERED", payment_status: "UNPAID",
      supplier: { slug: "sup-1", name: "Supplier A" }, po_date: "2026-11-01", tracking_available: true, next_eta_date: null,
      overdue_days: null, missing_eta: false, follow_up: [], quantity_flags: [],
      totals: [{ unit: "pcs", ordered_qty: 10, shipped_qty: 4, remaining_to_ship_qty: 6, excess_shipped_qty: 0, received_qty: 0, supplier_open_qty: 10 }],
    };
    const newRowFields = {
      tracking_status: "IN_TRANSIT", indicators: ["UPCOMING_ETA", "MISSING_PACKING_LIST"], latest_eta_date: "2027-01-15",
      next_action: "COMPLETE_PACKING_LIST", item_count: 3, references: ["BL-1", "BL-2"], source: "MANUAL", priority: null,
    };
    const paging = { total: 1, page: 1, take: 25, query: { tab: "active", page: 1, take: 25 } };
    const cards = { open: 5, waiting_shipment: 1, in_transit: 2, upcoming_eta: 1, overdue: 1, partially_received: 0, completed: 4 };

    test("an old row and an old list payload still parse; every new field is absent", () => {
      const parsed = ResponsePurchaseTrackingListSchema.parse({ items: [row], ...paging });
      const first = parsed.items[0];
      for (const key of ["tracking_status", "indicators", "latest_eta_date", "next_action", "item_count", "references", "source", "priority"]) {
        expect(first && key in first).toBe(false);
      }
      expect(parsed.summary).toBeUndefined();
      expect(parsed.items[0]?.totals[0] && "in_transit_qty" in parsed.items[0].totals[0]).toBe(false);
    });

    test("a row keeps each new field", () => {
      const parsed = ResponsePurchaseTrackingRowSchema.parse({
        ...row, ...newRowFields, totals: [{ ...row.totals[0], in_transit_qty: 4 }],
      });
      expect(parsed.tracking_status).toBe("IN_TRANSIT");
      expect(parsed.indicators).toEqual(["UPCOMING_ETA", "MISSING_PACKING_LIST"]);
      // zDate parses the wire date into a Date.
      expect(parsed.latest_eta_date).toEqual(new Date("2027-01-15"));
      expect(parsed.next_action).toBe("COMPLETE_PACKING_LIST");
      expect(parsed.item_count).toBe(3);
      expect(parsed.references).toEqual(["BL-1", "BL-2"]);
      expect(parsed.source).toBe("MANUAL");
      expect(parsed.priority).toBeNull();
      expect(parsed.totals[0]?.in_transit_qty).toBe(4);
    });

    test("a row refuses a value outside the new enums and more than 10 references", () => {
      expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, tracking_status: "DRAFT" }).success).toBe(false);
      expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, indicators: ["LATE"] }).success).toBe(false);
      expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, next_action: "PAY" }).success).toBe(false);
      expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, references: Array.from({ length: 11 }, (_, index) => `BL-${index}`) }).success).toBe(false);
      expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, totals: [{ ...row.totals[0], in_transit_qty: -1 }] }).success).toBe(false);
    });

    test("the list keeps summary.cards and refuses a negative count", () => {
      const parsed = ResponsePurchaseTrackingListSchema.parse({ items: [row], ...paging, summary: { cards } });
      expect(parsed.summary?.cards).toEqual(cards);
      expect(ResponsePurchaseTrackingListSchema.safeParse({ items: [row], ...paging, summary: { cards: { ...cards, open: -1 } } }).success).toBe(false);
      expect(ResponsePurchaseTrackingListSchema.safeParse({ items: [row], ...paging, summary: { cards: { open: 1 } } }).success).toBe(false);
    });

    const eta = { initial_eta_date: "2027-01-10", po_eta_date: "2027-01-18", latest_eta_date: "2027-01-18", initial_delay_days: 8, version: 2, can_revise: true };
    const qc = { undecided_qty: 1, hold_qty: 2, good_qty: 3, reject_qty: 0.5, good_shortfall_qty: 4 };
    const detailItem = {
      slug: "item-1", ...ROW_ITEM_FIELDS, unit: "pcs", ordered_qty: 10, cancelled_qty: 0, net_ordered_qty: 10, shipped_qty: 4,
      remaining_to_ship_qty: 6, excess_shipped_qty: 0, received_qty: 0, supplier_open_qty: 10, shippable_qty: 6,
      quantity_flag: null, count_surplus_qty: 0, production: null,
    };
    const detail = { ...row, expected_delivery_date: null, shipment_data_available: true, items: [detailItem], capabilities: { mode: "EDIT", can_write: true } };

    test("an old detail payload still parses; every new field is absent", () => {
      const parsed = ResponsePurchaseTrackingDetailSchema.parse(detail);
      expect(parsed.eta).toBeUndefined();
      expect(parsed.pending_reject_followup_count).toBeUndefined();
      expect(parsed.items[0]?.in_transit_qty).toBeUndefined();
      expect(parsed.items[0]?.qc).toBeUndefined();
    });

    test("a detail keeps eta, QC quantities, in-transit quantity, and the follow-up count", () => {
      const parsed = ResponsePurchaseTrackingDetailSchema.parse({
        ...detail, ...newRowFields, eta, pending_reject_followup_count: 2,
        items: [{ ...detailItem, in_transit_qty: 4, qc }], totals: [{ ...row.totals[0], in_transit_qty: 4, qc }],
      });
      expect(parsed.eta).toEqual({
        ...eta, initial_eta_date: new Date("2027-01-10"), po_eta_date: new Date("2027-01-18"), latest_eta_date: new Date("2027-01-18"),
      });
      expect(parsed.pending_reject_followup_count).toBe(2);
      expect(parsed.items[0]?.in_transit_qty).toBe(4);
      expect(parsed.items[0]?.qc).toEqual(qc);
      expect(parsed.totals[0]?.qc).toEqual(qc);
    });

    test("the eta block allows empty dates (no ETA row) and refuses version below 0", () => {
      const empty = { initial_eta_date: null, po_eta_date: null, latest_eta_date: null, initial_delay_days: null, version: 0, can_revise: false };
      expect(ResponsePurchaseTrackingEtaSchema.parse(empty).version).toBe(0);
      expect(ResponsePurchaseTrackingEtaSchema.safeParse({ ...empty, version: -1 }).success).toBe(false);
      expect(ResponsePurchaseTrackingDetailSchema.safeParse({ ...detail, eta: { ...eta, can_revise: "yes" } }).success).toBe(false);
      expect(ResponsePurchaseTrackingDetailSchema.safeParse({ ...detail, items: [{ ...detailItem, qc: { ...qc, good_qty: -1 } }] }).success).toBe(false);
      expect(ResponsePurchaseTrackingDetailSchema.safeParse({ ...detail, pending_reject_followup_count: -1 }).success).toBe(false);
    });

    test("PUT result carries the eta block and an optional replayed flag", () => {
      expect(ResponsePurchaseTrackingPoEtaResultSchema.parse({ eta }).replayed).toBeUndefined();
      expect(ResponsePurchaseTrackingPoEtaResultSchema.parse({ eta, replayed: true }).replayed).toBe(true);
      expect(ResponsePurchaseTrackingPoEtaResultSchema.safeParse({ replayed: true }).success).toBe(false);
    });

    test("a shipment keeps the optional missing_packing_list flag", () => {
      expect("missing_packing_list" in ResponsePurchaseTrackingShipmentSchema.shape).toBe(true);
      expect(ResponsePurchaseTrackingShipmentSchema.shape.missing_packing_list.isOptional()).toBe(true);
    });

    test("the change history accepts a PO_ETA row", () => {
      const change = {
        id: KEY, target: "PO_ETA", target_id: "po-id", operation: "UPDATE", actor_email: "buyer@example.test", act_as_target_email: null,
        reason: "Kendala", before: { eta_date: "2027-01-10" }, after: { eta_date: "2027-01-15" }, created_at: "2026-12-28T10:00:00.000Z",
      };
      expect(ResponsePurchaseTrackingChangeListSchema.safeParse({ items: [change], total: 1, page: 1, take: 25 }).success).toBe(true);
    });
  });

  describe("eta-history response", () => {
    const entry = {
      kind: "PO_REVISION", revision_no: 1, eta_date: "2027-01-15", previous_eta_date: "2027-01-10", source: "TRACKING",
      shipment: null, reason: "Kendala produksi", actor_email: "buyer@example.test", created_at: "2026-12-28T10:00:00.000Z",
    };
    const paging = { total: 1, page: 1, take: 25 };

    test("parses each kind with its nullable fields", () => {
      const initial = { ...entry, kind: "INITIAL", revision_no: null, previous_eta_date: null, source: "PO", reason: null, actor_email: null };
      const shipment = { ...entry, kind: "SHIPMENT_REVISION", source: "SHIPMENT", shipment: { slug: "shp-1", reference: null } };
      expect(ResponsePurchaseTrackingEtaHistoryListSchema.parse({ items: [initial, entry, shipment], total: 3, page: 1, take: 25 }).items).toHaveLength(3);
    });

    test("refuses an unknown kind, an unknown source, and a revision number below 1", () => {
      expect(ResponsePurchaseTrackingEtaHistoryListSchema.safeParse({ items: [{ ...entry, kind: "DELETE" }], ...paging }).success).toBe(false);
      expect(ResponsePurchaseTrackingEtaHistoryListSchema.safeParse({ items: [{ ...entry, source: "WEB" }], ...paging }).success).toBe(false);
      expect(ResponsePurchaseTrackingEtaHistoryListSchema.safeParse({ items: [{ ...entry, revision_no: 0 }], ...paging }).success).toBe(false);
    });
  });
});

describe("shipment ETA lists and PO ETA as days (shipment-eta-list BR1 to BR9)", () => {
  const row = {
    slug: "po-1", po_number: "PO-2027-0001", category: "IMPORT", status: "ORDERED", payment_status: "UNPAID",
    supplier: { slug: "sup-1", name: "Supplier A" }, po_date: "2027-01-02", tracking_available: true, next_eta_date: null,
    overdue_days: null, missing_eta: false, follow_up: [], quantity_flags: [], totals: [],
  };
  const slot = { no: 1, eta_date: "2027-01-05", arrived_on: null };

  test("H06: a row without the new fields still parses", () => {
    const parsed = ResponsePurchaseTrackingRowSchema.parse(row);
    for (const key of ["shipment_etas", "shipment_count", "unshipped_eta"]) expect(key in parsed).toBe(false);
  });

  test("a row keeps the shipment ETAs, the shipment count, and the unshipped ETA", () => {
    const parsed = ResponsePurchaseTrackingRowSchema.parse({
      ...row,
      shipment_etas: [slot, { no: 2, eta_date: null, arrived_on: "2027-01-06" }, { no: 3, eta_date: null, arrived_on: null }],
      shipment_count: 8,
      unshipped_eta: { eta_date: "2027-02-01" },
    });
    expect(parsed.shipment_etas?.[0]).toEqual({ no: 1, eta_date: new Date("2027-01-05"), arrived_on: null });
    expect(parsed.shipment_etas?.[1]?.arrived_on).toEqual(new Date("2027-01-06"));
    expect(parsed.shipment_count).toBe(8);
    expect(parsed.unshipped_eta).toEqual({ eta_date: new Date("2027-02-01") });
    expect(ResponsePurchaseTrackingRowSchema.parse({ ...row, unshipped_eta: null }).unshipped_eta).toBeNull();
    expect(ResponsePurchaseTrackingRowSchema.parse({ ...row, unshipped_eta: { eta_date: null } }).unshipped_eta).toEqual({ eta_date: null });
    expect(ResponsePurchaseTrackingRowSchema.parse({ ...row, shipment_etas: [], shipment_count: 0 }).shipment_etas).toEqual([]);
  });

  test("a row refuses a fourth shipment ETA, a number below 1, and a negative count", () => {
    const four = [1, 2, 3, 4].map((no) => ({ ...slot, no }));
    expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, shipment_etas: four }).success).toBe(false);
    expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, shipment_etas: [{ ...slot, no: 0 }] }).success).toBe(false);
    expect(ResponsePurchaseTrackingRowSchema.safeParse({ ...row, shipment_count: -1 }).success).toBe(false);
    expect(ResponsePurchaseTrackingShipmentEtaSchema.safeParse(slot).success).toBe(true);
    expect(ResponsePurchaseTrackingShipmentEtaSchema.safeParse({ no: 1, arrived_on: null }).success).toBe(false);
  });

  test("a delivery row parses with and without the entry number and the shipment count", () => {
    const delivery = {
      slug: "shp-1", transport_method: "SEA", reference: null, shipped_on: "2027-01-02", eta_date: "2027-01-05", transit_days: 3, arrived_on: null,
      po: { slug: "po-1", po_number: "PO-1", category: "IMPORT", status: "ORDERED", supplier: { slug: "sup-1", name: "Supplier A" } },
      item_count: 1, status: "IN_TRANSIT", late_days: 0, quantity_flags: [],
    };
    const old = ResponsePurchaseTrackingDeliverySchema.parse(delivery);
    expect("shipment_no" in old || "shipment_count" in old).toBe(false);
    const parsed = ResponsePurchaseTrackingDeliverySchema.parse({ ...delivery, shipment_no: 2, shipment_count: 5 });
    expect([parsed.shipment_no, parsed.shipment_count]).toEqual([2, 5]);
    expect(ResponsePurchaseTrackingDeliverySchema.safeParse({ ...delivery, shipment_no: 0 }).success).toBe(false);
    expect(ResponsePurchaseTrackingDeliverySchema.safeParse({ ...delivery, shipment_count: 0 }).success).toBe(false);
  });

  test("the ETA block takes po_eta_lead_days as a number, null, or absent", () => {
    const eta = { initial_eta_date: null, po_eta_date: null, latest_eta_date: null, initial_delay_days: null, version: 0, can_revise: true };
    expect(ResponsePurchaseTrackingEtaSchema.parse({ ...eta, po_eta_lead_days: 95 }).po_eta_lead_days).toBe(95);
    expect(ResponsePurchaseTrackingEtaSchema.parse({ ...eta, po_eta_lead_days: null }).po_eta_lead_days).toBeNull();
    expect("po_eta_lead_days" in ResponsePurchaseTrackingEtaSchema.parse(eta)).toBe(false);
    expect(ResponsePurchaseTrackingEtaSchema.safeParse({ ...eta, po_eta_lead_days: -1 }).success).toBe(false);
  });

  describe("PUT /:poSlug/eta days body (BR7, BR8)", () => {
    const body = { idempotency_key: KEY, expected_version: 0, lead_time_days: 95 };

    test("accepts 0 and 365 days, and the reason is optional", () => {
      for (const lead_time_days of [0, 365]) {
        expect(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, lead_time_days }).success).toBe(true);
      }
      expect(RequestPurchaseTrackingPoEtaDaysSchema.parse({ ...body, reason: "  Kendala produksi  " }).reason).toBe("Kendala produksi");
    });

    test("refuses each invalid day count with its message", () => {
      const cases: [unknown, string][] = [
        [-1, "Lead time minimal 0 hari"],
        [366, "Lead time maksimal 365 hari"],
        [12.5, "Lead time harus bilangan bulat"],
        ["95", "Lead time harus berupa angka"],
        [undefined, "Lead time harus berupa angka"],
      ];
      for (const [lead_time_days, message] of cases) {
        expect(messages(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, lead_time_days }))).toEqual([message]);
      }
    });

    test("AC18: refuses a body with eta_date, and needs the key and the version", () => {
      expect(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, eta_date: "2027-01-15" }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, idempotency_key: "x" }).success).toBe(false);
      expect(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, expected_version: -1 }).success).toBe(false);
    });
  });
});
