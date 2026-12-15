import { z } from "zod";
import { ITEM_STOCK_DOCUMENT_MAX_LINES, refuseDuplicateItemLines } from "@erp/shared/warehouse/stock/item-line.schema";
import {
    RequestItemStockDisposalBaseSchema,
    type RequestItemStockDisposalDTO,
    type RequestItemStockDisposalUpdateDTO,
    type ResponseItemStockDisposalDocumentDTO,
} from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { formatQuantity } from "@/lib/utils";
import { itemFormLine, qtyNumber, rmItemFormLine } from "./item-line-form.schema";

// One schema per item type: FG lines are whole numbers, RM lines take 2 decimals (BR47). The rest is the same.
const buildSchema = (line: typeof itemFormLine) => RequestItemStockDisposalBaseSchema.omit({ lines: true, idempotency_key: true }).extend({
    location_slug: z.string().trim().min(1, "Pilih gudang.").max(255),
    lines: z.array(line).min(1, "Isi minimal satu barang").max(ITEM_STOCK_DOCUMENT_MAX_LINES, "Maksimal 100 barang"),
}).superRefine((value, ctx) => {
    refuseDuplicateItemLines(value.lines, ctx);
    // UX only: the server checks Sisa again (AC135, AC139).
    value.lines.forEach((entry, index) => {
        if (entry.sisa !== undefined && /^\d+(?:[.,]\d+)?$/.test(entry.qty.trim()) && qtyNumber(entry.qty) > entry.sisa) {
            ctx.addIssue({ code: "custom", path: ["lines", index, "qty"], message: `Melebihi sisa Reject (Sisa: ${formatQuantity(entry.sisa)})` });
        }
    });
});
export const DisposalFormSchema = buildSchema(itemFormLine);
export const RmDisposalFormSchema = buildSchema(rmItemFormLine);
// The type is the URL segment of the item type. A schema file may not import the service (FL1), so the union is spelled here.
export const disposalFormSchema = (type: "fg" | "rm") => (type === "rm" ? RmDisposalFormSchema : DisposalFormSchema);
export type DisposalFormValues = z.input<typeof DisposalFormSchema>;

function wireFields(values: DisposalFormValues) {
    const notes = values.notes?.trim();
    return {
        occurred_on: values.occurred_on,
        reason: values.reason,
        ...(notes ? { notes } : {}),
        lines: values.lines.map((line) => ({ item_id: line.item_id, qty: qtyNumber(line.qty) })),
    };
}

// The wire body has the same shape for both types: `qty` is a number. The server schema of the type checks the decimals.
export function toDisposalRequest(values: DisposalFormValues): Omit<RequestItemStockDisposalDTO, "idempotency_key"> {
    return { location_slug: values.location_slug, ...wireFields(values) };
}

/** The edit body: the Gudang stays, and the loaded version guards the write. */
export function toDisposalUpdateRequest(values: DisposalFormValues, expectedVersion: number): RequestItemStockDisposalUpdateDTO {
    return { expected_version: expectedVersion, ...wireFields(values) };
}

/**
 * The form values of a waiting document. The document reserves its own quantity, so the Sisa of a line is the free
 * REJECT plus that reservation (the line may grow up to it).
 */
export function disposalFormFromDocument(document: ResponseItemStockDisposalDocumentDTO): DisposalFormValues {
    return {
        location_slug: document.location.slug,
        occurred_on: document.occurred_on,
        reason: document.reason,
        notes: document.notes ?? "",
        lines: document.lines.map((line) => ({ item_id: line.item.id, sku: line.item.sku, name: line.item.name, qty: String(line.qty), sisa: line.reject_qty - line.reject_reserved_qty + line.reserved_qty })),
    };
}
