/**
 * A03: one formatter and one cap for the monthly document sequence of Purchase. This file imports
 * neither `purchase-order.shared.ts` nor `purchase.coverage.shared.ts`: the first already imports the
 * second (`purchase-order.shared.ts:13`), so a formatter in either file closes an import cycle.
 * po-number-format (flow.md → Removed): the PO number has its own series (`purchase-order-number.shared.ts`);
 * only the Purchase receipt number stays monthly. The `PO` rows of `purchase_document_sequences` stay as history.
 */

export type PurchaseDocumentType = "RECEIPT";

/** BR3: the last sequence value of one document type and month. `next_value` reaches at most this plus 1. */
export const PURCHASE_DOCUMENT_SEQUENCE_MAX = 999_999;

const DOCUMENT_PREFIX: Record<PurchaseDocumentType, string> = { RECEIPT: "RCV" };

/** BR1, BR2: `RCV-YYYYMM-NNNNNN`, the sequence padded to six digits. */
export function formatPurchaseDocumentNumber(
    documentType: PurchaseDocumentType,
    periodKey: string,
    sequence: number,
): string {
    return `${DOCUMENT_PREFIX[documentType]}-${periodKey}-${String(sequence).padStart(6, "0")}`;
}
