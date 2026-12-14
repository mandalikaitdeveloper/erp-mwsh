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

/** A Prodev or Discontinue bucket. It has no General correction (BR11, BR21). */
export const isNonGeneralBucket = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_source">): boolean =>
    row.work_order_source !== undefined && row.work_order_source.kind !== "GENERAL";

/** The ids of the items that have a Prodev or Discontinue bucket in the list. Only these show a source label (BR11). */
export const sourcedItemIds = (rows: readonly SourcedBucket[]): ReadonlySet<string> => {
    const ids = new Set<string>();
    for (const row of rows) if (row.item !== undefined && isNonGeneralBucket(row)) ids.add(row.item.id);
    return ids;
};

/** Unit of every quantity of a candidate row: the item unit (BR18); the line unit when the API sends no item unit. */
export const candidateUnitName = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "item_unit" | "unit">): string | undefined =>
    row.item_unit?.name ?? row.unit?.name;

/** The label of one row; null when its item has no Prodev or Discontinue bucket, so a General-only list shows nothing extra. */
export function candidateRowSourceLabel(row: SourcedBucket, sourcedItems: ReadonlySet<string>): string | null {
    if (row.item === undefined || !sourcedItems.has(row.item.id)) return null;
    return candidateSourceLabel(row.work_order_source ?? { kind: "GENERAL" });
}
