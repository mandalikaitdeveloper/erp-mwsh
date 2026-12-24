import { z } from "zod";
import {
    RECOMMENDATION_APPROVAL_ERROR_CODE,
    RECOMMENDATION_ONE_MONTH_MESSAGE,
    RecommendationHasOpenPoDetailsSchema,
    RecommendationSupplierMissingDetailsSchema,
    RecommendationWrongStageDetailsSchema,
    type RecommendationApprovalStageDTO,
    type RecommendationBlockingPoDTO,
    type RecommendationItemRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    RecommendationGroupingRequiredDetailsSchema,
    type RecommendationGroupingRequiredDetailsDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { RECOMMENDATION_ERROR_CODE, SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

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

/** 409 RECOMMENDATION_HAS_OPEN_PO: the POs that block a revise (BR15, AC21). */
export const recommendationBlockingPos = (error: unknown): RecommendationBlockingPoDTO[] | null =>
    details(error, [CODE.RECOMMENDATION_HAS_OPEN_PO], RecommendationHasOpenPoDetailsSchema)?.blocking_pos ?? null;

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

/** The Indonesian text of a failed Recommendation action (ui.md → Forms). */
export function recommendationErrorMessage(error: unknown, action: RecommendationErrorAction): string {
    if (!(error instanceof ApiClientError)) return "Gagal memproses Rekomendasi";
    const code = apiErrorCode(error);
    if (error.status === 413) return "Permintaan terlalu besar. Kurangi jumlah unit.";
    if (error.status === 429) return "Terlalu sering. Coba lagi sebentar.";
    if (code === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED) return "Fitur belum aktif.";
    if (code === CODE.RECOMMENDATION_BATCH_TOO_LARGE) return "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.";
    if (code === CODE.RECOMMENDATION_SUPPLIER_CHANGED) {
        return `Supplier berubah saat diproses. Muat ulang, lalu ${action === "submit" ? "ajukan" : "setujui"} lagi.`;
    }
    if (code === CODE.RECOMMENDATION_NOT_EMPTY) return "Unit ini punya WO dengan qty. Gunakan Setujui.";
    if (code === CODE.RECOMMENDATION_EMPTY) return "Unit ini tidak punya WO dengan qty. Gunakan Konfirmasi Kosong.";
    if (code === CODE.RECOMMENDATION_WRONG_STAGE) return "Status unit sudah berubah. Muat ulang data.";
    if (code === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE) return "Rekomendasi sudah berubah. Muat ulang data.";
    if (code === CODE.IDEMPOTENCY_CONFLICT) return "Permintaan bentrok dengan kiriman sebelumnya. Tutup dialog, lalu coba lagi.";
    if (code === ACT_AS_BLOCKED) return "Aksi ini tidak bisa dilakukan saat act-as";
    if (error.status === 400 && isOneMonthRefusal(error)) return "Pilih unit dalam satu bulan";
    return error.message || "Gagal memproses Rekomendasi";
}
