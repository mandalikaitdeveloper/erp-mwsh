import { z } from "zod";
import {
  NotificationTypeEnumSchema,
  RECOMMENDATION_SIGN_OFF_SCOPE,
  RmPlanningGroup,
  SupplierCurrencyEnumSchema,
  type NotificationTypeDTO,
} from "../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";

/** Message text per type. The text is not stored; the response derives it from `type` (BR31). */
export const NOTIFICATION_MESSAGE: Record<NotificationTypeDTO, string> = {
  PO_PAYMENT_RECORDED: "Pembayaran tercatat, cek PO Tracking produksi",
  QC_COUNT_DIFFERENCE: "Selisih hitung QC",
  QC_RECEIVE_DIFFERENCE: "Selisih terima fisik QC",
  PO_PAYMENT_TERM_REMINDER: "Pengingat jatuh tempo pembayaran",
  RECOMMENDATION_WO_RETURNED: "WO dikembalikan Purchase",
  DRAFT_PO_ADJUSTED: "Draft PO disesuaikan oleh revisi Rekomendasi",
};

/** The two PU3 types come from a Recommendation unit event, not from a PO row (transaction-control api.md → Notifications). */
export const NOTIFICATION_RECOMMENDATION_TYPES = ["RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED"] as const satisfies readonly NotificationTypeDTO[];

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

/** The Recommendation unit of a PU3 row (api.md → Notifications). Exactly one of `planning_group` and `prodev_projection_slug` names the unit, by scope. */
export const NotificationRecommendationUnitSchema = z.object({
  scope: z.enum(RECOMMENDATION_SIGN_OFF_SCOPE),
  planning_group: z.enum(RmPlanningGroup).nullable(),
  prodev_projection_slug: z.string().nullable(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  label: z.string(),
});
export type NotificationRecommendationUnitDTO = z.infer<typeof NotificationRecommendationUnitSchema>;

export const ResponseNotificationSchema = z.object({
  slug: z.string(),
  type: NotificationTypeEnumSchema,
  message: z.string(),
  // For the two PU3 types this holds the copy of the unit event (`po_slug`, `po_number`), so a row of a deleted draft still parses.
  po: z.object({ slug: z.string(), po_number: z.string().nullable() }),
  // Each row has the source of its type: the payment, the count difference, or the receive difference. The others are
  // null (checked below). receive_difference is optional, so an API from before receive-quantity-difference still parses.
  payment: z.object({ amount: z.number(), currency: SupplierCurrencyEnumSchema }).nullable(),
  count_difference: NotificationCountDifferenceSchema.nullable(),
  receive_difference: NotificationReceiveDifferenceSchema.nullable().optional(),
  // Optional, so a response from an API from before purchase-payment still parses.
  payment_term_reminder: NotificationPaymentTermReminderSchema.nullable().optional(),
  // PU3, optional so an API from before PU3 still parses: set for the two Recommendation types, null or absent for the others.
  recommendation_unit: NotificationRecommendationUnitSchema.nullable().optional(),
  created_at: zDate,
  read_at: zDate.nullable(),
}).superRefine(({ type, payment, count_difference, receive_difference, payment_term_reminder, recommendation_unit }, ctx) => {
  const isRecommendationType = (NOTIFICATION_RECOMMENDATION_TYPES as readonly string[]).includes(type);
  if ((recommendation_unit != null) !== isRecommendationType) ctx.addIssue({ code: "custom", path: ["recommendation_unit"], message: "Unit Rekomendasi tidak sesuai tipe notifikasi" });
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
