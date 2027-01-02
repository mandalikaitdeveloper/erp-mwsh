// po-eta-lead-time ui.md → Elements: the Indonesian texts of the segment chain of a PO item line (BR2, BR5, BR6, BR7).
import type { PurchaseOrderArrivalSegmentSourceDTO, PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import type { ArrivalBasis } from "./po-arrival-estimate";

const SOURCE_LABELS: Record<PurchaseOrderArrivalSegmentSourceDTO, string> = {
    ACTUAL: "Aktual",
    ORDER_DEADLINE: "Batas Ordered",
    TERM_DUE: "Jatuh Tempo",
    NO_TERM: "Tanpa termin",
    PURCHASE_INPUT: "Input Purchase",
    HISTORY: "Histori",
};

type SegmentKey = "approval" | "payment_wait" | "production" | "shipping";

const SEGMENTS: ReadonlyArray<{ key: SegmentKey; label: string; emptyNote: string | null }> = [
    { key: "approval", label: "Approval", emptyNote: null },
    { key: "payment_wait", label: "Menunggu Pembayaran", emptyNote: null },
    { key: "production", label: "Produksi", emptyNote: "Menunggu estimasi produksi dari Purchase" },
    { key: "shipping", label: "Pengiriman", emptyNote: "Menunggu estimasi pengiriman dari Purchase" },
];

/** One segment as the screen shows it: the days, and either the source name or the note that the segment waits for Purchase. */
export type ArrivalSegmentRow = { key: SegmentKey; label: string; days: string; source: string | null; note: string | null };

export function arrivalSegmentRows(segments: PurchaseOrderArrivalSegmentsDTO): ArrivalSegmentRow[] {
    return SEGMENTS.map(({ key, label, emptyNote }) => {
        const { days, source } = segments[key];
        return days === null || source === null
            ? { key, label, days: "—", source: null, note: emptyNote }
            : { key, label, days: `${days} hari`, source: SOURCE_LABELS[source], note: null };
    });
}

export const arrivalTotalText = (totalDays: number | null): string => totalDays === null ? "Total —" : `Total ${totalDays} hari`;

/** BR11: the name of the basis of an arrival date. */
export const ARRIVAL_BASIS_LABELS: Record<ArrivalBasis, string> = { DETAIL: "Rinci", GLOBAL: "LT global" };

/** The second line of the `Estimasi Tiba` cell: the basis with its days; null without a basis. */
export const arrivalBasisText = (basis: ArrivalBasis | null, days: number | null): string | null =>
    basis === null || days === null ? null : `${ARRIVAL_BASIS_LABELS[basis]} · ${days} hari`;

/** BR1: the master lead time text; null when the item supplier has none, or the reader sends none. */
export const leadTimeText = (days: number | null | undefined): string | null => days === null || days === undefined ? null : `LT ${days} hari`;
