import { z } from "zod";
import {
    RequestPurchaseRmCandidateCorrectionSchema,
    type RequestPurchaseRmCandidateCorrectionDTO,
    type ResponsePurchaseRmCandidateCorrectionDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

const QuantitySchema = RequestPurchaseRmCandidateCorrectionSchema.shape.quantity.unwrap();

/** The correction form: the quantity is text in the input and a number on the wire. */
export const RecommendationCorrectionFormSchema = RequestPurchaseRmCandidateCorrectionSchema.pick({ quantity: true, reason: true }).extend({
    quantity: z.string().trim().min(1, "Masukkan kuantitas koreksi.").superRefine((value, ctx) => {
        const parsed = QuantitySchema.safeParse(Number(value));
        if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Kuantitas tidak valid" });
    }),
    reason: z.string().trim().max(500, "Maksimal 500 karakter"),
});

export type RecommendationCorrectionFormValues = z.input<typeof RecommendationCorrectionFormSchema>;

export const EMPTY_CORRECTION_FORM: RecommendationCorrectionFormValues = { quantity: "", reason: "" };

export function toRecommendationCorrectionFormValues(correction: ResponsePurchaseRmCandidateCorrectionDTO): RecommendationCorrectionFormValues {
    return { quantity: correction?.quantity != null ? String(correction.quantity) : "", reason: correction?.reason ?? "" };
}

export function toRecommendationCorrectionRequest(
    values: RecommendationCorrectionFormValues,
    period: Pick<RequestPurchaseRmCandidateCorrectionDTO, "month" | "year" | "expected_version">,
): RequestPurchaseRmCandidateCorrectionDTO {
    const reason = values.reason.trim();
    return { ...period, quantity: Number(values.quantity.trim()), reason: reason === "" ? null : reason };
}
