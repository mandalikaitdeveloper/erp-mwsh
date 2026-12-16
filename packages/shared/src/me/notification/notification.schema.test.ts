import { describe, expect, test } from "bun:test";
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
});
