import { z } from "zod";
import {
    RequestAdjustItemStockFgSchema,
    RequestAdjustItemStockRmSchema,
    type RequestAdjustItemStockFgDTO,
    type RequestAdjustItemStockRmDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";

// The adjust form extends the shared request (N12). The form types the quantity as text, because the screen uses the
// decimal comma. The wire carries a number. The shared quantity rules check the converted value (FF02, FF03, FF04).
// The text is checked before it becomes a number: Number() reads "1.000" as 1, "0x10" as 16 and "1e2" as 100 (BR3).
const QTY_TEXT_FORMAT = /^\d+(?:[.,]\d+)?$/;
const NOT_A_NUMBER_MESSAGE = "Qty harus berupa angka";

const parseQtyText = (text: string): number => Number(text.trim().replace(",", "."));

// maxDecimals 0 is the FG whole number: any separator then fails with decimalMessage.
const qtyText = (qty: z.ZodType<number>, maxDecimals: number, decimalMessage: string) =>
    z.string().superRefine((text, ctx) => {
        const value = text.trim();
        if (!QTY_TEXT_FORMAT.test(value)) {
            ctx.addIssue({ code: "custom", message: NOT_A_NUMBER_MESSAGE });
            return;
        }
        const fraction = value.split(/[.,]/)[1];
        if (fraction !== undefined && fraction.length > maxDecimals) {
            ctx.addIssue({ code: "custom", message: decimalMessage });
            return;
        }
        const result = qty.safeParse(parseQtyText(value));
        if (result.success) return;
        for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    });

// The Lokasi message is form text (FD01): the shared request keeps its own message for the wire.
const LOCATION_REQUIRED_MESSAGE = "Pilih lokasi.";
const formLocationSlug = z.string().trim().min(1, LOCATION_REQUIRED_MESSAGE).max(255);

// The form has no idempotency_key field: the hook owns the key of the panel (one key per panel open).
export const ItemStockAdjustFgFormSchema = RequestAdjustItemStockFgSchema
    .omit({ qty: true, idempotency_key: true })
    .extend({
        location_slug: formLocationSlug,
        qty: qtyText(RequestAdjustItemStockFgSchema.shape.qty, 0, "Qty FG harus bilangan bulat"),
    });
export const ItemStockAdjustRmFormSchema = RequestAdjustItemStockRmSchema
    .omit({ qty: true, idempotency_key: true })
    .extend({
        location_slug: formLocationSlug,
        qty: qtyText(RequestAdjustItemStockRmSchema.shape.qty, 2, "Maksimal 2 angka desimal"),
    });
export const itemStockAdjustFormSchemas = { fg: ItemStockAdjustFgFormSchema, rm: ItemStockAdjustRmFormSchema } as const;

export type ItemStockAdjustFormValues = z.input<typeof ItemStockAdjustRmFormSchema>;

// The adjust body without its key: the payload of the outcome layer. The layer owns the key (FS10, FS12).
type WithoutIdempotencyKey<T> = T extends unknown ? Omit<T, "idempotency_key"> : never;
export type ItemStockAdjustCommand =
    | WithoutIdempotencyKey<RequestAdjustItemStockFgDTO>
    | WithoutIdempotencyKey<RequestAdjustItemStockRmDTO>;

// Sends exactly the wire fields. There is no stock_condition (the server posts GOOD, BR2) and no month
// (the movement time is the posting time on the server, BR4).
export function toItemStockAdjustCommand(values: ItemStockAdjustFormValues): ItemStockAdjustCommand {
    return {
        item_id: values.item_id,
        location_slug: values.location_slug,
        mode: values.mode,
        qty: parseQtyText(values.qty),
        reason: values.reason,
    };
}

export function toItemStockAdjustRequest(
    values: ItemStockAdjustFormValues,
    idempotencyKey: string,
): RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO {
    return { ...toItemStockAdjustCommand(values), idempotency_key: idempotencyKey };
}
