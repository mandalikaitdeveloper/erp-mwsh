import { z } from "zod";
import {
    PurchaseOrderItemInputSchema,
    RequestPurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";

export const PurchaseOrderFormItemSchema = PurchaseOrderItemInputSchema.extend({
    supplier_overridden: z.boolean(),
    price_overridden: z.boolean(),
});

export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
}).superRefine((value, ctx) => {
    value.items.forEach((item, index) => {
        const allocated = item.allocations.reduce(
            (sum, allocation) => sum + allocation.allocated_qty,
            0,
        );
        const changed = item.supplier_overridden
            || item.price_overridden
            || item.ordered_qty !== allocated + item.manual_qty;
        if (changed && !(item.override_reason ?? "").trim()) {
            ctx.addIssue({
                code: "custom",
                path: ["items", index, "override_reason"],
                message: "Alasan override wajib diisi",
            });
        }
    });
});

export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;