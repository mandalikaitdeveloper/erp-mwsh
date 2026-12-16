import { z } from "zod";
import { NotificationTypeEnumSchema, SupplierCurrencyEnumSchema, type NotificationTypeDTO } from "../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";

/** Message text per type. The text is not stored; the response derives it from `type` (BR31). */
export const NOTIFICATION_MESSAGE: Record<NotificationTypeDTO, string> = {
  PO_PAYMENT_RECORDED: "Pembayaran tercatat, cek PO Tracking produksi",
  QC_COUNT_DIFFERENCE: "Selisih hitung QC",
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

export const ResponseNotificationSchema = z.object({
  slug: z.string(),
  type: NotificationTypeEnumSchema,
  message: z.string(),
  po: z.object({ slug: z.string(), po_number: z.string().nullable() }),
  // Each row has the source of its type: the payment, or the count difference. The other one is null (checked below).
  payment: z.object({ amount: z.number(), currency: SupplierCurrencyEnumSchema }).nullable(),
  count_difference: NotificationCountDifferenceSchema.nullable(),
  created_at: zDate,
  read_at: zDate.nullable(),
}).superRefine(({ type, payment, count_difference }, ctx) => {
  const isPayment = type === "PO_PAYMENT_RECORDED";
  if ((payment !== null) !== isPayment) ctx.addIssue({ code: "custom", path: ["payment"], message: "Pembayaran tidak sesuai tipe notifikasi" });
  if ((count_difference !== null) === isPayment) ctx.addIssue({ code: "custom", path: ["count_difference"], message: "Selisih hitung tidak sesuai tipe notifikasi" });
});
export type ResponseNotificationDTO = z.infer<typeof ResponseNotificationSchema>;

export const ResponseNotificationListSchema = zPaginated(ResponseNotificationSchema);
export type ResponseNotificationListDTO = z.infer<typeof ResponseNotificationListSchema>;

export const ResponseNotificationUnreadCountSchema = z.object({
  unread_count: z.number().int().min(0),
});
export type ResponseNotificationUnreadCountDTO = z.infer<typeof ResponseNotificationUnreadCountSchema>;
