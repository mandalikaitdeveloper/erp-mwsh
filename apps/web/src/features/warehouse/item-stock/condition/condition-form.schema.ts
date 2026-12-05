import { z } from "zod";
import { format } from "date-fns";
import { ItemStockConditionMoveEnumSchema } from "@erp/shared/enums";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";
import { RequestItemStockConditionBaseSchema, type RequestItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { conditionMoveOf } from "./condition-moves";

export const ConditionFormSchema = RequestItemStockConditionBaseSchema.omit({ qty: true, idempotency_key: true, from_condition: true, to_condition: true }).extend({
    // The "Perpindahan" select: one value names the two conditions of the move. The converter splits it.
    move: ItemStockConditionMoveEnumSchema,
    location_slug: z.string().trim().min(1, "Pilih lokasi.").max(255),
    qty: z.string().trim().superRefine((value, ctx) => {
        if (!/^\d+(?:[.,]\d+)?$/.test(value)) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus berupa angka" });
            return;
        }
        if (/[.,]/.test(value)) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus bilangan bulat" });
            return;
        }
        if (Number(value) === 0) {
            ctx.addIssue({ code: "custom", message: "Jumlah harus lebih dari 0" });
            return;
        }
        const result = RequestItemStockConditionBaseSchema.shape.qty.safeParse(Number(value));
        if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    }),
    file: z.instanceof(File).nullable(),
});
export type ConditionFormValues = z.input<typeof ConditionFormSchema>;
export function toConditionCommand(values: ConditionFormValues): Omit<RequestItemStockConditionDTO, "idempotency_key"> {
    const move = conditionMoveOf(values.move);
    return {
        from_condition: move.from,
        to_condition: move.to,
        item_id: values.item_id,
        location_slug: values.location_slug,
        occurred_on: values.occurred_on,
        qty: Number(values.qty),
        reason: values.reason,
        notes: values.notes,
    };
}

export function isConditionDateDisabled(date: Date, today: string): boolean {
    const bounds = conditionDateBounds(today);
    const value = format(date, "yyyy-MM-dd");
    return value < bounds.min || value > bounds.max;
}
