import { ResponseRecommendationUnitSchema, type RecommendationUnitDTO, type ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { MAKER_ID } from "./fixtures";
import { newFlowUnit, RM_UNIT } from "./unit-panel.fixtures";

// Unit reads for the print tests (T58, AC30): the three Recommendation prints read the unit and build their boxes from it.

export type NewFlowUnitRead = Extract<ResponseRecommendationUnitDTO, { flow: "RECOMMENDATION" }>;

const person = (name: string, url: string | null) => ({
    sign_off_id: MAKER_ID, signer_name: name, signer_email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    signature_url: url, signed_at: "2026-12-23T03:15:00.000Z",
});

function narrow(unit: ResponseRecommendationUnitDTO): NewFlowUnitRead {
    if (unit.flow !== "RECOMMENDATION") throw new Error("fixture is not a unit of the new flow");
    return unit;
}

export const MAKER_IMAGE = "https://files.example.com/maker.png";
export const APPROVER_IMAGE = "https://files.example.com/approver.png";

/** A DRAFT unit: no signature yet. */
export const draftUnitRead = (unit: RecommendationUnitDTO = RM_UNIT): NewFlowUnitRead => narrow(newFlowUnit({}, unit));

/** An APPROVED unit: the level-1 and the level-2 signature, both with an image. */
export const approvedUnitRead = (unit: RecommendationUnitDTO = RM_UNIT): NewFlowUnitRead => narrow(newFlowUnit({
    stage: "APPROVED", maker: person("Rina PPIC", MAKER_IMAGE), approver: { ...person("Budi Manager", APPROVER_IMAGE), is_empty_confirmation: false },
}, unit));

/** A WAITING_APPROVAL unit whose content changed after the maker signed: the read carries the blocker `SIGN_OFF_STALE` (BR7). */
export const staleUnitRead = (unit: RecommendationUnitDTO = RM_UNIT): NewFlowUnitRead => narrow(newFlowUnit({
    stage: "WAITING_APPROVAL", maker: person("Rina PPIC", MAKER_IMAGE),
    blockers: [{ cause: "SIGN_OFF_STALE", owners: ["PPIC"], action: "REJECT_THEN_RESUBMIT" }],
}, unit));

/** A CONFIRMED_EMPTY unit: no WO of quantity above 0, the empty confirmation is the level-2 box. */
export const confirmedEmptyUnitRead = (unit: RecommendationUnitDTO = RM_UNIT): NewFlowUnitRead => narrow(newFlowUnit({
    stage: "CONFIRMED_EMPTY", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 },
    approver: { ...person("Budi Manager", APPROVER_IMAGE), is_empty_confirmation: true },
}, unit));

/** A unit that finishes in the old flow (BR20): the print keeps the old sign-off read. */
export const legacyUnitRead = (unit: RecommendationUnitDTO = RM_UNIT): ResponseRecommendationUnitDTO => ResponseRecommendationUnitSchema.parse({
    flow: "LEGACY", stage: "DIAJUKAN", legacy_finished: false, unit, label: "Unit lama", empty: false, fingerprint: "a".repeat(64),
    lifecycle_id: null, totals: { work_order_count: 1, priority_count: 0, non_priority_count: 1 }, maker: null, approver: null, reject_note: null, blockers: [],
});
