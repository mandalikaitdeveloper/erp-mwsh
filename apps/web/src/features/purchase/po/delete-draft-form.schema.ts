import { z } from "zod";
import { RequestPurchaseOrderDeleteSchema, type RequestPurchaseOrderDeleteDTO } from "@erp/shared/purchase/po/po.schema";

export const DELETE_REASON_REQUIRED = "Alasan penghapusan wajib diisi";

/**
 * The form of Hapus Draf (BR17, FF01, FF02). It keeps the wire field name `reason`; the shared request schema owns the
 * limit of 500 characters. The text is always a string here. The reason is required when the draft holds a Recommendation
 * line (`has_recommendation_lines`), optional otherwise. UX only: the server validates the same rule (FA01).
 */
export const createDeleteDraftFormSchema = (reasonRequired: boolean) => RequestPurchaseOrderDeleteSchema
    .omit({ expected_version: true })
    .extend({ reason: z.string().trim().max(500, "Alasan penghapusan maksimal 500 karakter") })
    .superRefine((value, ctx) => {
        if (reasonRequired && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: DELETE_REASON_REQUIRED });
    });
export type DeleteDraftFormValues = z.input<ReturnType<typeof createDeleteDraftFormSchema>>;

/** The wire body: the version of the draft the form read, and the trimmed reason when there is one. */
export function toDeleteDraftRequest(values: DeleteDraftFormValues, expectedVersion: number): RequestPurchaseOrderDeleteDTO {
    const reason = (values.reason ?? "").trim();
    return { expected_version: expectedVersion, ...(reason === "" ? {} : { reason }) };
}
