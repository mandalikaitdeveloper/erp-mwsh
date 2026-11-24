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
 * The reason "Tambah ke PO" is disabled, or null. The list rows carry no unit stage, so the check is by category:
 * the add waits while units exist and none is released. A legacy Work Order (BR30) can sit in such a list; the
 * server accepts it, so the buyer then adds it after any unit is released, or the server 422 text shows.
 */
export function addToPoBlockedReason(units: readonly ResponseApproversUnitDTO[] | undefined): string | null {
    if (!units || units.length === 0) return null;
    return units.some((unit) => unit.stage === "DIRILIS") ? null : ADD_TO_PO_BLOCKED_REASON;
}
