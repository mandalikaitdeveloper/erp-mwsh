import { z } from "zod";
import { format } from "date-fns";
import { rejectDateBounds } from "@erp/shared/warehouse/item-stock/reject/reject-date";
import { RequestItemStockRejectSchema, type RequestItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";

export const RejectFormSchema = RequestItemStockRejectSchema.omit({ qty: true, idempotency_key: true }).extend({
    location_slug: z.string().trim().min(1, "Pilih lokasi.").max(255),
    qty: z.string().trim().superRefine((value, ctx) => {
        if (!/^\d+$/.test(value)) {
            ctx.addIssue({ code: "custom", message: "Qty harus berupa angka" });
            return;
        }
        const result = RequestItemStockRejectSchema.shape.qty.safeParse(Number(value));
        if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    }),
    file: z.instanceof(File).nullable(),
});
export type RejectFormValues = z.input<typeof RejectFormSchema>;
export function toRejectCommand(values: RejectFormValues): Omit<RequestItemStockRejectDTO, "idempotency_key"> {
    return {
        item_id: values.item_id,
        location_slug: values.location_slug,
        occurred_on: values.occurred_on,
        qty: Number(values.qty),
        reason: values.reason,
        notes: values.notes,
    };
}

export function isRejectDateDisabled(date: Date, today: string): boolean {
    const bounds = rejectDateBounds(today);
    const value = format(date, "yyyy-MM-dd");
    return value < bounds.min || value > bounds.max;
}
