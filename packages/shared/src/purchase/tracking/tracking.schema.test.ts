import { describe, expect, test } from "bun:test";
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
  QueryPurchaseTrackingChangeSchema,
  QueryPurchaseTrackingSchema,
  QueryPurchaseTrackingShipmentSchema,
  RequestPurchaseTrackingArrivalSchema,
  RequestPurchaseTrackingProductionBaseSchema,
  RequestPurchaseTrackingProductionSchema,
  RequestPurchaseTrackingRemarkSchema,
  RequestPurchaseTrackingShipmentCreateBaseSchema,
  RequestPurchaseTrackingShipmentCreateSchema,
  RequestPurchaseTrackingShipmentUpdateSchema,
  ResponsePurchaseTrackingArrivalSchema,
  ResponsePurchaseTrackingChangeListSchema,
  ResponsePurchaseTrackingDetailSchema,
  ResponsePurchaseTrackingItemSchema,
  ResponsePurchaseTrackingListSchema,
  ResponsePurchaseTrackingProductionSchema,
  ResponsePurchaseTrackingRemarkResultSchema,
  ResponsePurchaseTrackingRemarkSchema,
  ResponsePurchaseTrackingRowSchema,
  ResponsePurchaseTrackingDestinationWarehouseListSchema,
  type ResponsePurchaseTrackingDestinationWarehouseListDTO,
  ResponsePurchaseTrackingShipmentListSchema,
  ResponsePurchaseTrackingShipmentSchema,
} from "./tracking.schema.js";
import { PurchaseItemQuantitiesSchema } from "../po/item-quantities.schema.js";

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";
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
    expect(QueryPurchaseTrackingSchema.safeParse({ tab: "active", status: "RECEIVED" }).success).toBe(false);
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
    expect(QueryPurchaseTrackingSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ page: "1.5" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ page: "abc" }).success).toBe(false);
    expect(QueryPurchaseTrackingSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
    expect(messages(QueryPurchaseTrackingSchema.safeParse({ take: "101" }))).toContain("Jumlah per halaman maksimal 100");
  });

  test("shipment and change lists page only", () => {
    expect(QueryPurchaseTrackingShipmentSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryPurchaseTrackingChangeSchema.parse({ page: "3", take: "10" })).toEqual({ page: 3, take: 10 });
    expect(QueryPurchaseTrackingShipmentSchema.safeParse({ take: "101" }).success).toBe(false);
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
      planned_start_date: "2026-11-01",
      planned_finish_date: "2026-11-20",
      actual_start_date: "2026-11-02",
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

  test("rejects impossible calendar dates and finish before start", () => {
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, planned_start_date: "2026-02-30" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, planned_start_date: "2026-11-01T00:00:00Z" }).success).toBe(false);
    const planned = RequestPurchaseTrackingProductionSchema.safeParse({ ...base, planned_start_date: "2026-11-10", planned_finish_date: "2026-11-09" });
    expect(planned.success).toBe(false);
    expect(messages(planned)).toContain("Tanggal selesai tidak boleh sebelum tanggal mulai");
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, actual_start_date: "2026-11-10", actual_finish_date: "2026-11-09" }).success).toBe(false);
    expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...base, actual_start_date: "2026-11-10", actual_finish_date: "2026-11-10" }).success).toBe(true);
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
      shipped_on: "2026-11-05",
      eta_date: "2026-11-20",
      reason: "Kelebihan kirim",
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
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, eta_date: "2026-13-01" }).success).toBe(false);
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
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, eta_date: "2026-11-30" }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, expected_revision: 0, eta_date: "2026-11-30" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ idempotency_key: KEY, eta_date: "2026-11-30" }).success).toBe(false);
    const empty = RequestPurchaseTrackingShipmentUpdateSchema.safeParse(base);
    expect(empty.success).toBe(false);
    expect(messages(empty)).toContain("Minimal satu data pengiriman harus diubah");
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, reason: "Koreksi" }).success).toBe(false);
  });

  test("clears optional dates and reference with null", () => {
    const parsed = RequestPurchaseTrackingShipmentUpdateSchema.parse({ ...base, eta_date: null, reference: null });
    expect(parsed.eta_date).toBeNull();
    expect(parsed.reference).toBeNull();
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, transport_method: null }).success).toBe(false);
  });

  test("refuses arrived_on: only the arrival command sets it", () => {
    for (const arrived_on of ["2026-11-21", null]) {
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...base, eta_date: "2026-11-30", arrived_on }).success).toBe(false);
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
    items: [{ po_item_slug: "item-1", rm_code: "RM-1", rm_name: "Botol", unit: "pcs", quantity: 600 }],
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
    follow_up: ["EXCESS_SHIPPED"],
    totals: [{ unit: "pcs", ordered_qty: 1000, shipped_qty: 1025, remaining_to_ship_qty: 0, excess_shipped_qty: 25, received_qty: 0, supplier_open_qty: 1000 }],
  };
  const detail = {
    ...row,
    expected_delivery_date: null,
    shipment_data_available: true,
    items: [{
      slug: "item-1",
      rm: { slug: "rm-1", code: "RM-1", name: "Botol", uom: "pcs" },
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
  const production = { idempotency_key: KEY, expected_revision: 0, stage: "IN_PRODUCTION", planned_start_date: "2026-11-01" };
  const shipment = { idempotency_key: KEY, transport_method: "darat", items: [{ po_item_slug: "item-1", quantity: 1 }] };

  test("production: base and request schema agree on every case that does not depend on the refinement", () => {
    const cases: unknown[] = [
      production,
      { ...production, stage: "SHIPPED" },
      { ...production, expected_revision: -1 },
      { ...production, idempotency_key: "x" },
      { ...production, planned_start_date: "2026-02-30" },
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

  test("production: only the request schema rejects a finish date before the start date", () => {
    const reversed = { ...production, planned_finish_date: "2026-10-31" };
    expect(RequestPurchaseTrackingProductionBaseSchema.safeParse(reversed).success).toBe(true);
    const result = RequestPurchaseTrackingProductionSchema.safeParse(reversed);
    expect(result.success).toBe(false);
    expect(messages(result)).toEqual(["Tanggal selesai tidak boleh sebelum tanggal mulai"]);
  });

  test("shipment create: base and request schema agree on every case that does not depend on the refinement", () => {
    const cases: unknown[] = [
      shipment,
      { ...shipment, transport_method: "   " },
      { ...shipment, items: [] },
      { ...shipment, items: [shipment.items[0], shipment.items[0]] },
      { ...shipment, shipped_on: "2026-02-30" },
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
    const withArrival = { ...shipment, shipped_on: "2026-11-10", arrived_on: "2026-11-11" };
    expect(RequestPurchaseTrackingShipmentCreateBaseSchema.safeParse(withArrival).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse(withArrival).success).toBe(false);
  });

  test("the base schemas can be omitted and extended", () => {
    expect(() => RequestPurchaseTrackingProductionBaseSchema.omit({ idempotency_key: true, expected_revision: true })).not.toThrow();
    expect(() => RequestPurchaseTrackingShipmentCreateBaseSchema.omit({ idempotency_key: true }).extend({ items: RequestPurchaseTrackingShipmentCreateBaseSchema.shape.reason })).not.toThrow();
  });
});

describe("arrival command contract (receipt flow)", () => {
  const body = {
    idempotency_key: KEY, expected_revision: 2, arrived_on: "2026-11-21", destination_warehouse_slug: "gudang-rm",
    sj_number: "SJ-001", sj_date: "2026-11-20", notes: "Pintu 2",
  };

  test("names the three multipart parts of api.md → Arrival request (multipart)", () => {
    expect(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD).toBe("payload");
    expect(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD).toBe("sj_files");
    expect(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD).toBe("packing_list_files");
    expect(new Set([
      PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
      PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
      PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    ]).size).toBe(3);
  });

  test("the payload part is validated by the arrival request schema", () => {
    expect(RequestPurchaseTrackingArrivalSchema.safeParse(body).success).toBe(true);
  });

  test("request accepts the api.md fields and trims the SJ number", () => {
    expect(RequestPurchaseTrackingArrivalSchema.parse({ ...body, sj_number: " SJ-001 " }).sj_number).toBe("SJ-001");
    const { notes: _notes, ...withoutNotes } = body;
    expect(RequestPurchaseTrackingArrivalSchema.safeParse(withoutNotes).success).toBe(true);
  });

  test("request refuses a missing key, revision, date, warehouse, or SJ field", () => {
    for (const field of ["idempotency_key", "expected_revision", "arrived_on", "destination_warehouse_slug"] as const) {
      expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, [field]: undefined }).success).toBe(false);
    }
  });

  test("request accepts a Kertas Tester destination override per item (BR12, BR13)", () => {
    const parsed = RequestPurchaseTrackingArrivalSchema.parse({
      ...body, items: [{ po_item_slug: "poi-kt", destination_warehouse_slug: "gudang-fg" }],
    });
    expect(parsed.items).toEqual([{ po_item_slug: "poi-kt", destination_warehouse_slug: "gudang-fg" }]);
  });

  test("request refuses qc_warehouse_slug (strict object) and a missing destination", () => {
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, qc_warehouse_slug: "gudang-qc" }).success).toBe(false);
    const { destination_warehouse_slug: _destination, ...withoutDestination } = body;
    expect(RequestPurchaseTrackingArrivalSchema.safeParse(withoutDestination).success).toBe(false);
  });

  test("request refuses duplicate po_item_slug, empty items, over 100 items, and extra item fields", () => {
    const row = { po_item_slug: "poi-kt", destination_warehouse_slug: "gudang-fg" };
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, items: [row, row] }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, items: [] }).success).toBe(false);
    const many = Array.from({ length: 101 }, (_v, index) => ({ ...row, po_item_slug: `poi-${index}` }));
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, items: many }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, items: [{ ...row, qty: 1 }] }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, items: [{ po_item_slug: "poi-kt" }] }).success).toBe(false);
  });

  test("request accepts an arrival without SJ number and SJ date (BR2)", () => {
    const { sj_number: _number, sj_date: _date, ...withoutSj } = body;
    const parsed = RequestPurchaseTrackingArrivalSchema.parse(withoutSj);
    expect(parsed.sj_number == null).toBe(true);
    expect(parsed.sj_date == null).toBe(true);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_number: null, sj_date: null }).success).toBe(true);
  });

  test("a blank SJ number counts as absent (BR2)", () => {
    const parsed = RequestPurchaseTrackingArrivalSchema.parse({ ...body, sj_number: "   " });
    expect(parsed.sj_number == null).toBe(true);
    expect(RequestPurchaseTrackingArrivalSchema.parse({ ...body, sj_number: "" }).sj_number == null).toBe(true);
  });

  test("arrival: sj_date \"\" parses as null", () => {
    const result = RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_date: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.sj_date).toBeNull();
  });

  test("arrival: sj_date \"   \" parses as null", () => {
    const result = RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_date: "   " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.sj_date).toBeNull();
  });

  test("request bounds: SJ number 100, notes 2000, revision at least 1, calendar dates only", () => {
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_number: "x".repeat(101) }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_number: "x".repeat(100) }).success).toBe(true);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, notes: "x".repeat(2001) }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, expected_revision: 0 }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, arrived_on: "21-11-2026" }).success).toBe(false);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, sj_date: "2026-02-30" }).success).toBe(false);
  });

  test("request refuses server fields", () => {
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, shipped_on: "2026-11-19" }).success).toBe(false);
  });

  test("response carries the shipment dates, revision, and the created QC incoming", () => {
    const response = {
      slug: "ship-1", arrived_on: "2026-11-21", shipped_on: "2026-11-19", revision: 3,
      qc_incoming: { slug: "incoming-a", code: "QCI-202611-0001", status: "AWAITING_RECEIPT" },
    };
    const parsed = ResponsePurchaseTrackingArrivalSchema.parse(response);
    expect(parsed.qc_incoming.code).toBe("QCI-202611-0001");
    expect(parsed.arrived_on).toBeInstanceOf(Date);
    expect(ResponsePurchaseTrackingArrivalSchema.parse({ ...response, replayed: true }).replayed).toBe(true);
    expect(ResponsePurchaseTrackingArrivalSchema.safeParse({ ...response, qc_incoming: undefined }).success).toBe(false);
    expect(ResponsePurchaseTrackingArrivalSchema.safeParse({ ...response, qc_incoming: { ...response.qc_incoming, status: "DONE" } }).success).toBe(false);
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
    items: [{ po_item_slug: "item-1", rm_code: "RM-1", rm_name: "Botol", unit: "pcs", quantity: 600 }],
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

describe("tracking paired FG (part B, BR13)", () => {
  const pair = { slug: "fg-tester", name: "Kertas Tester FG" };
  const shipmentItem = { po_item_slug: "item-1", rm_code: "RM-1", rm_name: "Kertas Tester", unit: "pcs", quantity: 600 };
  const shipment = {
    slug: "ship-1", po_slug: "po-1", transport_method: "SEA", reference: null, shipped_on: "2026-11-19", eta_date: null, arrived_on: null,
    is_shipped: true, overdue_days: null, missing_eta: true, revision: 1, items: [shipmentItem],
    created_by: "buyer@example.test", updated_by: "buyer@example.test",
    created_at: "2026-11-18T10:00:00.000Z", updated_at: "2026-11-18T10:00:00.000Z",
  };

  test("a shipment item carries the paired FG, null, or nothing", () => {
    const parse = (item: object) => ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, items: [item] }).items[0]?.paired_fg;
    expect(parse(shipmentItem)).toBeUndefined();
    expect(parse({ ...shipmentItem, paired_fg: null })).toBeNull();
    expect(parse({ ...shipmentItem, paired_fg: pair })).toEqual(pair);
    expect(ResponsePurchaseTrackingShipmentSchema.safeParse({ ...shipment, items: [{ ...shipmentItem, paired_fg: { slug: "x" } }] }).success).toBe(false);
  });

  test("a PO item carries the paired FG, null, or nothing", () => {
    const item = ResponsePurchaseTrackingItemSchema.parse;
    const base = {
      slug: "poi-1", rm: { slug: "rm-1", code: "RM-1", name: "Kertas Tester", uom: "PCS" }, unit: "pcs",
      ordered_qty: 10, cancelled_qty: 0, net_ordered_qty: 10, shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null,
      received_qty: 0, supplier_open_qty: 10, shippable_qty: 10, production: null,
    };
    expect(item(base).paired_fg).toBeUndefined();
    expect(item({ ...base, paired_fg: null }).paired_fg).toBeNull();
    expect(item({ ...base, paired_fg: pair }).paired_fg).toEqual(pair);
    expect(ResponsePurchaseTrackingItemSchema.safeParse({ ...base, paired_fg: { name: "x" } }).success).toBe(false);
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
      sj_number: " SJ-001 ",
      sj_date: "2026-12-01",
      destination_warehouse_slug: "gudang-rm",
      items: [{ po_item_slug: "item-1", quantity: 600, destination_warehouse_slug: "gudang-fg" }],
      reason: "Kelebihan kirim",
    });
    expect(parsed.note).toBe("Kapal terlambat");
    expect(parsed.sj_number).toBe("SJ-001");
    expect(parsed.items[0]?.destination_warehouse_slug).toBe("gudang-fg");
    expect(parsed.reason).toBe("Kelebihan kirim");
  });

  test("create bounds note 1-500, SJ number 1-100, and refuses a bad SJ date", () => {
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "   " }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "x".repeat(501) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, note: "x".repeat(500) }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, sj_number: "" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, sj_number: "x".repeat(101) }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, sj_date: "01-12-2026" }).success).toBe(false);
    expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...base, destination_warehouse_slug: "" }).success).toBe(false);
  });

  test("update counts note, SJ data, and destination as a change; null clears SJ data", () => {
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse(update).success).toBe(false);
    for (const change of [{ note: "Revisi jadwal" }, { sj_number: "SJ-9" }, { sj_date: "2026-12-02" }, { destination_warehouse_slug: "gudang-rm" }]) {
      expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, ...change }).success).toBe(true);
    }
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, sj_number: null, sj_date: null }).success).toBe(true);
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, note: "" }).success).toBe(false);
  });

  test("the arrival command and the reason field stay until T20 (L212)", () => {
    expect(RequestPurchaseTrackingShipmentUpdateSchema.safeParse({ ...update, eta_date: "2026-12-20", reason: "Revisi" }).success).toBe(true);
    expect(RequestPurchaseTrackingArrivalSchema.safeParse({ idempotency_key: KEY, expected_revision: 1, arrived_on: "2026-12-09", destination_warehouse_slug: "g" }).success).toBe(true);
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
    expect([...PURCHASE_TRACKING_CHANGE_TARGET]).toEqual(["PRODUCTION", "SHIPMENT", "REMARK"]);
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
    items: [{ po_item_slug: "item-1", rm_code: "RM-1", rm_name: "Botol", unit: "pcs", quantity: 600 }],
    created_by: "buyer@example.test", updated_by: "buyer@example.test",
    created_at: "2026-11-18T10:00:00.000Z", updated_at: "2026-11-18T10:00:00.000Z",
  };
  const row = {
    slug: "po-1", po_number: "PO-2026-0001", category: "IMPORT", status: "ORDERED", payment_status: "UNPAID",
    supplier: { slug: "sup-1", name: "Supplier A" }, po_date: "2026-11-01", tracking_available: true, next_eta_date: null,
    overdue_days: null, missing_eta: false, follow_up: [], totals: [],
  };
  const remark = { text: "Menunggu dokumen", version: 1, updated_by: "buyer@example.test", updated_at: "2026-12-11T10:00:00.000Z" };

  test("an old shipment payload still parses; every new field is absent", () => {
    const parsed = ResponsePurchaseTrackingShipmentSchema.parse(shipment);
    expect(parsed.note).toBeUndefined();
    expect(parsed.sj_number).toBeUndefined();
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
      sj_number: "SJ-001",
      sj_date: "2026-12-01",
      destination: { slug: "gudang-rm", name: "Gudang RM" },
      items: [{ ...shipment.items[0], destination: { slug: "gudang-fg", name: "Gudang FG", kind: "FG" } }],
      documents: [{ slug: "doc-1", file_name: "sj.pdf", document_type: "SURAT_JALAN", size: 1024, url: "https://files.example.test/sj.pdf" }],
      is_received: false,
      qc_incoming: { slug: "incoming-a", code: "QCI-1", incoming_number: "QCI-202612-0001", status: "AWAITING_RECEIPT" },
      incoming_created: true,
    });
    expect(parsed.destination?.slug).toBe("gudang-rm");
    expect(parsed.items[0]?.destination?.kind).toBe("FG");
    expect(parsed.documents?.[0]?.document_type).toBe("SURAT_JALAN");
    expect(parsed.qc_incoming?.incoming_number).toBe("QCI-202612-0001");
    expect(parsed.incoming_created).toBe(true);
    expect(ResponsePurchaseTrackingShipmentSchema.parse({ ...shipment, note: null, destination: null, sj_date: null }).destination).toBeNull();
  });

  test("a document with an unknown type or a negative size is refused", () => {
    const document = { slug: "doc-1", file_name: "sj.pdf", document_type: "SURAT_JALAN", size: 1024, url: "https://files.example.test/sj.pdf" };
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
