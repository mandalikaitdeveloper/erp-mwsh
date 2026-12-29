import { z } from "zod";
import { RequestPurchaseOrderAmendBaseSchema, type RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";

// BR24, BR28 (L397, FF02): the split form of "Ubah PO" extends the unrefined base of the contract. The quantity of PO B stays
// text in the form (an id-ID comma decimal is allowed) and becomes a number in the converter. The key is added by the hook.

const QUANTITY_TEXT = /^\d+([.,]\d+)?$/;
const MOVED_QUANTITY_MAX_DECIMALS = 2;

/** The number of a typed quantity: a dot or an id-ID comma as the decimal separator. NaN when the text is not a number. */
const parseQuantityText = (text: string): number => (QUANTITY_TEXT.test(text.trim()) ? Number(text.trim().replace(",", ".")) : Number.NaN);

const hasAtMostTwoDecimals = (text: string): boolean => (text.trim().split(/[.,]/)[1] ?? "").length <= MOVED_QUANTITY_MAX_DECIMALS;

const SplitLineFormSchema = z.object({
    item_slug: z.string().trim().min(1).max(255),
    quantity: z.string().trim()
        .refine((text) => QUANTITY_TEXT.test(text), "Qty tidak valid")
        .refine((text) => !QUANTITY_TEXT.test(text) || hasAtMostTwoDecimals(text), "Maksimal 2 angka desimal")
        .refine((text) => !QUANTITY_TEXT.test(text) || parseQuantityText(text) > 0, "Qty harus lebih dari 0"),
}).strict();

export const AmendSplitAbFormSchema = RequestPurchaseOrderAmendBaseSchema
    .pick({ expected_version: true, reason: true, split_charges: true, terms_b: true })
    .extend({
        // The contract refuses a repeated `item_slug` (`uniqueBy`): the form shows it at the repeated row before the send.
        split_lines: z.array(SplitLineFormSchema).min(1, "Pilih minimal 1 baris untuk PO B").max(100, "Maksimal 100 baris split").superRefine((lines, ctx) => {
            const seen = new Set<string>();
            lines.forEach((line, index) => {
                if (seen.has(line.item_slug)) ctx.addIssue({ code: "custom", path: [index, "item_slug"], message: "Item tidak boleh dipilih dua kali" });
                seen.add(line.item_slug);
            });
        }),
    });
export type AmendSplitAbFormValues = z.input<typeof AmendSplitAbFormSchema>;

/** The wire body of a split: the converter returns the shared DTO, so a changed contract fails the typecheck here (FF02). */
export function toAmendSplitAbRequest(values: AmendSplitAbFormValues): Omit<RequestPurchaseOrderAmendDTO, "idempotency_key"> {
    const parsed = AmendSplitAbFormSchema.parse(values);
    // The parse validates; the body keeps the input form of `terms_b` so a due date stays a YYYY-MM-DD string.
    return {
        expected_version: parsed.expected_version,
        reason: parsed.reason,
        split_lines: parsed.split_lines.map((line) => ({ item_slug: line.item_slug, quantity: parseQuantityText(line.quantity) })),
        ...(values.split_charges !== undefined && values.split_charges.length > 0 ? { split_charges: values.split_charges } : {}),
        ...(values.terms_b === undefined ? {} : { terms_b: values.terms_b }),
    };
}

export { parseQuantityText };
