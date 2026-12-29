import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

/**
 * True when at least one line of the PO holds a Recommendation allocation of a WO (BR9, ui.md → PO detail). The item "Kembalikan WO ke
 * PPIC" shows only then. A manual PO, or a draft whose lines carry no allocation, has nothing to return.
 */
export function hasWorkOrderAllocation(po: Pick<ResponsePurchaseOrderDTO, "recommendation_lines">): boolean {
    return Object.values(po.recommendation_lines ?? {}).some((line) => line.source_units.some((source) => (source.allocations ?? []).length > 0));
}
