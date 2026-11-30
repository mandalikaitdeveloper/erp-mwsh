import { z } from "zod";
import {
    RequestAdjustItemStockFgSchema,
    RequestAdjustItemStockRmSchema,
    type QueryItemStockDTO,
    type QueryItemStockSummaryDTO,
    type RequestAdjustItemStockFgDTO,
    type RequestAdjustItemStockRmDTO,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";

// The adjust form extends the shared request (N12). The form types the quantity as text, because the screen uses the
// decimal comma. The wire carries a number. The shared quantity rules check the converted value (FF02, FF03, FF04).
const parseQtyText = (text: string): number => Number(text.trim().replace(",", "."));

const qtyText = (qty: z.ZodType<number>) =>
    z.string().superRefine((text, ctx) => {
        const result = qty.safeParse(parseQtyText(text));
        if (result.success) return;
        for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    });

// The form has no idempotency_key field: the hook owns the key of the panel (one key per panel open).
export const ItemStockAdjustFgFormSchema = RequestAdjustItemStockFgSchema
    .omit({ qty: true, idempotency_key: true })
    .extend({ qty: qtyText(RequestAdjustItemStockFgSchema.shape.qty) });
export const ItemStockAdjustRmFormSchema = RequestAdjustItemStockRmSchema
    .omit({ qty: true, idempotency_key: true })
    .extend({ qty: qtyText(RequestAdjustItemStockRmSchema.shape.qty) });
export const itemStockAdjustFormSchemas = { fg: ItemStockAdjustFgFormSchema, rm: ItemStockAdjustRmFormSchema } as const;

export type ItemStockAdjustFormValues = z.input<typeof ItemStockAdjustRmFormSchema>;
export type ItemStockAdjustRequestDTO = RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO;

// Sends exactly the wire fields. There is no stock_condition: the server posts GOOD (BR2).
export function toItemStockAdjustRequest(values: ItemStockAdjustFormValues, idempotencyKey: string): ItemStockAdjustRequestDTO {
    return {
        item_id: values.item_id,
        location_slug: values.location_slug,
        period_month: values.period_month,
        mode: values.mode,
        qty: parseQtyText(values.qty),
        reason: values.reason,
        idempotency_key: idempotencyKey,
    };
}

// reason: Object.fromEntries widens the value type. The keys come from the input object, so the cast only narrows the type back.
const withoutUndefined = <T extends object>(value: T): Partial<T> =>
    Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Partial<T>;

// A report keeps the filters and the sort of the screen. It drops the paging fields (export-csv, AB13).
export function toItemStockReportRequest(query: QueryItemStockDTO): RequestItemStockReportDTO {
    return {
        query: withoutUndefined({
            search: query.search,
            period_month: query.period_month,
            location_slug: query.location_slug,
            stock_condition: query.stock_condition,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        }),
    };
}

export function toItemStockSummaryReportRequest(query: QueryItemStockSummaryDTO): RequestItemStockSummaryReportDTO {
    return {
        query: withoutUndefined({
            search: query.search,
            period_month: query.period_month,
            period_month_to: query.period_month_to,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        }),
    };
}
