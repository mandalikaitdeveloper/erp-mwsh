import { z } from "zod";
import { NotificationTypeEnumSchema, SupplierCurrencyEnumSchema, type NotificationTypeDTO } from "../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";

/** Message text per type. The text is not stored; the response derives it from `type` (BR31). */
export const NOTIFICATION_MESSAGE: Record<NotificationTypeDTO, string> = {
  PO_PAYMENT_RECORDED: "Pembayaran tercatat, cek PO Tracking produksi",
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

export const ResponseNotificationSchema = z.object({
  slug: z.string(),
  type: NotificationTypeEnumSchema,
  message: z.string(),
  po: z.object({ slug: z.string(), po_number: z.string().nullable() }),
  payment: z.object({ amount: z.number(), currency: SupplierCurrencyEnumSchema }),
  created_at: zDate,
  read_at: zDate.nullable(),
});
export type ResponseNotificationDTO = z.infer<typeof ResponseNotificationSchema>;

export const ResponseNotificationListSchema = zPaginated(ResponseNotificationSchema);
export type ResponseNotificationListDTO = z.infer<typeof ResponseNotificationListSchema>;

export const ResponseNotificationUnreadCountSchema = z.object({
  unread_count: z.number().int().min(0),
});
export type ResponseNotificationUnreadCountDTO = z.infer<typeof ResponseNotificationUnreadCountSchema>;
