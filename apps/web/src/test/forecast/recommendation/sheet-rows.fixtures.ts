import { ResponseRecommendationUnitsRowSchema, type ResponseRecommendationUnitsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { FINGERPRINT, LIFECYCLE_ID, MAKER_ID } from "./fixtures";

// The rows of the Sheet "Persetujuan Bulan" (GET units): the new-flow and legacy units of the logic and UI tests.

export const guid = (index: number): string => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
export const unitAt = (index: number, month = 1) => ({ kind: "PRODEV" as const, key: guid(index), month, year: 2027 });

const maker = { sign_off_id: MAKER_ID, signer_name: "Rina PPIC", signer_email: "rina@example.com", signature_url: null, signed_at: "2026-12-23T03:15:00.000Z" };

/** A ready unit: new flow, Menunggu Approval, with a maker row, 5 WOs (2 Priority, 3 Non-Priority). */
export function sheetRow(index: number, overrides: Record<string, unknown> = {}): ResponseRecommendationUnitsRowDTO {
    return ResponseRecommendationUnitsRowSchema.parse({
        flow: "RECOMMENDATION", stage: "WAITING_APPROVAL", legacy_finished: null,
        unit: unitAt(index), label: `Prodev ${index}`, empty: false, fingerprint: FINGERPRINT,
        lifecycle_id: LIFECYCLE_ID, maker_sign_off_id: MAKER_ID, approver_sign_off_id: null, work_order_count: 5, priority_count: 2,
        non_priority_count: 3, blockers: [], maker, draft_po_count: 0, ready: true, ...overrides,
    });
}
export const draftRow = (index: number, overrides: Record<string, unknown> = {}) =>
    sheetRow(index, { stage: "DRAFT", ready: false, maker: null, maker_sign_off_id: null, blockers: [{ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" }], ...overrides });
/** A new-flow unit with no WO of quantity above 0 that is not confirmed yet. */
export const emptyRow = (index: number, overrides: Record<string, unknown> = {}) =>
    draftRow(index, { empty: true, work_order_count: 0, priority_count: 0, non_priority_count: 0, blockers: [], ...overrides });
export const confirmedEmptyRow = (index: number, overrides: Record<string, unknown> = {}) => emptyRow(index, { stage: "CONFIRMED_EMPTY", ...overrides });
export const legacyEmptyRow = (index: number, overrides: Record<string, unknown> = {}) =>
    emptyRow(index, { flow: "LEGACY", stage: "DRAFT", legacy_finished: false, ...overrides });
export const staleRow = (index: number, overrides: Record<string, unknown> = {}) =>
    sheetRow(index, { ready: false, blockers: [{ cause: "SIGN_OFF_STALE", owners: ["PPIC"], action: "REJECT_THEN_RESUBMIT" }], ...overrides });
