import type {
    RecommendationUnitDTO,
    ResponseRecommendationConfirmEmptyDTO,
    ResponseRecommendationRejectDTO,
    ResponseRecommendationReviseDTO,
    ResponseRecommendationSubmitDTO,
    ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationApproveDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import {
    ResponseRecommendationConfirmEmptySchema,
    ResponseRecommendationRejectSchema,
    ResponseRecommendationReviseSchema,
    ResponseRecommendationSubmitSchema,
    ResponseRecommendationUnitSchema,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ResponseRecommendationApproveSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";

export const UNIT: RecommendationUnitDTO = { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 };
export const UNIT_B: RecommendationUnitDTO = { kind: "DISCONTINUE", key: "DISCONTINUE", month: 3, year: 2027 };
export const FINGERPRINT = "a".repeat(64);
export const LIFECYCLE_ID = "0b9f4c2e-5d6a-4b7c-8d9e-0f1a2b3c4d5e";
export const MAKER_ID = "1c0a5d3f-6e7b-4c8d-9eaf-102b3c4d5e6f";
export const APPROVER_ID = "2d1b6e4a-7f8c-4d9e-afb0-213c4d5e6f70";

export const unitResponse: ResponseRecommendationUnitDTO = ResponseRecommendationUnitSchema.parse({
    flow: "RECOMMENDATION", stage: "DRAFT", legacy_finished: null, unit: UNIT, label: "FFO Maret 2027", empty: false, fingerprint: FINGERPRINT,
    lifecycle_id: LIFECYCLE_ID, totals: { work_order_count: 2, priority_count: 1, non_priority_count: 1 }, maker: null, approver: null,
    reject_note: null, blockers: [],
});

export const submitResponse: ResponseRecommendationSubmitDTO = ResponseRecommendationSubmitSchema.parse({
    unit: UNIT, stage: "WAITING_APPROVAL", maker_sign_off_id: MAKER_ID, replayed: false,
});
export const reviseResponse: ResponseRecommendationReviseDTO = ResponseRecommendationReviseSchema.parse({
    unit: UNIT, stage: "REVISION_REQUIRED", ended_sign_off_ids: [MAKER_ID, APPROVER_ID], reset_work_order_count: 2, replayed: false,
});
export const rejectResponse: ResponseRecommendationRejectDTO = ResponseRecommendationRejectSchema.parse({
    results: [{ unit: UNIT, label: "FFO Maret 2027", result: "REJECTED", cause: null }], rejected_count: 1, skipped_count: 0, replayed: false,
});
export const confirmEmptyResponse: ResponseRecommendationConfirmEmptyDTO = ResponseRecommendationConfirmEmptySchema.parse({
    results: [{ unit: UNIT_B, label: "Discontinue Maret 2027", result: "CONFIRMED_EMPTY", cause: null }], confirmed_empty_count: 1, skipped_count: 0, replayed: false,
});
export const approveResponse: ResponseRecommendationApproveDTO = ResponseRecommendationApproveSchema.parse({
    results: [{ unit: UNIT, label: "FFO Maret 2027", result: "APPROVED", cause: null, draft_pos: [{ po_slug: "po-ffo-1", po_category: "FRAGRANCE", supplier_name: "PT Wangi" }] }],
    approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: 0, replayed: false,
});

/** The stored first result as a resend of the same key answers it (ui.md:35): the same body with `replayed: true`. */
export const replayedOf = <T extends { replayed: boolean }>(response: T): T => ({ ...response, replayed: true });
