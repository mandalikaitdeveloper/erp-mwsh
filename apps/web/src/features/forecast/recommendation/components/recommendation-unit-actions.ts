import type {
    RecommendationBlockerCauseDTO,
    RecommendationUnitRefDTO,
    ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { BLOCKER_CAUSE_TEXT } from "./blocker-text";

/** The unit read of the new flow: the panel of this file set shows it (a legacy unit keeps the old panel, BR20). */
export type NewFlowUnitView = Extract<ResponseRecommendationUnitDTO, { flow: "RECOMMENDATION" }>;

/** The dialog that a button of the unit panel opens. The dialogs belong to T55 (submit, revise, reject, confirm-empty) and T56 (approve). */
export type RecommendationPanelAction = "submit" | "revise" | "reject" | "confirm-empty" | "approve";

export interface RecommendationPanelButton {
    action: RecommendationPanelAction;
    label: string;
    variant: "default" | "outline" | "success" | "destructive";
    /** Set while the button is disabled: the cause that the strip also shows (BR24, DS-G05). */
    reason?: string;
}

export interface RecommendationPanelPermissions {
    canSubmit: boolean;
    canApprove: boolean;
    /** An act-as session denies Ajukan, Setujui, Tolak, and Konfirmasi Kosong for every role; Mulai Revisi follows its key (BR19, Q39). */
    actAs?: boolean;
    /** The last read of the unit failed: its stage may be old, so every action waits for a new read (FD05, FU04). */
    readStale?: boolean;
    /** A request of another unit still waits for its answer on this panel: the slot holds one command at a time (FS12). */
    otherUnitAttempt?: boolean;
}

export const ACT_AS_REASON = "Tidak bisa dilakukan saat act-as";
export const STALE_READ_REASON = "Muat ulang data dulu";
export const OTHER_UNIT_ATTEMPT_REASON = "Permintaan unit lain belum selesai";

const ACT_AS_DENIED: readonly RecommendationPanelAction[] = ["submit", "approve", "reject", "confirm-empty"];

// The causes that stop the action (ui.md → Blocking indicators, column Blocks). A cause of information blocks nothing.
const SUBMIT_BLOCKERS: readonly RecommendationBlockerCauseDTO[] = ["SUPPLIER_MISSING", "EMPTY_CONFIRMATION_REQUIRED", "LEGACY"];
// Setujui is disabled by every cause that the approve would skip: a stale content, a missing supplier, a finalized period, a missing rate (BR8).
const APPROVE_BLOCKERS: readonly RecommendationBlockerCauseDTO[] = ["SUPPLIER_MISSING", "SIGN_OFF_STALE", "RM_PERIOD_FINALIZED", "RATE_MISSING", "LEGACY"];

const firstBlockingReason = (view: NewFlowUnitView, blocking: readonly RecommendationBlockerCauseDTO[]): string | undefined => {
    const hit = view.blockers.find((blocker) => blocking.includes(blocker.cause));
    return hit ? BLOCKER_CAUSE_TEXT[hit.cause] : undefined;
};

const withReason = (button: Omit<RecommendationPanelButton, "reason">, reason: string | undefined): RecommendationPanelButton =>
    reason ? { ...button, reason } : button;

/**
 * The buttons of the unit panel by stage, permission, and blockers (ui.md → Unit panel, rows Ajukan to Mulai Revisi).
 * UX only: the server answers 403, 409, or 422. Ajukan is the primary action on the RM screen; Prodev and Discontinue
 * have their edit buttons as the primary action, so it is an outline there (ui.md:30, DS-B01). APPROVED has no primary action.
 */
export function recommendationPanelButtons(view: NewFlowUnitView, { canSubmit, canApprove, actAs = false, readStale = false, otherUnitAttempt = false }: RecommendationPanelPermissions): RecommendationPanelButton[] {
    const buttons: RecommendationPanelButton[] = [];
    const editable = view.stage === "DRAFT" || view.stage === "REVISION_REQUIRED";

    if (canSubmit && editable && !view.empty) {
        const variant = view.unit.kind === "RM_GROUP" ? "default" : "outline";
        buttons.push(withReason({ action: "submit", label: "Ajukan", variant }, firstBlockingReason(view, SUBMIT_BLOCKERS)));
    }
    if (canApprove && view.stage === "WAITING_APPROVAL") {
        buttons.push({ action: "reject", label: "Tolak", variant: "destructive" });
        buttons.push(withReason({ action: "approve", label: "Setujui", variant: "success" }, firstBlockingReason(view, APPROVE_BLOCKERS)));
    }
    if (canApprove && editable && view.empty) {
        buttons.push({ action: "confirm-empty", label: "Konfirmasi Kosong", variant: "outline" });
    }
    if (canSubmit && view.stage === "APPROVED") {
        buttons.push({ action: "revise", label: "Mulai Revisi", variant: "outline" });
    }
    // The first reason that applies stays: act-as, then an old read, then a request of another unit, then the blocker (DS-G05).
    return buttons.map((button) => {
        const reason = actAs && ACT_AS_DENIED.includes(button.action) ? ACT_AS_REASON
            : readStale ? STALE_READ_REASON
            : otherUnitAttempt ? OTHER_UNIT_ATTEMPT_REASON
            : button.reason;
        return reason === button.reason ? button : { ...button, reason };
    });
}

/** The PO category that a Recommendation unit of one RM group buys (the reverse of wo-signature BR20, ui.md:117). */
const PO_CATEGORY_BY_GROUP = { FFO: "FRAGRANCE", FP_IMPORT: "IMPORT", FP_LOCAL: "LOCAL" } as const;

/**
 * The search of the link "Total Pembelian": the period of the unit, and the category for FFO, FP_IMPORT, and FP_LOCAL.
 * TESTER, a Projection, and DISCONTINUE have no single category, so the tab applies its own choice (ui.md:32, :117).
 * The search holds no `status` or `scope`, so the link opens the default tab "Kebutuhan WO".
 */
export function totalPurchaseSearch(unit: RecommendationUnitRefDTO): { wo_month: number; wo_year: number; category?: "FRAGRANCE" | "IMPORT" | "LOCAL" } {
    const base = { wo_month: unit.month, wo_year: unit.year };
    if (unit.kind !== "RM_GROUP") return base;
    const category = unit.key in PO_CATEGORY_BY_GROUP ? PO_CATEGORY_BY_GROUP[unit.key as keyof typeof PO_CATEGORY_BY_GROUP] : undefined;
    return category ? { ...base, category } : base;
}
