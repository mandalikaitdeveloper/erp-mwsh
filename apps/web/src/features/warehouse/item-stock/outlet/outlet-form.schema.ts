import { z } from "zod";
import {
    ItemStockOutletAdjustQtySchema,
    RequestItemStockOutletAdjustSchema,
    RequestItemStockOutletConditionSchema,
    type RequestItemStockOutletAdjustDTO,
    type RequestItemStockOutletConditionDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";

// The forms type the quantity as text. The wire carries a number. The text is checked before it becomes a number:
// Number() reads "0x10" as 16 and "1e2" as 100 (BR3). The shared quantity rules check the converted value (FF02, FF04).
const SIGNED_WHOLE = /^[+-]?\d+$/;
const SIGNED_DECIMAL = /^[+-]?\d+[.,]\d+$/;
const WHOLE = /^\d+$/;
const DECIMAL = /^\d+[.,]\d+$/;

// The two forms ask for the outlet and the item through their own pickers (T20); the messages are form text (FD01).
const outletRequired = z.string().trim().min(1, "Pilih outlet.").max(255);

const adjustQtyText = z.string().superRefine((text, ctx) => {
    const value = text.trim();
    if (SIGNED_DECIMAL.test(value)) {
        ctx.addIssue({ code: "custom", message: "Qty FG harus bilangan bulat" });
        return;
    }
    if (!SIGNED_WHOLE.test(value)) {
        ctx.addIssue({ code: "custom", message: "Qty harus berupa angka" });
        return;
    }
    const result = ItemStockOutletAdjustQtySchema.safeParse(Number(value));
    if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
});

// The form has no idempotency_key field: the hook owns the key of the panel (one key per panel open, FS10).
export const OutletAdjustFormSchema = RequestItemStockOutletAdjustSchema.omit({ qty: true, idempotency_key: true }).extend({
    outlet_slug: outletRequired,
    qty: adjustQtyText,
});
export type OutletAdjustFormValues = z.input<typeof OutletAdjustFormSchema>;

export function toOutletAdjustCommand(values: OutletAdjustFormValues): Omit<RequestItemStockOutletAdjustDTO, "idempotency_key"> {
    const notes = values.notes?.trim();
    return {
        item_id: values.item_id,
        outlet_slug: values.outlet_slug,
        qty: Number(values.qty.trim()),
        reason: values.reason,
        ...(notes ? { notes } : {}),
    };
}

const conditionQtyText = RequestItemStockOutletConditionSchema.shape.qty;
// The route fixes Good to Return (BR80): the form has no condition field and the body names none.
export const OutletConditionFormSchema = RequestItemStockOutletConditionSchema.omit({ qty: true, idempotency_key: true }).extend({
    outlet_slug: outletRequired,
    qty: z.string().trim().superRefine((value, ctx) => {
        if (DECIMAL.test(value)) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus bilangan bulat" });
            return;
        }
        if (!WHOLE.test(value)) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus berupa angka" });
            return;
        }
        if (Number(value) === 0) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus lebih dari 0" });
            return;
        }
        const result = conditionQtyText.safeParse(Number(value));
        if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    }),
});
export type OutletConditionFormValues = z.input<typeof OutletConditionFormSchema>;

export function toOutletConditionCommand(values: OutletConditionFormValues): Omit<RequestItemStockOutletConditionDTO, "idempotency_key"> {
    const notes = values.notes?.trim();
    return {
        item_id: values.item_id,
        outlet_slug: values.outlet_slug,
        occurred_on: values.occurred_on,
        qty: Number(values.qty),
        reason: values.reason,
        ...(notes ? { notes } : {}),
    };
}
