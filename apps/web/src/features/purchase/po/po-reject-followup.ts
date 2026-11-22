import type { z } from "zod";
import {
    RequestPurchaseRejectFollowupSchema,
    type ResponsePurchaseRejectFollowupDTO,
} from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";

type FollowupRow = Pick<ResponsePurchaseRejectFollowupDTO, "status" | "outcome">;

/**
 * Whether the "Tindak lanjut" action shows on a row (UX only; the API decides again, BR6, BR16). The server flag is the
 * source: it is true only for a PENDING row, a viewer with the order key of the PO category, and a viewer who did not make
 * the QC decision. The status check keeps a stale flag from offering an action on a closed row.
 */
export function canFollowUpReject(row: FollowupRow & Pick<ResponsePurchaseRejectFollowupDTO, "viewer_can_follow_up">): boolean {
    return row.status === "PENDING" && row.viewer_can_follow_up;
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
