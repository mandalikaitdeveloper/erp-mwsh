import { z } from "zod";
import {
    QC_SAMPLING_MAX_RANGES, QCSamplingRangeInputSchema, RequestQCSamplingStandardSaveBaseSchema,
    validateQCSamplingStandardSave, type RequestQCSamplingStandardSaveDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { rangeStart } from "./sampling-standard-form";

const fields = RequestQCSamplingStandardSaveBaseSchema.extend({
    first_lot_min: QCSamplingRangeInputSchema.shape.lot_min,
    ranges: z.array(QCSamplingRangeInputSchema.omit({ lot_min: true }))
        .min(1, "Minimal 1 rentang lot").max(QC_SAMPLING_MAX_RANGES, "Maksimal 50 rentang lot"),
}).omit({ idempotency_key: true });

export type SamplingStandardFormValues = z.input<typeof fields>;

// A validated form has an upper bound for every row except the last. The write hook supplies its key.
export function toSamplingStandardRequest({ first_lot_min, ranges, ...header }: SamplingStandardFormValues): Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key"> {
    return { ...header, ranges: ranges.map((row, i) => ({ ...row, lot_min: rangeStart(first_lot_min, ranges, i) ?? NaN })) };
}

export const SamplingStandardFormSchema = fields.superRefine((values, ctx) => {
    const body = toSamplingStandardRequest(values);
    body.ranges.forEach((row, i) => {
        if (i === body.ranges.length - 1) return;
        if (row.lot_max === null) {
            ctx.addIssue({ code: "custom", path: ["ranges", i, "lot_max"], message: "Isi Sampai untuk menentukan awal rentang berikutnya." });
        } else if (!QCSamplingRangeInputSchema.shape.lot_min.safeParse(row.lot_max + 1).success) {
            ctx.addIssue({ code: "custom", path: ["ranges", i, "lot_max"], message: "Awal rentang berikutnya melebihi batas lot." });
        }
    });
    validateQCSamplingStandardSave(body, ctx);
});
