import {
    RECOMMENDATION_BLOCKER_CAUSE,
    type RecommendationApprovalStageDTO,
    type RecommendationBlockerCauseDTO,
    type RecommendationBlockerDTO,
    type RecommendationBlockingPoDTO,
    type RecommendationItemRowCauseDTO,
    type RecommendationItemRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";

/**
 * The blocking strip of a unit (README BR24, ui.md → Blocking indicators). Pure rules: the read helpers load the facts, this
 * file turns them into `blockers[]`. Each blocker has its cause, its owners (at least one), and its action; the item rows
 * and the POs of a list cause or a PO cause go with it. All causes of the unit show, not only the first (P2-R4-F7).
 */

/** The causes that the approve would skip (api.md → GET units): a unit with one of them is not READY (BR8, AC43c). */
const NOT_READY_CAUSES: ReadonlySet<RecommendationBlockerCauseDTO> = new Set(["SIGN_OFF_STALE", "RM_PERIOD_FINALIZED", "SUPPLIER_MISSING", "RATE_MISSING"]);

/**
 * The item row cause of SUPPLIER_MISSING (BR5, AC5): none or two active preferred suppliers. One preferred supplier is no
 * cause. The partial unique index of `item_suppliers` allows one preferred row per item, so the second case is a guard of
 * the rule, not a state that data reaches today (plan ledger P2-R29-F2).
 */
export const itemRowCauseOf = (activePreferredSuppliers: number): RecommendationItemRowCauseDTO | null =>
    activePreferredSuppliers === 1 ? null : activePreferredSuppliers === 0 ? "NO_PREFERRED_SUPPLIER" : "MULTIPLE_PREFERRED_SUPPLIERS";

/** A PO that holds an allocation of the active APPROVER row of an APPROVED unit and is not CANCELLED. */
export type UnitPo = RecommendationBlockingPoDTO;

export type BlockerFacts = {
    /** Not a legacy unit: the unit uses the approval flow. */
    flow: "RECOMMENDATION" | "LEGACY";
    /** The stage of a new-flow unit; null for a legacy unit. */
    stage: RecommendationApprovalStageDTO | null;
    /** True when the unit has no WO above 0 (always false for a legacy unit). */
    empty: boolean;
    /** The fingerprint on the active MAKER row differs from the fingerprint of the content now. */
    stale: boolean;
    /** Set for a legacy unit. */
    legacyFinished: boolean | null;
    /** Items with quantity above 0 that have no preferred supplier or two, and items with a non-IDR line and no valid rate. */
    supplierRows: RecommendationItemRowDTO[];
    rateRows: RecommendationItemRowDTO[];
    /** A WO of the unit sits in a finalized period. */
    periodFinalized: boolean;
    /** The live POs of the active APPROVER row (APPROVED units only). */
    pos: UnitPo[];
};

const byItem = (left: RecommendationItemRowDTO, right: RecommendationItemRowDTO): number => left.sku.localeCompare(right.sku) || left.item_id.localeCompare(right.item_id);
const byPo = (left: UnitPo, right: UnitPo): number => left.po_slug.localeCompare(right.po_slug);

/** The blockers of one unit, in the order of `RECOMMENDATION_BLOCKER_CAUSE`. */
export const blockersOf = (facts: BlockerFacts): RecommendationBlockerDTO[] => {
    const blockers: RecommendationBlockerDTO[] = [];
    if (facts.flow === "LEGACY") {
        blockers.push(facts.legacyFinished
            ? { cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" }
            : { cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "FINISH_ON_CANDIDATES" });
        return blockers;
    }
    const stage = facts.stage;
    if (stage === "DRAFT" || stage === "REVISION_REQUIRED") {
        if (stage === "REVISION_REQUIRED") blockers.push({ cause: "REVISION_REQUIRED", owners: ["PPIC"], action: "EDIT_AND_RESUBMIT" });
        if (facts.empty) blockers.push({ cause: "EMPTY_CONFIRMATION_REQUIRED", owners: ["MANAGER_SC"], action: "CONFIRM_EMPTY" });
        else if (stage === "DRAFT") blockers.push({ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" });
    }
    if (stage === "WAITING_APPROVAL") {
        blockers.push({ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" });
        if (facts.stale) blockers.push({ cause: "SIGN_OFF_STALE", owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" });
        if (facts.periodFinalized) blockers.push({ cause: "RM_PERIOD_FINALIZED", owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" });
        if (facts.rateRows.length > 0) blockers.push({ cause: "RATE_MISSING", owners: ["ADMIN_KURS"], action: "REFRESH_RATE", rows: [...facts.rateRows].sort(byItem) });
    }
    if ((stage === "DRAFT" || stage === "WAITING_APPROVAL" || stage === "REVISION_REQUIRED") && facts.supplierRows.length > 0) {
        blockers.push({ cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER", rows: [...facts.supplierRows].sort(byItem) });
    }
    if (stage === "APPROVED" && facts.pos.length > 0) {
        // `facts.pos` holds one entry per PO line (C2-R2-F1). The causes that name a PO (created, draft, pending) list each PO once,
        // with the open quantity of its lines added; PO_OPEN_QTY keeps each line with its own quantity, because two lines of one PO
        // can have different units.
        const perPo = (list: readonly UnitPo[]): UnitPo[] => [...list.reduce((map, po) => {
            const known = map.get(po.po_slug);
            return map.set(po.po_slug, known ? { ...known, open_qty: known.open_qty + po.open_qty } : po);
        }, new Map<string, UnitPo>()).values()].sort(byPo);
        const withStatus = (status: UnitPo["status"]) => perPo(facts.pos.filter((po) => po.status === status));
        const running = facts.pos.filter((po) => po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL" && po.open_qty > 0);
        blockers.push({ cause: "DRAFT_PO_CREATED", owners: ["PURCHASE"], action: "VIEW_DRAFT_PO", pos: perPo(facts.pos) });
        if (withStatus("DRAFT").length > 0) blockers.push({ cause: "DRAFT_PO_OPEN", owners: ["PURCHASE"], action: "DELETE_DRAFT_WITH_REASON", pos: withStatus("DRAFT") });
        if (withStatus("PENDING_APPROVAL").length > 0) {
            blockers.push({ cause: "PO_PENDING_APPROVAL", owners: ["PURCHASE"], action: "REQUEST_CORRECTION_THEN_DELETE", pos: withStatus("PENDING_APPROVAL") });
        }
        if (running.length > 0) blockers.push({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: running });
    }
    const order = (blocker: RecommendationBlockerDTO): number => RECOMMENDATION_BLOCKER_CAUSE.indexOf(blocker.cause);
    return blockers.sort((left, right) => order(left) - order(right));
};

/** READY (api.md → GET units): a new-flow WAITING_APPROVAL unit with none of the causes that the approve would skip. */
export const isReady = (facts: Pick<BlockerFacts, "flow" | "stage">, blockers: readonly RecommendationBlockerDTO[]): boolean =>
    facts.flow === "RECOMMENDATION" && facts.stage === "WAITING_APPROVAL" && !blockers.some((blocker) => NOT_READY_CAUSES.has(blocker.cause));
