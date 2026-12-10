import { z } from "zod";
import {
    QC_SAMPLING_MAX_RANGES, QCSamplingAqlSchema, QCSamplingRangeInputSchema, RequestQCSamplingStandardCreateSchema,
    RequestQCSamplingStandardSaveBaseSchema, validateQCSamplingStandardSave, type QCSamplingAqlDTO,
    type RequestQCSamplingStandardCreateDTO, type RequestQCSamplingStandardSaveDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { rangeStart } from "./sampling-standard-form";

// BR19: a legacy draft opens without an AQL value. The user picks one, and the form refills the ISO matrix.
export const AQL_REFILL_MESSAGE = "Pilih Nilai AQL untuk mengisi ulang matriks ISO";

// "Buat Versi Baru" (AC1, AC28): the AQL select starts empty, so the form holds null until the user picks a value.
const createFields = RequestQCSamplingStandardCreateSchema.omit({ idempotency_key: true });
export const SamplingStandardCreateFormSchema = createFields.extend({ aql: QCSamplingAqlSchema.nullable() })
    .refine(values => values.aql !== null, { path: ["aql"], message: "Nilai AQL wajib dipilih" });
export type SamplingStandardCreateFormValues = z.input<typeof SamplingStandardCreateFormSchema>;

/** A validated create form has an AQL value. The write hook adds the key. */
export function toSamplingStandardCreateRequest(
    values: SamplingStandardCreateFormValues & { aql: QCSamplingAqlDTO },
): Omit<RequestQCSamplingStandardCreateDTO, "idempotency_key"> {
    return { name: values.name, aql: values.aql, default_level: values.default_level };
}

const fields = RequestQCSamplingStandardSaveBaseSchema.extend({
    aql: QCSamplingAqlSchema.nullable(),
    first_lot_min: QCSamplingRangeInputSchema.shape.lot_min,
    ranges: z.array(QCSamplingRangeInputSchema.omit({ lot_min: true }))
        .min(1, "Minimal 1 rentang lot").max(QC_SAMPLING_MAX_RANGES, "Maksimal 50 rentang lot"),
}).omit({ idempotency_key: true });

export type SamplingStandardFormValues = z.input<typeof fields>;
type FormRanges = Pick<SamplingStandardFormValues, "first_lot_min" | "ranges">;

const toRequestRanges = ({ first_lot_min, ranges }: FormRanges): RequestQCSamplingStandardSaveDTO["ranges"] =>
    ranges.map((row, i) => ({ ...row, lot_min: rangeStart(first_lot_min, ranges, i) ?? NaN }));

// A validated form has an AQL value and an upper bound for every row except the last. The write hook supplies its key.
export function toSamplingStandardRequest(
    { first_lot_min, ranges, ...header }: SamplingStandardFormValues & { aql: QCSamplingAqlDTO },
): Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key"> {
    return { ...header, ranges: toRequestRanges({ first_lot_min, ranges }) };
}

export const SamplingStandardFormSchema = fields.superRefine((values, ctx) => {
    if (values.aql === null) ctx.addIssue({ code: "custom", path: ["aql"], message: AQL_REFILL_MESSAGE });
    const ranges = toRequestRanges(values);
    ranges.forEach((row, i) => {
        if (i === ranges.length - 1) return;
        if (row.lot_max === null) {
            ctx.addIssue({ code: "custom", path: ["ranges", i, "lot_max"], message: "Isi Sampai untuk menentukan awal rentang berikutnya." });
        } else if (!QCSamplingRangeInputSchema.shape.lot_min.safeParse(row.lot_max + 1).success) {
            ctx.addIssue({ code: "custom", path: ["ranges", i, "lot_max"], message: "Awal rentang berikutnya melebihi batas lot." });
        }
    });
    validateQCSamplingStandardSave({ ranges }, ctx);
});
