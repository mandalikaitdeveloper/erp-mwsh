import {
    ResponseRecommendationDraftPoListSchema,
    ResponseRecommendationHistoryListSchema,
    ResponseRecommendationUnitSchema,
    type RecommendationBlockerDTO,
    type RecommendationUnitDTO,
    type ResponseRecommendationDraftPoListDTO,
    type ResponseRecommendationHistoryListDTO,
    type ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { FINGERPRINT, LIFECYCLE_ID, MAKER_ID } from "./fixtures";

export const RM_UNIT: RecommendationUnitDTO = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 };
export const PRODEV_UNIT: RecommendationUnitDTO = { kind: "PRODEV", key: "3f2c8a10-1d2e-4f3a-8b4c-5d6e7f8a9b0c", month: 1, year: 2027 };
export const DISCONTINUE_UNIT: RecommendationUnitDTO = { kind: "DISCONTINUE", key: "DISCONTINUE", month: 1, year: 2027 };

export const ITEM_A = "4a1b2c3d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
export const ITEM_B = "5b2c3d4e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

const signer = (name: string) => ({
    sign_off_id: MAKER_ID, signer_name: name, signer_email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    signature_url: null, signed_at: "2026-12-23T03:15:00.000Z",
});

/** A unit read of the new flow (the DRAFT unit of `fixtures.ts` with the given fields). */
export function newFlowUnit(overrides: Record<string, unknown> = {}, unit: RecommendationUnitDTO = RM_UNIT): ResponseRecommendationUnitDTO {
    return ResponseRecommendationUnitSchema.parse({
        flow: "RECOMMENDATION", stage: "DRAFT", legacy_finished: null, unit, label: "FFO Januari 2027", empty: false,
        fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID, totals: { work_order_count: 8, priority_count: 3, non_priority_count: 5 },
        maker: null, approver: null, reject_note: null, blockers: [], ...overrides,
    });
}

export const withMaker = (name = "Rina PPIC") => ({ maker: signer(name) });
export const withApprover = (name = "Budi Manager", isEmpty = false) => ({ approver: { ...signer(name), is_empty_confirmation: isEmpty } });

/** A unit of the legacy flow (BR20). */
export function legacyUnit(legacyFinished: boolean, overrides: Record<string, unknown> = {}): ResponseRecommendationUnitDTO {
    return ResponseRecommendationUnitSchema.parse({
        flow: "LEGACY", stage: "DIAJUKAN", legacy_finished: legacyFinished, unit: RM_UNIT, label: "FFO Januari 2027", empty: false,
        fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID, totals: { work_order_count: 8, priority_count: 3, non_priority_count: 5 },
        maker: null, approver: null, reject_note: null, blockers: [], ...overrides,
    });
}

/** Typed as the DTO that the API tests of T27 parse (P4-R28-F1): a fixture that drifts from the contract fails to compile. */
export const blocker = (value: RecommendationBlockerDTO): RecommendationBlockerDTO => value;

export const draftPoPage = (rows: ResponseRecommendationDraftPoListDTO["items"], total = rows.length): ResponseRecommendationDraftPoListDTO =>
    ResponseRecommendationDraftPoListSchema.parse({ items: rows, total, page: 1, take: 20 });

export const draftPoRow = (overrides: Record<string, unknown> = {}): ResponseRecommendationDraftPoListDTO["items"][number] =>
    ({
        work_order_id: 101, item_id: ITEM_A, sku: "RM-001", name: "Bibit Melati", quantity: 40, work_order_priority: "PRIORITY",
        allocated_qty: 40, po_slug: "dpo-001", po_number: "PO-0012", po_category: "FRAGRANCE", supplier_name: "PT Wangi",
        po_status: "ORDERED", ...overrides,
    }) as ResponseRecommendationDraftPoListDTO["items"][number];

export const historyPage = (rows: Array<Record<string, unknown>>, total = rows.length): ResponseRecommendationHistoryListDTO =>
    ResponseRecommendationHistoryListSchema.parse({
        items: rows.map((row, index) => ({
            id: `h${index}`, event: "SUBMITTED", occurred_at: "2026-12-23T03:15:00.000Z", actor_email: "rina@example.com", actor_name: "Rina PPIC",
            sign_off_id: null, work_order_id: null, item: null, before: null, after: null, po_slug: null, po_number: null,
            supplier_name: null, note: null, unit_known: true, ...row,
        })),
        total, page: 1, take: 20,
    });
