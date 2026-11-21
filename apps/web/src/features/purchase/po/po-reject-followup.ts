import type { z } from "zod";
import {
    RequestPurchaseRejectFollowupSchema,
    type ResponsePurchaseRejectFollowupDTO,
} from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";

type FollowupRow = Pick<ResponsePurchaseRejectFollowupDTO, "status" | "outcome">;

/**
 * Whether the "Tindak lanjut" action shows on a row (UX only; the API decides, BR6, BR16). A PENDING row and the order key
 * of the PO category. The user who made the QC decision is not known to the web yet: the API refuses that user with 403.
 */
export function canFollowUpReject(row: FollowupRow, canOrder: boolean): boolean {
    return canOrder && row.status === "PENDING";
}

/** The form holds the two wire fields the user picks; the key and the PO version come from the hook and the PO. */
export const rejectFollowupFormSchema = RequestPurchaseRejectFollowupSchema.pick({ outcome: true, reason: true });
export type RejectFollowupFormValues = z.input<typeof rejectFollowupFormSchema>;

export const REJECT_OUTCOME_LABELS: Record<NonNullable<ResponsePurchaseRejectFollowupDTO["outcome"]>, string> = {
    REPLACE: "Minta pengganti",
    CLOSE_SHORT: "Tutup kurang",
};

export function rejectFollowupLabel(row: FollowupRow): string {
    if (row.status === "VOIDED") return "Dibatalkan oleh koreksi QC";
    if (row.status === "PENDING" || row.outcome === null) return "Menunggu tindak lanjut";
    return REJECT_OUTCOME_LABELS[row.outcome];
}
