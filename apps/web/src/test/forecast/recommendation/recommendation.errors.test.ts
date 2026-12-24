import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    isRecommendationStale,
    recommendationBlockingPos,
    recommendationErrorMessage,
    recommendationGroupingRequired,
    recommendationItemRows,
    recommendationWrongStage,
} from "@/features/forecast/recommendation/recommendation.errors";

const apiError = (status: number, code: string, details?: unknown) =>
    new ApiClientError(status, `server ${code}`, { code, ...(details === undefined ? {} : { details }) });

describe("recommendation error details", () => {
    it("reads both PO counts of a grouping refusal", () => {
        expect(recommendationGroupingRequired(apiError(409, "RECOMMENDATION_GROUPING_REQUIRED", { merge_po_count: 2, separate_po_count: 3 })))
            .toEqual({ merge_po_count: 2, separate_po_count: 3 });
        expect(recommendationGroupingRequired(apiError(409, "RECOMMENDATION_GROUPING_REQUIRED", { merge_po_count: "2" }))).toBeNull();
        expect(recommendationGroupingRequired(apiError(409, "SIGN_OFF_STALE"))).toBeNull();
        expect(recommendationGroupingRequired(new Error("offline"))).toBeNull();
    });

    it("reads the current stage, the blocking POs, and the item rows", () => {
        expect(recommendationWrongStage(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }))).toBe("APPROVED");
        expect(recommendationWrongStage(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "OPEN" }))).toBeNull();
        const po = { po_slug: "po-1", po_number: null, supplier_name: "PT Wangi", status: "DRAFT", open_qty: 5 };
        expect(recommendationBlockingPos(apiError(409, "RECOMMENDATION_HAS_OPEN_PO", { blocking_pos: [po] }))).toEqual([po]);
        expect(recommendationBlockingPos(apiError(409, "SIGN_OFF_STALE", { blocking_pos: [po] }))).toBeNull();
        const row = { item_id: "4f3d8a6c-9b0e-4fb1-8c2d-435e6f708192", sku: "RM-1", name: "Lilac", cause: "NO_PREFERRED_SUPPLIER" };
        expect(recommendationItemRows(apiError(422, "RECOMMENDATION_SUPPLIER_MISSING", { rows: [row] }))).toEqual([row]);
        expect(recommendationItemRows(apiError(422, "RECOMMENDATION_RATE_MISSING", { rows: [{ ...row, cause: "RATE_MISSING" }] }))).toEqual([{ ...row, cause: "RATE_MISSING" }]);
        expect(recommendationItemRows(apiError(422, "VALIDATION_ERROR", { rows: [row] }))).toBeNull();
    });

    it("marks a stale sign-off and a wrong stage as stale", () => {
        expect(isRecommendationStale(apiError(409, "SIGN_OFF_STALE"))).toBe(true);
        expect(isRecommendationStale(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }))).toBe(true);
        expect(isRecommendationStale(apiError(409, "IDEMPOTENCY_CONFLICT"))).toBe(false);
    });
});

describe("recommendationErrorMessage", () => {
    it("gives the request error texts of ui.md → Forms", () => {
        expect(recommendationErrorMessage(apiError(413, "PAYLOAD_TOO_LARGE"), "approve")).toBe("Permintaan terlalu besar. Kurangi jumlah unit.");
        expect(recommendationErrorMessage(apiError(422, "RECOMMENDATION_BATCH_TOO_LARGE"), "approve")).toBe("Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.");
        expect(recommendationErrorMessage(apiError(429, "RATE_LIMIT_EXCEEDED"), "approve")).toBe("Terlalu sering. Coba lagi sebentar.");
        expect(recommendationErrorMessage(apiError(503, "RECOMMENDATION_NOT_RELEASED"), "reject")).toBe("Fitur belum aktif.");
        expect(recommendationErrorMessage(apiError(422, "RECOMMENDATION_NOT_EMPTY"), "confirm-empty")).toBe("Unit ini punya WO dengan qty. Gunakan Setujui.");
        expect(recommendationErrorMessage(apiError(400, "VALIDATION_ERROR", [{ path: "units", message: "Semua unit kosong harus dalam satu bulan" }]), "confirm-empty"))
            .toBe("Pilih unit dalam satu bulan");
    });

    it("words a supplier change by the action", () => {
        expect(recommendationErrorMessage(apiError(409, "RECOMMENDATION_SUPPLIER_CHANGED"), "submit")).toBe("Supplier berubah saat diproses. Muat ulang, lalu ajukan lagi.");
        expect(recommendationErrorMessage(apiError(409, "RECOMMENDATION_SUPPLIER_CHANGED"), "approve")).toBe("Supplier berubah saat diproses. Muat ulang, lalu setujui lagi.");
    });

    it("falls back to the server message, then to a generic text", () => {
        expect(recommendationErrorMessage(apiError(409, "SOMETHING_NEW"), "revise")).toBe("server SOMETHING_NEW");
        expect(recommendationErrorMessage(new Error("offline"), "revise")).toBe("Gagal memproses Rekomendasi");
    });
});
