import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

// The stage logic of the signature panel and the WO lock hints (ui.md → Workflow change). UX only:
// the server is the authority and answers 403, 409, or 422 (BR22–BR28).

export const STAGE_LABELS: Record<RecommendationStageDTO, string> = { DRAFT: "Draf", DIAJUKAN: "Diajukan", DIRILIS: "Dirilis" };

export const UNIT_LOCK_HINT = "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.";
export const NOT_ALL_APPROVED_HINT = "Semua WO harus disetujui dulu";

/** The WO writers (save, reset, discard) are refused once the maker has signed (BR22). */
export const isUnitLocked = (stage: RecommendationStageDTO | undefined): boolean => stage === "DIAJUKAN" || stage === "DIRILIS";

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
