/**
 * A03: one formatter and one cap for the monthly document sequences of Purchase. This file imports
 * neither `purchase-order.shared.ts` nor `purchase.coverage.shared.ts`: the first already imports the
 * second (`purchase-order.shared.ts:13`), so a formatter in either file closes an import cycle.
 */

export type PurchaseDocumentType = "PO" | "RECEIPT";

/** BR3: the last sequence value of one document type and month. `next_value` reaches at most this plus 1. */
export const PURCHASE_DOCUMENT_SEQUENCE_MAX = 999_999;

const DOCUMENT_PREFIX: Record<PurchaseDocumentType, string> = { PO: "PO", RECEIPT: "RCV" };

/** BR1, BR2: `PO-YYYYMM-NNNNNN` and `RCV-YYYYMM-NNNNNN`, the sequence padded to six digits. */
export function formatPurchaseDocumentNumber(
    documentType: PurchaseDocumentType,
    periodKey: string,
    sequence: number,
): string {
    return `${DOCUMENT_PREFIX[documentType]}-${periodKey}-${String(sequence).padStart(6, "0")}`;
}
