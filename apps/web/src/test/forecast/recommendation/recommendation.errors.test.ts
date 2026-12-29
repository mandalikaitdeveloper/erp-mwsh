import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    isRecommendationStale,
    recommendationErrorMessage,
    recommendationGroupingRequired,
    recommendationItemRows,
    recommendationWrongStage,
    workOrderLinkedMessage,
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

    it("reads the current stage and the item rows", () => {
        expect(recommendationWrongStage(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }))).toBe("APPROVED");
        expect(recommendationWrongStage(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "OPEN" }))).toBeNull();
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

describe("409 WORK_ORDER_LINKED_TO_PO (BR13, AC20)", () => {
    const linked = (numbers: string[]) => apiError(409, "WORK_ORDER_LINKED_TO_PO", { po_numbers: numbers });

    it("names the PO number and the two ways out", () => {
        expect(workOrderLinkedMessage(linked(["PO-0012"])))
            .toBe("WO terhubung ke PO PO-0012. Minta koreksi PO atau batalkan sisa PO terlebih dahulu");
        expect(recommendationErrorMessage(linked(["PO-0012"]), "priority"))
            .toBe("WO terhubung ke PO PO-0012. Minta koreksi PO atau batalkan sisa PO terlebih dahulu");
    });

    it("joins several PO numbers", () => {
        expect(workOrderLinkedMessage(linked(["PO-0012", "PO-0013"]))).toContain("PO PO-0012, PO-0013.");
    });

    it("answers null for another code, and keeps a text without a number when the details are bad", () => {
        expect(workOrderLinkedMessage(apiError(409, "SIGN_OFF_STALE"))).toBeNull();
        expect(workOrderLinkedMessage(new Error("offline"))).toBeNull();
        expect(workOrderLinkedMessage(apiError(409, "WORK_ORDER_LINKED_TO_PO", { po_numbers: [] })))
            .toBe("WO terhubung ke PO. Minta koreksi PO atau batalkan sisa PO terlebih dahulu");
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

    // S1-R1-F1: every documented code that these actions can answer (api.md → Errors) has its own text.
    it.each([
        [409, "RM_PERIOD_FINALIZED", "approve", "Periode sudah di-finalize. Buka periode (Unfinalize) dulu."],
        [409, "RECOMMENDATION_GROUPING_REQUIRED", "approve", "Pengelompokan belum dipilih. Pilih Gabung atau Pisah."],
        [409, "RECOMMENDATION_LEGACY_UNIT", "submit", "Unit ini memakai alur lama dan sudah selesai. Unit hanya dapat dibaca."],
        [422, "RECOMMENDATION_SUPPLIER_MISSING", "submit", "Supplier belum tersedia untuk sebagian item. Lengkapi supplier, lalu coba lagi."],
        [422, "RECOMMENDATION_RATE_MISSING", "approve", "Kurs belum tersedia. Perbarui kurs, lalu coba lagi."],
        [422, "RECOMMENDATION_EMPTY", "submit", "Unit ini tidak punya WO dengan qty. Gunakan Konfirmasi Kosong."],
        [409, "RECOMMENDATION_WRONG_STAGE", "reject", "Status unit sudah berubah. Muat ulang data."],
        [409, "SIGN_OFF_STALE", "approve", "Rekomendasi sudah berubah. Muat ulang data."],
        [409, "IDEMPOTENCY_CONFLICT", "confirm-empty", "Permintaan bentrok dengan kiriman sebelumnya. Tutup dialog, lalu coba lagi."],
        [409, "RECOMMENDATION_LOCK_SET_CHANGED", "priority", "Kelompok unit berubah saat diproses. Muat ulang data."],
        [409, "RECOMMENDATION_LOCKED", "priority", "Unit sedang terkunci. Tunggu keputusan Manager SC atau Mulai Revisi dulu."],
        [409, "STALE_RM_WORK_ORDER", "priority", "Data WO sudah berubah. Muat ulang data."],
        // T61 r1 (R2-R1-F11): the act-as text names its action (ui.md:169-170).
        [403, "ACT_AS_BLOCKED", "approve", "Setujui tidak bisa dilakukan saat act-as"],
        [403, "ACT_AS_BLOCKED", "submit", "Ajukan tidak bisa dilakukan saat act-as"],
        [403, "ACT_AS_BLOCKED", "reject", "Tolak tidak bisa dilakukan saat act-as"],
        [403, "ACT_AS_BLOCKED", "confirm-empty", "Konfirmasi Kosong tidak bisa dilakukan saat act-as"],
        [403, "FORBIDDEN", "reject", "Anda tidak punya akses"],
        // S1-R2-F4: the two general codes of api.md → Errors.
        [400, "VALIDATION_ERROR", "submit", "Data tidak valid. Periksa isian, lalu coba lagi."],
        [404, "NOT_FOUND", "submit", "Unit tidak ditemukan. Muat ulang data."],
    ] as const)("maps %s %s of %s to its own text, never the server message", (status, code, action, text) => {
        expect(recommendationErrorMessage(apiError(status, code), action)).toBe(text);
    });

    // T61 r1 (R2-R1-F11): the Alert names the current stage of the answer (ui.md:415).
    it("a wrong stage with its current stage names that stage", () => {
        expect(recommendationErrorMessage(apiError(409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }), "reject")).toBe("Tahap unit tidak cocok: Disetujui. Muat ulang data.");
    });

    it("keeps the server message only for another answer below 500", () => {
        expect(recommendationErrorMessage(apiError(409, "SOMETHING_NEW"), "revise")).toBe("server SOMETHING_NEW");
        expect(recommendationErrorMessage(apiError(404, "ROUTE_MISSING"), "submit")).toBe("server ROUTE_MISSING");
    });

    it("shows the generic text for a status of 500 or more, an empty message, or no answer", () => {
        expect(recommendationErrorMessage(apiError(500, "INTERNAL_ERROR"), "approve")).toBe("Gagal memproses Rekomendasi");
        expect(recommendationErrorMessage(apiError(502, "BAD_GATEWAY"), "approve")).toBe("Gagal memproses Rekomendasi");
        expect(recommendationErrorMessage(new ApiClientError(409, "  ", { code: "SOMETHING_NEW" }), "revise")).toBe("Gagal memproses Rekomendasi");
        expect(recommendationErrorMessage(new Error("offline"), "revise")).toBe("Gagal memproses Rekomendasi");
    });
});
