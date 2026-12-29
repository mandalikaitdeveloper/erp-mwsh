import { describe, expect, test } from "bun:test";
import { NotificationType } from "../../enums.js";
import {
  NOTIFICATION_MESSAGE,
  ParamNotificationSchema,
  QueryNotificationSchema,
  ResponseNotificationListSchema,
  ResponseNotificationSchema,
  ResponseNotificationUnreadCountSchema,
} from "./notification.schema.js";

const row = {
  slug: "n-1",
  type: "PO_PAYMENT_RECORDED",
  message: "Pembayaran tercatat, cek PO Tracking produksi",
  po: { slug: "po-1", po_number: "PO-000001" },
  payment: { amount: 1500, currency: "IDR" },
  count_difference: null,
  created_at: "2026-12-11T08:00:00.000Z",
  read_at: null,
};

describe("QueryNotificationSchema", () => {
  test("defaults page 1 and take 50", () => {
    const parsed = QueryNotificationSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(50);
  });

  test("take 500 passes, 501 and 0 fail", () => {
    expect(QueryNotificationSchema.safeParse({ take: "500" }).success).toBe(true);
    expect(QueryNotificationSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryNotificationSchema.safeParse({ take: "0" }).success).toBe(false);
  });

  test("rejects a window above MAX_LIST_WINDOW", () => {
    expect(QueryNotificationSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });

  test("rejects an unknown param", () => {
    expect(QueryNotificationSchema.safeParse({ account_id: "x" }).success).toBe(false);
  });
});

describe("ParamNotificationSchema", () => {
  test("requires a slug and rejects unknown keys", () => {
    expect(ParamNotificationSchema.safeParse({ slug: "n-1" }).success).toBe(true);
    expect(ParamNotificationSchema.safeParse({ slug: "" }).success).toBe(false);
    expect(ParamNotificationSchema.safeParse({ slug: "n-1", x: 1 }).success).toBe(false);
  });
});

describe("response schemas", () => {
  test("row converts dates and keeps null read_at", () => {
    const parsed = ResponseNotificationSchema.parse(row);
    expect(parsed.created_at).toBeInstanceOf(Date);
    expect(parsed.read_at).toBeNull();
  });

  test("row accepts a read_at date", () => {
    const parsed = ResponseNotificationSchema.parse({ ...row, read_at: "2026-12-11T09:00:00.000Z" });
    expect(parsed.read_at).toBeInstanceOf(Date);
  });

  test("a count row has no payment and names the difference (lot-inspection BR34)", () => {
    const difference = { transport_method: "Udara", shipment_reference: "AWB-1", item_name: "KARTU GARANSI", unit: "PCS", difference_qty: 60 };
    const parsed = ResponseNotificationSchema.parse({ ...row, type: "QC_COUNT_DIFFERENCE", payment: null, count_difference: difference });
    expect(parsed.payment).toBeNull();
    expect(parsed.count_difference).toEqual(difference);
    expect(ResponseNotificationSchema.parse(row).count_difference).toBeNull();
    // An Incoming from before the shipments has no transport.
    expect(ResponseNotificationSchema.safeParse({
      ...row, type: "QC_COUNT_DIFFERENCE", payment: null,
      count_difference: { ...difference, transport_method: null, shipment_reference: null, difference_qty: -2.5 },
    }).success).toBe(true);
  });

  test("each type has its own source and not the other one", () => {
    const { payment } = row;
    const count_difference = { transport_method: null, shipment_reference: null, item_name: "KARTU GARANSI", unit: "PCS", difference_qty: 60 };
    const accepts = (value: object) => ResponseNotificationSchema.safeParse({ ...row, ...value }).success;

    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment, count_difference: null })).toBe(true);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment: null, count_difference })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment, count_difference })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment: null, count_difference: null })).toBe(false);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment: null, count_difference })).toBe(true);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment, count_difference: null })).toBe(false);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment, count_difference })).toBe(false);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment: null, count_difference: null })).toBe(false);
  });

  test("a receive row has only receive_difference and lists every differing item (receive-quantity-difference BR4, BR8)", () => {
    const receive_difference = {
      shipment_slug: "sh-01", transport_method: "Darat", shipment_reference: "SJ-01",
      items: [
        { item_name: "BAHAN A", unit: "kg", reference_qty: 100, received_qty: 125, difference_qty: 25, is_absent: false },
        { item_name: "BAHAN B", unit: "kg", reference_qty: 50, received_qty: 0, difference_qty: -50, is_absent: true },
      ],
    };
    const parsed = ResponseNotificationSchema.parse({ ...row, type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null, receive_difference });
    expect(parsed.receive_difference).toEqual(receive_difference);
    // An Incoming without a shipment has no shipment fields (BR1: "dialokasikan").
    expect(ResponseNotificationSchema.safeParse({
      ...row, type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null,
      receive_difference: { ...receive_difference, shipment_slug: null, transport_method: null, shipment_reference: null },
    }).success).toBe(true);
    // A receive row names at least one item.
    expect(ResponseNotificationSchema.safeParse({
      ...row, type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null, receive_difference: { ...receive_difference, items: [] },
    }).success).toBe(false);
  });

  test("receive_difference is optional for the older types, and only the receive type has it", () => {
    const { payment } = row;
    const count_difference = { transport_method: null, shipment_reference: null, item_name: "KARTU GARANSI", unit: "PCS", difference_qty: 60 };
    const receive_difference = {
      shipment_slug: null, transport_method: null, shipment_reference: null,
      items: [{ item_name: "BAHAN A", unit: null, reference_qty: 100, received_qty: 80, difference_qty: -20, is_absent: false }],
    };
    const accepts = (value: object) => ResponseNotificationSchema.safeParse({ ...row, ...value }).success;

    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment, count_difference: null })).toBe(true);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment, count_difference: null, receive_difference: null })).toBe(true);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment, count_difference: null, receive_difference })).toBe(false);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment: null, count_difference, receive_difference: null })).toBe(true);
    expect(accepts({ type: "QC_COUNT_DIFFERENCE", payment: null, count_difference, receive_difference })).toBe(false);
    expect(accepts({ type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null, receive_difference })).toBe(true);
    expect(accepts({ type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null })).toBe(false);
    expect(accepts({ type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference: null, receive_difference: null })).toBe(false);
    expect(accepts({ type: "QC_RECEIVE_DIFFERENCE", payment: null, count_difference, receive_difference })).toBe(false);
    expect(accepts({ type: "QC_RECEIVE_DIFFERENCE", payment, count_difference: null, receive_difference })).toBe(false);
  });

  test("a reminder row has only payment_term_reminder; the other types have none (payment BR21)", () => {
    const reminder = { term_slug: "pot-1", term_number: 2, due_date: "2027-01-15", offset_days: -7, remaining_amount: 40000000, currency: "IDR", missing_invoice: true };
    const accepts = (value: object) => ResponseNotificationSchema.safeParse({ ...row, ...value }).success;

    expect(accepts({ type: "PO_PAYMENT_TERM_REMINDER", message: NOTIFICATION_MESSAGE.PO_PAYMENT_TERM_REMINDER, payment: null, payment_term_reminder: reminder })).toBe(true);
    expect(accepts({ type: "PO_PAYMENT_TERM_REMINDER", payment: null, payment_term_reminder: null })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_TERM_REMINDER", payment: null })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_TERM_REMINDER", payment: row.payment, payment_term_reminder: reminder })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment_term_reminder: reminder })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment_term_reminder: null })).toBe(true);
    expect(accepts({ type: "PO_PAYMENT_RECORDED" })).toBe(true);
  });

  test("PU3: the two Recommendation types carry recommendation_unit and no other source (api.md → Notifications)", () => {
    const unit = { scope: "RM_GROUP", planning_group: "FFO", prodev_projection_slug: null, month: 1, year: 2027, label: "FFO Januari 2027" };
    const base = { payment: null, count_difference: null, po: { slug: "po-1", po_number: null } };
    const accepts = (value: object) => ResponseNotificationSchema.safeParse({ ...row, ...base, ...value }).success;

    for (const type of ["RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED"] as const) {
      expect(accepts({ type, message: NOTIFICATION_MESSAGE[type], recommendation_unit: unit })).toBe(true);
      expect(accepts({ type, recommendation_unit: null })).toBe(false);
      expect(accepts({ type })).toBe(false);
      expect(accepts({ type, recommendation_unit: unit, payment: row.payment })).toBe(false);
    }
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment: row.payment, recommendation_unit: unit })).toBe(false);
    expect(accepts({ type: "PO_PAYMENT_RECORDED", payment: row.payment, recommendation_unit: null })).toBe(true);
    expect(accepts({ type: "RECOMMENDATION_WO_RETURNED", recommendation_unit: { ...unit, scope: "OTHER" } })).toBe(false);
    expect(accepts({ type: "RECOMMENDATION_WO_RETURNED", recommendation_unit: { ...unit, month: 13 } })).toBe(false);
    expect(accepts({
      type: "RECOMMENDATION_WO_RETURNED",
      recommendation_unit: { ...unit, scope: "PRODEV", planning_group: null, prodev_projection_slug: "proj-1" },
    })).toBe(true);
  });

  test("row rejects an unknown type", () => {
    expect(ResponseNotificationSchema.safeParse({ ...row, type: "X" }).success).toBe(false);
  });

  test("list has items, total, page, take", () => {
    const parsed = ResponseNotificationListSchema.parse({ items: [row], total: 1, page: 1, take: 50 });
    expect(parsed.items).toHaveLength(1);
  });

  test("unread count is a non-negative integer", () => {
    expect(ResponseNotificationUnreadCountSchema.parse({ unread_count: 0 }).unread_count).toBe(0);
    expect(ResponseNotificationUnreadCountSchema.safeParse({ unread_count: -1 }).success).toBe(false);
  });
});

describe("NOTIFICATION_MESSAGE", () => {
  test("has the text of PO_PAYMENT_RECORDED", () => {
    expect(NOTIFICATION_MESSAGE.PO_PAYMENT_RECORDED).toBe("Pembayaran tercatat, cek PO Tracking produksi");
  });

  test("has the text of QC_COUNT_DIFFERENCE", () => {
    expect(NOTIFICATION_MESSAGE.QC_COUNT_DIFFERENCE).toBe("Selisih hitung QC");
  });

  test("has the text of PO_PAYMENT_TERM_REMINDER", () => {
    expect(NOTIFICATION_MESSAGE.PO_PAYMENT_TERM_REMINDER).toBe("Pengingat jatuh tempo pembayaran");
  });

  test("has the text of QC_RECEIVE_DIFFERENCE", () => {
    expect(NOTIFICATION_MESSAGE.QC_RECEIVE_DIFFERENCE).toBe("Selisih terima fisik QC");
  });

  test("has the text of the PU3 types (api.md → Notifications)", () => {
    expect(NOTIFICATION_MESSAGE.RECOMMENDATION_WO_RETURNED).toBe("WO dikembalikan Purchase");
    expect(NOTIFICATION_MESSAGE.DRAFT_PO_ADJUSTED).toBe("Draft PO disesuaikan oleh revisi Rekomendasi");
  });

  test("the type list holds the PU3 types last (D06)", () => {
    expect([...NotificationType]).toEqual([
      "PO_PAYMENT_RECORDED", "QC_COUNT_DIFFERENCE", "QC_RECEIVE_DIFFERENCE", "PO_PAYMENT_TERM_REMINDER",
      "RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED",
    ]);
  });
});
