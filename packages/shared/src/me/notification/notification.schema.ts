import { z } from "zod";
import { NotificationTypeEnumSchema, SupplierCurrencyEnumSchema, type NotificationTypeDTO } from "../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";

/** Message text per type. The text is not stored; the response derives it from `type` (BR31). */
export const NOTIFICATION_MESSAGE: Record<NotificationTypeDTO, string> = {
  PO_PAYMENT_RECORDED: "Pembayaran tercatat, cek PO Tracking produksi",
  QC_COUNT_DIFFERENCE: "Selisih hitung QC",
  QC_RECEIVE_DIFFERENCE: "Selisih terima fisik QC",
  PO_PAYMENT_TERM_REMINDER: "Pengingat jatuh tempo pembayaran",
};

export const NOTIFICATION_LIST_TAKE_DEFAULT = 50;

export const QueryNotificationFieldsSchema = z.object({
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake.removeDefault().default(NOTIFICATION_LIST_TAKE_DEFAULT),
}).strict();
export type QueryNotificationFieldsDTO = z.infer<typeof QueryNotificationFieldsSchema>;
export const QueryNotificationSchema = withListWindow(QueryNotificationFieldsSchema, {
  defaultTake: NOTIFICATION_LIST_TAKE_DEFAULT,
});
export type QueryNotificationDTO = z.infer<typeof QueryNotificationSchema>;

export const ParamNotificationSchema = z.object({
  slug: z.string().trim().min(1, "Slug wajib diisi").max(255),
}).strict();
export type ParamNotificationDTO = z.infer<typeof ParamNotificationSchema>;

/** Selisih of one saved count (lot-inspection BR34). Transport and reference are null for an Incoming without a shipment. */
export const NotificationCountDifferenceSchema = z.object({
  transport_method: z.string().nullable(),
  shipment_reference: z.string().nullable(),
  item_name: z.string(),
  unit: z.string().nullable(),
  difference_qty: z.number().finite(),
});
export type NotificationCountDifferenceDTO = z.infer<typeof NotificationCountDifferenceSchema>;

/** One differing item of a QC receive (receive-quantity-difference BR4, BR8). `received_qty` is 0 for an absent item. */
export const NotificationReceiveDifferenceItemSchema = z.object({
  item_name: z.string(),
  unit: z.string().nullable(),
  reference_qty: z.number().finite(),
  received_qty: z.number().finite(),
  difference_qty: z.number().finite(),
  is_absent: z.boolean(),
});
export type NotificationReceiveDifferenceItemDTO = z.infer<typeof NotificationReceiveDifferenceItemSchema>;

/** Differences of one QC receive. The shipment fields are null for an Incoming without a shipment. */
export const NotificationReceiveDifferenceSchema = z.object({
  shipment_slug: z.string().nullable(),
  transport_method: z.string().nullable(),
  shipment_reference: z.string().nullable(),
  items: z.array(NotificationReceiveDifferenceItemSchema).min(1),
});
export type NotificationReceiveDifferenceDTO = z.infer<typeof NotificationReceiveDifferenceSchema>;

/** Snapshot of one reminder event at job time (payment BR21). `offset_days`: -7, -3, -1, 0, then 1, 8, 15, ... */
export const NotificationPaymentTermReminderSchema = z.object({
  term_slug: z.string(),
  term_number: z.number().int().min(1),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  offset_days: z.number().int(),
  remaining_amount: z.number().finite(),
  currency: SupplierCurrencyEnumSchema,
  missing_invoice: z.boolean(),
});
export type NotificationPaymentTermReminderDTO = z.infer<typeof NotificationPaymentTermReminderSchema>;

export const ResponseNotificationSchema = z.object({
  slug: z.string(),
  type: NotificationTypeEnumSchema,
  message: z.string(),
  po: z.object({ slug: z.string(), po_number: z.string().nullable() }),
  // Each row has the source of its type: the payment, the count difference, or the receive difference. The others are
  // null (checked below). receive_difference is optional, so an API from before receive-quantity-difference still parses.
  payment: z.object({ amount: z.number(), currency: SupplierCurrencyEnumSchema }).nullable(),
  count_difference: NotificationCountDifferenceSchema.nullable(),
  receive_difference: NotificationReceiveDifferenceSchema.nullable().optional(),
  // Optional, so a response from an API from before purchase-payment still parses.
  payment_term_reminder: NotificationPaymentTermReminderSchema.nullable().optional(),
  created_at: zDate,
  read_at: zDate.nullable(),
}).superRefine(({ type, payment, count_difference, receive_difference, payment_term_reminder }, ctx) => {
  if ((payment_term_reminder != null) !== (type === "PO_PAYMENT_TERM_REMINDER")) ctx.addIssue({ code: "custom", path: ["payment_term_reminder"], message: "Pengingat jatuh tempo tidak sesuai tipe notifikasi" });
  if ((payment !== null) !== (type === "PO_PAYMENT_RECORDED")) ctx.addIssue({ code: "custom", path: ["payment"], message: "Pembayaran tidak sesuai tipe notifikasi" });
  if ((count_difference !== null) !== (type === "QC_COUNT_DIFFERENCE")) ctx.addIssue({ code: "custom", path: ["count_difference"], message: "Selisih hitung tidak sesuai tipe notifikasi" });
  if ((receive_difference != null) !== (type === "QC_RECEIVE_DIFFERENCE")) ctx.addIssue({ code: "custom", path: ["receive_difference"], message: "Selisih terima tidak sesuai tipe notifikasi" });
});
export type ResponseNotificationDTO = z.infer<typeof ResponseNotificationSchema>;

export const ResponseNotificationListSchema = zPaginated(ResponseNotificationSchema);
export type ResponseNotificationListDTO = z.infer<typeof ResponseNotificationListSchema>;

export const ResponseNotificationUnreadCountSchema = z.object({
  unread_count: z.number().int().min(0),
});
export type ResponseNotificationUnreadCountDTO = z.infer<typeof ResponseNotificationUnreadCountSchema>;
