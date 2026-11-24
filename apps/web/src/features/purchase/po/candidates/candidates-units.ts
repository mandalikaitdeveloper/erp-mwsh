import type { ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

// UX helpers of the "Status unit" region and the add-to-PO gate (ui.md → Kandidat WO). The server is the authority
// (BR24, BR28): it drops DRAFT units from the list and answers 422 RECOMMENDATION_NOT_RELEASED.

export const ADD_TO_PO_BLOCKED_REASON = "Menunggu rilis (TTD approver)";

/** The count text and the optional note of one unit row. A DRAFT unit has no approval count (BR24). */
export function unitStatusText(unit: ResponseApproversUnitDTO): { count: string; note: string | null } {
    if (unit.stage === "DRAFT") return { count: `${unit.wo_count} WO`, note: `${unit.label} belum diajukan pembuat` };
    return { count: `${unit.approved_count} dari ${unit.wo_count} WO disetujui`, note: null };
}

/**
 * The reason "Tambah ke PO" is disabled for one Work Order, or null. The server decides per Work Order
 * (`work_order_released`: its unit is DIRILIS, or the Work Order is legacy, BR28, BR30). Never decide per category.
 */
export function workOrderAddBlockedReason(row: { work_order_released: boolean } | null): string | null {
    return row === null || row.work_order_released ? null : ADD_TO_PO_BLOCKED_REASON;
}
