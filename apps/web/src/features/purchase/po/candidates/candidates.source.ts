import type {
    ResponsePurchaseRmCandidateBucketDTO,
    ResponsePurchaseRmCandidateWorkOrderSourceDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

type SourcedBucket = Pick<ResponsePurchaseRmCandidateBucketDTO, "rm_slug" | "work_order_source">;

/** "General", "Discontinue", "Prodev · <name> · <FG names>", or "Prodev (selesai) · <name>" (BR11, BR16). Null without a source. */
export function candidateSourceLabel(source: ResponsePurchaseRmCandidateWorkOrderSourceDTO | undefined): string | null {
    if (source === undefined) return null;
    if (source.kind === "GENERAL") return "General";
    if (source.kind === "DISCONTINUE") return "Discontinue";
    return source.finished
        ? `Prodev (selesai) · ${source.name}`
        : `Prodev · ${source.name} · ${source.fg_names.join(", ")}`;
}

export const isProdevBucket = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_source">): boolean =>
    row.work_order_source?.kind === "PRODEV";

/** The RM that have a Prodev bucket in the list. Only these show a source label (BR11). */
export const prodevRmSlugs = (rows: readonly SourcedBucket[]): ReadonlySet<string> =>
    new Set(rows.filter(isProdevBucket).map((row) => row.rm_slug));

/** The label of one row; null when its RM has no Prodev bucket, so a General-only list shows nothing extra. */
export function candidateRowSourceLabel(row: SourcedBucket, prodevRms: ReadonlySet<string>): string | null {
    if (!prodevRms.has(row.rm_slug)) return null;
    return candidateSourceLabel(row.work_order_source ?? { kind: "GENERAL" });
}
