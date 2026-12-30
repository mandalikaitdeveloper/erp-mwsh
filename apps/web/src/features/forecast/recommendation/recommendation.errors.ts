import { z } from "zod";
import {
    RECOMMENDATION_APPROVAL_ERROR_CODE,
    RECOMMENDATION_ONE_MONTH_MESSAGE,
    RecommendationSupplierMissingDetailsSchema,
    RecommendationWorkOrderLinkedDetailsSchema,
    RecommendationWrongStageDetailsSchema,
    type RecommendationApprovalStageDTO,
    type RecommendationItemRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    RecommendationGroupingRequiredDetailsSchema,
    type RecommendationGroupingRequiredDetailsDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { RECOMMENDATION_ERROR_CODE, SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";

const CODE = RECOMMENDATION_APPROVAL_ERROR_CODE;
// The backend refuses a signed action under act-as with this code (middleware/act-as.ts).
const ACT_AS_BLOCKED = "ACT_AS_BLOCKED";

export type RecommendationErrorAction = "submit" | "revise" | "reject" | "confirm-empty" | "approve" | "priority";

/** The `details` of an error body, parsed by its contract schema; null for another code or a bad shape (FT03). */
function details<Schema extends z.ZodType>(error: unknown, codes: readonly string[], schema: Schema): z.output<Schema> | null {
    if (!(error instanceof ApiClientError) || !codes.includes(apiErrorCode(error) ?? "")) return null;
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body)) return null;
    const parsed = schema.safeParse(body.details);
    return parsed.success ? parsed.data : null;
}

/** 409 RECOMMENDATION_GROUPING_REQUIRED: the dialog shows the choice with both PO counts. */
export const recommendationGroupingRequired = (error: unknown): RecommendationGroupingRequiredDetailsDTO | null =>
    details(error, [CODE.RECOMMENDATION_GROUPING_REQUIRED], RecommendationGroupingRequiredDetailsSchema);

/** 409 RECOMMENDATION_WRONG_STAGE: the current stage of the unit. */
export const recommendationWrongStage = (error: unknown): RecommendationApprovalStageDTO | null =>
    details(error, [CODE.RECOMMENDATION_WRONG_STAGE], RecommendationWrongStageDetailsSchema)?.current_stage ?? null;

/**
 * 409 WORK_ORDER_LINKED_TO_PO: the text of a WO edit that a PO locks (BR13, AC20, ui.md U15). It names the PO numbers
 * of the details; a bad shape keeps the text without a number. Null for any other answer.
 */
export function workOrderLinkedMessage(error: unknown): string | null {
    if (apiErrorCode(error) !== CODE.WORK_ORDER_LINKED_TO_PO) return null;
    const numbers = details(error, [CODE.WORK_ORDER_LINKED_TO_PO], RecommendationWorkOrderLinkedDetailsSchema)?.po_numbers;
    return `WO terhubung ke PO${numbers ? ` ${numbers.join(", ")}` : ""}. Minta koreksi PO atau batalkan sisa PO terlebih dahulu`;
}

/** 422 supplier or rate: the item rows that the blocking strip lists (AC5). */
export const recommendationItemRows = (error: unknown): RecommendationItemRowDTO[] | null =>
    details(error, [CODE.RECOMMENDATION_SUPPLIER_MISSING, CODE.RECOMMENDATION_RATE_MISSING], RecommendationSupplierMissingDetailsSchema)?.rows ?? null;

/** A stale sign-off or a wrong stage: the dialog shows an Alert with "Muat Ulang" (ui.md → Forms). */
export const isRecommendationStale = (error: unknown): boolean => {
    const code = apiErrorCode(error);
    return code === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE || code === CODE.RECOMMENDATION_WRONG_STAGE;
};

const isOneMonthRefusal = (error: ApiClientError): boolean => {
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return false;
    return body.details.some((detail: unknown) =>
        typeof detail === "object" && detail !== null && "message" in detail && detail.message === RECOMMENDATION_ONE_MONTH_MESSAGE);
};

// The Priority write is refused by these codes (api.md → Errors); they belong to no signed action.
const STALE_RM_WORK_ORDER = "STALE_RM_WORK_ORDER";
const RECOMMENDATION_LOCKED = "RECOMMENDATION_LOCKED";
// The approve in a finalized period answers this existing code (api.md → Errors, rm-work-order.shared.ts:77).
const RM_PERIOD_FINALIZED = "RM_PERIOD_FINALIZED";

// The general codes of api.md → Errors (rows 267 and 271). A 400 with the one-month detail keeps its own text below.
const VALIDATION_ERROR = "VALIDATION_ERROR";
const NOT_FOUND = "NOT_FOUND";

const GENERIC_MESSAGE = "Gagal memproses Rekomendasi";

/** The name of each action in a sentence about it ("Ajukan tidak bisa dilakukan saat act-as", ui.md:169-170). */
const ACTION_LABELS: Record<RecommendationErrorAction, string> = {
    submit: "Ajukan",
    revise: "Mulai Revisi",
    reject: "Tolak",
    "confirm-empty": "Konfirmasi Kosong",
    approve: "Setujui",
    priority: "Atur Priority",
};

/** The text of each documented code that the five signed actions and the Priority write can answer (api.md → Errors). */
function codeMessage(code: string | undefined, action: RecommendationErrorAction, error?: unknown): string | null {
    switch (code) {
        case RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED: return "Fitur belum aktif.";
        case CODE.RECOMMENDATION_BATCH_TOO_LARGE: return "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.";
        case CODE.RECOMMENDATION_SUPPLIER_CHANGED:
            return `Supplier berubah saat diproses. Muat ulang, lalu ${action === "submit" ? "ajukan" : "setujui"} lagi.`;
        case CODE.RECOMMENDATION_NOT_EMPTY: return "Unit ini punya WO dengan qty. Gunakan Setujui.";
        case CODE.RECOMMENDATION_EMPTY: return "Unit ini tidak punya WO dengan qty. Gunakan Konfirmasi Kosong.";
        case CODE.RECOMMENDATION_WRONG_STAGE: {
            const stage = error === undefined ? null : recommendationWrongStage(error);
            return stage === null ? "Status unit sudah berubah. Muat ulang data." : `Tahap unit tidak cocok: ${APPROVAL_STAGE_LABELS[stage]}. Muat ulang data.`;
        }
        case SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE: return "Rekomendasi sudah berubah. Muat ulang data.";
        case CODE.IDEMPOTENCY_CONFLICT: return "Permintaan bentrok dengan kiriman sebelumnya. Tutup dialog, lalu coba lagi.";
        case CODE.RECOMMENDATION_GROUPING_REQUIRED: return "Pengelompokan belum dipilih. Pilih Gabung atau Pisah.";
        case CODE.WORK_ORDER_LINKED_TO_PO: return error === undefined ? null : workOrderLinkedMessage(error);
        case CODE.RECOMMENDATION_LEGACY_UNIT: return "Unit ini memakai alur lama dan sudah selesai. Unit hanya dapat dibaca.";
        case CODE.RECOMMENDATION_SUPPLIER_MISSING: return "Supplier belum tersedia untuk sebagian item. Lengkapi supplier, lalu coba lagi.";
        case CODE.RECOMMENDATION_RATE_MISSING: return "Kurs belum tersedia. Perbarui kurs, lalu coba lagi.";
        case CODE.RECOMMENDATION_LOCK_SET_CHANGED: return "Kelompok unit berubah saat diproses. Muat ulang data.";
        case RM_PERIOD_FINALIZED: return "Periode sudah di-finalize. Buka periode (Unfinalize) dulu.";
        case RECOMMENDATION_LOCKED: return "Unit sedang terkunci. Tunggu keputusan Manager SC atau Mulai Revisi dulu.";
        case STALE_RM_WORK_ORDER: return "Data WO sudah berubah. Muat ulang data.";
        case ACT_AS_BLOCKED: return `${ACTION_LABELS[action]} tidak bisa dilakukan saat act-as`;
        case VALIDATION_ERROR: return "Data tidak valid. Periksa isian, lalu coba lagi.";
        case NOT_FOUND: return "Unit tidak ditemukan. Muat ulang data.";
        default: return null;
    }
}

/**
 * The Indonesian text of a failed Recommendation action (ui.md → Forms). A documented code has its own text. Another
 * answer below 500 keeps the server message (an AppError message is Indonesian, precedent `use.forecast.ts`); a status of
 * 500 or more, an empty message, or no answer shows the generic text.
 */
export function recommendationErrorMessage(error: unknown, action: RecommendationErrorAction): string {
    if (!(error instanceof ApiClientError)) return GENERIC_MESSAGE;
    if (error.status === 413) return "Permintaan terlalu besar. Kurangi jumlah unit.";
    if (error.status === 429) return "Terlalu sering. Coba lagi sebentar.";
    // The one-month refusal is a VALIDATION_ERROR too, so its own text comes before the code text.
    if (error.status === 400 && isOneMonthRefusal(error)) return "Pilih unit dalam satu bulan";
    const known = codeMessage(apiErrorCode(error), action, error);
    if (known !== null) return known;
    if (error.status === 403) return "Anda tidak punya akses";
    if (error.status >= 500) return GENERIC_MESSAGE;
    return error.message.trim() || GENERIC_MESSAGE;
}
