import { z } from "zod";
import {
    RequestDiscontinueAnchorSaveSchema,
    type RequestDiscontinueAnchorSaveDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";

/** Accepts "12,5" and "12.5". Any other text becomes NaN and fails the shared schema. */
export const parseAnchorQuantity = (value: string): number => {
    const normalized = value.trim().replace(",", ".");
    return normalized === "" ? Number.NaN : Number(normalized);
};

/** The input text of a saved quantity: a plain decimal, never an exponent (`String(1e-6)` is "0.000001", `String(1e-7)` is "1e-7"). */
export const formatAnchorQuantity = (value: number): string => value.toFixed(6).replace(/\.?0+$/, "");

const shape =RequestDiscontinueAnchorSaveSchema.shape;

// The input holds text so the user can type a decimal comma; the wire body holds a number.
export const AnchorFormSchema = z
    .object({
        fg_item_id: shape.fg_item_id,
        month: shape.month,
        year: shape.year,
        anchor_item_id: shape.anchor_item_id,
        quantity: z.string().trim().min(1, "Kuantitas wajib diisi"),
    })
    .superRefine((values, ctx) => {
        if (values.quantity === "") return;
        const parsed = shape.quantity.safeParse(parseAnchorQuantity(values.quantity));
        if (parsed.success) return;
        for (const issue of parsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["quantity"], message: issue.message });
        }
    });
export type AnchorFormValues = z.input<typeof AnchorFormSchema>;

export function toAnchorRequest(values: AnchorFormValues): RequestDiscontinueAnchorSaveDTO {
    return {
        fg_item_id: values.fg_item_id,
        month: values.month,
        year: values.year,
        anchor_item_id: values.anchor_item_id,
        quantity: parseAnchorQuantity(values.quantity),
    };
}
