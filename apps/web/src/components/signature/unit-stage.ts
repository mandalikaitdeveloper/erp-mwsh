import type { RecommendationApprovalStageDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

// The stage logic of the signature panel and the WO lock hints (ui.md → Workflow change). UX only:
// the server is the authority and answers 403, 409, or 422 (BR22–BR28).

export const STAGE_LABELS: Record<RecommendationStageDTO, string> = { DRAFT: "Draf", DIAJUKAN: "Diajukan", DIRILIS: "Dirilis" };

/** The stage of a unit of the new flow (BR4, ui.md → Unit panel, row Stage pill). */
export const APPROVAL_STAGE_LABELS: Record<RecommendationApprovalStageDTO, string> = {
    DRAFT: "Draf",
    WAITING_APPROVAL: "Menunggu Approval",
    REVISION_REQUIRED: "Perlu Revisi",
    APPROVED: "Disetujui",
    CONFIRMED_EMPTY: "Kosong Terkonfirmasi",
};

/** A stage of either flow: the unit read answers a legacy stage for `flow = LEGACY` and a new stage for the rest. */
export type UnitStage = RecommendationStageDTO | RecommendationApprovalStageDTO;

export const UNIT_LOCK_HINT = "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.";
export const UNIT_WAITING_HINT = "Tunggu keputusan Manager SC";
export const UNIT_APPROVED_HINT = "Mulai Revisi dulu";

/**
 * The WO writers (save, reset, discard) are refused once the maker has signed (BR22). A unit of the new flow is locked
 * in WAITING_APPROVAL and APPROVED; it opens again in REVISION_REQUIRED (ui.md:31).
 */
export const isUnitLocked = (stage: UnitStage | undefined): boolean =>
    stage === "DIAJUKAN" || stage === "DIRILIS" || stage === "WAITING_APPROVAL" || stage === "APPROVED";

/** The hint beside the disabled WO actions of a locked unit, or null when the unit is open. */
export function unitLockHint(stage: UnitStage | undefined): string | null {
    if (stage === "WAITING_APPROVAL") return UNIT_WAITING_HINT;
    if (stage === "APPROVED") return UNIT_APPROVED_HINT;
    return stage === "DIAJUKAN" || stage === "DIRILIS" ? UNIT_LOCK_HINT : null;
}
