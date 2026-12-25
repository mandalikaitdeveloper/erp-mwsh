import { z } from "zod";
import { RequestPurchaseOrderDeleteSchema, type RequestPurchaseOrderDeleteDTO } from "@erp/shared/purchase/po/po.schema";

export const DELETE_REASON_REQUIRED = "Alasan penghapusan wajib diisi";

/**
 * The form of Hapus Draf (BR17, FF01, FF02). It keeps the wire field name `reason`, and the text is always a string here. A filled
 * reason is validated by the field of the shared contract itself (trim, minimum, maximum, and its messages), so a change of the
 * limit reaches the form. The form adds two rules only: an empty reason is allowed, and it is required when the draft holds a
 * Recommendation line (`has_recommendation_lines`). UX only: the server validates the same rule (FA01).
 */
export const createDeleteDraftFormSchema = (reasonRequired: boolean) => z.object({ reason: z.string() }).superRefine((value, ctx) => {
    if (value.reason.trim() === "") {
        if (reasonRequired) ctx.addIssue({ code: "custom", path: ["reason"], message: DELETE_REASON_REQUIRED });
        return;
    }
    const shared = RequestPurchaseOrderDeleteSchema.shape.reason.safeParse(value.reason);
    if (!shared.success) for (const issue of shared.error.issues) ctx.addIssue({ code: "custom", path: ["reason"], message: issue.message });
});
export type DeleteDraftFormValues = z.input<ReturnType<typeof createDeleteDraftFormSchema>>;

/** The wire body: the version of the draft the form read, and the trimmed reason when there is one. */
export function toDeleteDraftRequest(values: DeleteDraftFormValues, expectedVersion: number): RequestPurchaseOrderDeleteDTO {
    const reason = (values.reason ?? "").trim();
    return { expected_version: expectedVersion, ...(reason === "" ? {} : { reason }) };
}
