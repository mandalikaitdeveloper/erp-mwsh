import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PURCHASE_ORDER_ERROR_CODE, PoRevisionGuardFailedDetailsSchema } from "@erp/shared/purchase/po/po.schema";
import { poFailureMessage } from "@/features/purchase/po/po-command-outcome";
import type { PurchaseOrderRevisionCommandKind } from "./use.revision";

/** What a revision dialog shows after a refusal: the text, an optional second line, and whether "Muat Ulang" follows (ui.md → Messages). */
export interface RevisionFailureView {
    message: string;
    note?: string;
    reload: boolean;
    /** Set when the message belongs at the signed-document field and not in the dialog Alert (ui.md → Forms). */
    field?: "document";
}

const DOCUMENT_CODES: readonly string[] = [
    PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_REQUIRED,
    PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_INVALID,
    PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_NOT_EXPECTED,
];

const guardMessage = (error: ApiClientError): string => {
    const body = error.body;
    const details = typeof body === "object" && body !== null && "details" in body ? PoRevisionGuardFailedDetailsSchema.safeParse(body.details) : null;
    return details?.success ? details.data.message : error.message;
};

/**
 * The text of a refused revision command. 409 `PO_REVISION_GUARD_FAILED` shows the guard text and that the revision keeps waiting
 * (AC31); 409 `PO_REVISION_NOT_PENDING` shows that it was decided; a 403 of the withdraw has its own text (AC42).
 */
export function revisionFailureView(error: unknown, kind: PurchaseOrderRevisionCommandKind): RevisionFailureView | null {
    if (error instanceof ApiClientError) {
        const code = apiErrorCode(error);
        if (error.status === 409 && code === PURCHASE_ORDER_ERROR_CODE.PO_REVISION_GUARD_FAILED) {
            return { message: guardMessage(error), note: "Revisi tetap menunggu", reload: false };
        }
        if (error.status === 409 && code === PURCHASE_ORDER_ERROR_CODE.PO_REVISION_NOT_PENDING) {
            return { message: "Revisi sudah diputuskan", reload: true };
        }
        if (kind === "approve" && (error.status === 413 || DOCUMENT_CODES.includes(code ?? ""))) {
            return { message: error.message, reload: false, field: "document" };
        }
        if (error.status === 403 && kind === "withdraw") return { message: "Anda tidak dapat menarik revisi ini", reload: false };
        return { message: error.message, reload: false };
    }
    const text = poFailureMessage(error);
    return text === null ? null : { message: text, reload: false };
}
