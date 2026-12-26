import type {
    ResponsePurchaseRmCandidateBucketDTO,
    ResponsePurchaseRmCandidateWorkOrderSourceDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

type SourcedBucket = Pick<ResponsePurchaseRmCandidateBucketDTO, "item" | "work_order_source">;

/** "General", "Discontinue", "Prodev · <name> · <FG names>", or "Prodev (selesai) · <name>" (BR11, BR16). Null without a source. */
export function candidateSourceLabel(source: ResponsePurchaseRmCandidateWorkOrderSourceDTO | undefined): string | null {
    if (source === undefined) return null;
    if (source.kind === "GENERAL") return "General";
    if (source.kind === "DISCONTINUE") return "Discontinue";
    return source.finished
        ? `Prodev (selesai) · ${source.name}`
        : `Prodev · ${source.name} · ${source.fg_names.join(", ")}`;
}

/** Info strip of a list that holds a new-flow row (ui.md → Kandidat WO tab, AC28). */
export const RECOMMENDATION_TOTALS_NOTE = "Halaman ini hanya menampilkan total pembelian. Persetujuan ada di Rekomendasi.";

/** The hint of the old row actions. It belongs to a legacy row; a list with a new-flow row shows it on those rows only (P1-R2-F7). */
export const LEGACY_ROW_HINT = "Setujui atau koreksi WO draf sebelum menambahkannya ke draf.";

/**
 * The old row actions (WO approve, correction, "Tambah ke PO") stay for a legacy row only (BR21). `work_order_flow` is
 * optional on the wire; only the value RECOMMENDATION marks a row as a new-flow totals row, and the server refuses an
 * old action for it anyway (409 RECOMMENDATION_FLOW_UNIT).
 */
export const isLegacyFlowRow = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_flow">): boolean =>
    row.work_order_flow !== "RECOMMENDATION";

/** A Prodev or Discontinue bucket. It has no General correction (BR11, BR21). */
export const isNonGeneralBucket = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_source">): boolean =>
    row.work_order_source !== undefined && row.work_order_source.kind !== "GENERAL";

/** The ids of the items that have a Prodev or Discontinue bucket in the list. Only these show a source label (BR11). */
export const sourcedItemIds = (rows: readonly SourcedBucket[]): ReadonlySet<string> => {
    const ids = new Set<string>();
    for (const row of rows) if (isNonGeneralBucket(row)) ids.add(row.item.id);
    return ids;
};

/** Unit of every quantity of a candidate row and of the supplier compare: the item unit (BR18, required since T34). */
export const candidateUnitName = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "item_unit">): string => row.item_unit.name;

/** The label of one row; null when its item has no Prodev or Discontinue bucket, so a General-only list shows nothing extra. */
export function candidateRowSourceLabel(row: SourcedBucket, sourcedItems: ReadonlySet<string>): string | null {
    if (row.item === undefined || !sourcedItems.has(row.item.id)) return null;
    return candidateSourceLabel(row.work_order_source ?? { kind: "GENERAL" });
}
