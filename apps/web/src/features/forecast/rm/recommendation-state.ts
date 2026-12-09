import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { BulkApproveCandidate } from "@/features/purchase/po/candidates/candidates.bulk";

const rmQuantityFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** RM overrides and stock quantities retain their canonical two decimal places. */
export function formatRmQuantity(value: number): string {
    return rmQuantityFormatter.format(value);
}

export function planningNeedCells(
    monthly: NonNullable<ResponseForecastRmDTO["planning"]>["monthly"],
    periods: readonly { month: number; year: number }[],
    horizon: number,
    netStock: number,
) {
    // Canonical RM quantities have two decimals. Compare exact hundredths so
    // 0.1 + 0.2 does not falsely exceed stock 0.3 through floating-point error.
    const hundredths = (value: number) => BigInt(value.toFixed(2).replace(".", ""));
    let cumulative = 0n;
    const stock = hundredths(netStock);
    return periods.map((period, index) => {
        const need = monthly.find(item => item.month === period.month && item.year === period.year);
        if (need) cumulative += hundredths(need.effective_need);
        return { ...period, amount: need?.effective_need, source: need?.source_need,
            overridden: need !== undefined && need.override_need !== null,
            locked: need?.locked ?? true, inHorizon: index < horizon,
            insufficient: need !== undefined && cumulative > stock };
    });
}

export type WorkOrderReviewState = "none" | "pending" | "correction" | "approved";

/**
 * Review state of the Work Order of one Recommendation row. A correction counts with no Work Order or
 * a DRAFT one: once APPROVED the correction step is over, as in the Purchase Draft panel. The same
 * states drive the backend Status WO filter (`work_order_review`).
 */
export function workOrderReviewState(row: Pick<ResponseForecastRmDTO, "work_order_status" | "recommendation_correction">): WorkOrderReviewState {
    if (row.work_order_status === "APPROVED") return "approved";
    if (row.recommendation_correction?.quantity != null) return "correction";
    return row.work_order_status === "DRAFT" ? "pending" : "none";
}

/**
 * Recommendation row that may join a bulk Work Order approve: status Pending (DRAFT, no open correction)
 * and a purchase category (AC24). The version comes from the row, so a stale tab fails per row (STALE_RM_WORK_ORDER).
 */
export function recommendationBulkCandidate(
    row: Pick<ResponseForecastRmDTO, "item_id" | "work_order_status" | "work_order_id" | "work_order_version" | "recommendation_correction"> & {
        planning?: { purchase_category?: PurchaseOrderCategoryDTO | null } | null;
    },
): BulkApproveCandidate | null {
    const category = row.planning?.purchase_category ?? null;
    if (workOrderReviewState(row) !== "pending" || category === null) return null;
    if (row.work_order_id == null || row.work_order_version == null) return null;
    return { key: row.item_id, workOrderId: row.work_order_id, version: row.work_order_version, category };
}

/**
 * Columns of the group print. It always shows physical stock right after Net Stock and leaves out the Purchasing
 * correction. It keeps `sku` and `name`: the item identity is the first thing a reader looks for.
 */
export function recommendationPrintColumns<T extends string>(columnIds: readonly T[]): (T | "current_stock")[] {
    const columns: (T | "current_stock")[] = columnIds.filter((id) => id !== "current_stock" && id !== "recommendation_correction");
    const netStockIndex = columns.indexOf("net_stock" as T);
    columns.splice(netStockIndex >= 0 ? netStockIndex + 1 : columns.length, 0, "current_stock");
    return columns;
}
