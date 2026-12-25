import type { RecommendationApprovalStageDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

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
export const NOT_ALL_APPROVED_HINT = "Semua WO harus disetujui dulu";

/**
 * The WO writers (save, reset, discard) are refused once the maker has signed (BR22). A unit of the new flow is locked
 * in WAITING_APPROVAL and APPROVED; it opens again in REVISION_REQUIRED (ui.md:31).
 */
export const isUnitLocked = (stage: UnitStage | undefined): boolean =>
    stage === "DIAJUKAN" || stage === "DIRILIS" || stage === "WAITING_APPROVAL" || stage === "APPROVED";

/**
 * The old per-WO approval and the correction (bulk approve, Review, the review dialog) work only for a legacy unit that
 * has not finished (BR21, BR27, AC59). Until the unit read says so, the controls stay hidden; the API answers 409 for the rest.
 */
export const isLegacyApprovalOpen = (unit: { flow: "LEGACY" | "RECOMMENDATION"; legacy_finished: boolean | null } | undefined): boolean =>
    unit?.flow === "LEGACY" && unit.legacy_finished === false;

/** The hint beside the disabled WO actions of a locked unit, or null when the unit is open. */
export function unitLockHint(stage: UnitStage | undefined): string | null {
    if (stage === "WAITING_APPROVAL") return UNIT_WAITING_HINT;
    if (stage === "APPROVED") return UNIT_APPROVED_HINT;
    return stage === "DIAJUKAN" || stage === "DIRILIS" ? UNIT_LOCK_HINT : null;
}

export type MakerAction = "sign" | "revoke" | null;
export type ApproverAction = "sign" | "sign-disabled" | "revoke" | null;

export interface SignatureActionsInput {
    stage: RecommendationStageDTO;
    allApproved: boolean;
    /** The user holds the maker sign key of the unit. */
    canSign: boolean;
    /** The user holds a candidate-approve key mapped to the unit. */
    canApprove: boolean;
}

/** Which buttons the panel shows for the unit stage (ui.md → Signature panel). */
export function signatureActions({ stage, allApproved, canSign, canApprove }: SignatureActionsInput): { maker: MakerAction; approver: ApproverAction } {
    const maker: MakerAction = !canSign ? null : stage === "DRAFT" ? "sign" : stage === "DIAJUKAN" ? "revoke" : null;
    const approver: ApproverAction = !canApprove ? null : stage === "DIAJUKAN" ? (allApproved ? "sign" : "sign-disabled") : stage === "DIRILIS" ? "revoke" : null;
    return { maker, approver };
}

export type ApproverUnit =
    | { kind: "RM_GROUP"; key: string }
    | { kind: "PRODEV" }
    | { kind: "DISCONTINUE" };

const { fragranceCandidateApprove, localCandidateApprove, importCandidateApprove } = PERMISSIONS.purchase;

/** The candidate-approve keys that may sign "Diketahui" for the unit (BR26, ASSUMPTION A6). Any one is enough. */
export function approverSignKeys(unit: ApproverUnit): PermissionKey[] {
    if (unit.kind !== "RM_GROUP") return [fragranceCandidateApprove, localCandidateApprove, importCandidateApprove];
    switch (unit.key) {
        case "FFO": return [fragranceCandidateApprove];
        case "FP_LOCAL": return [localCandidateApprove];
        case "FP_IMPORT": return [importCandidateApprove];
        case "TESTER": return [localCandidateApprove, importCandidateApprove];
        default: return [];
    }
}
