import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { isSignOffStale, signOffErrorMessage } from "@/features/forecast/rm/sign-off/sign-off.errors";

const err = (status: number, code: string, message = "server text") => new ApiClientError(status, message, { success: false, code, message });

describe("sign-off error mapping", () => {
    it("maps the act-as refusal", () => {
        expect(signOffErrorMessage(err(403, "ACT_AS_BLOCKED"))).toBe("Tanda tangan tidak bisa dilakukan saat act-as");
    });

    it("maps a missing Work Order", () => {
        expect(signOffErrorMessage(err(422, "SIGN_OFF_NO_WORK_ORDER"))).toBe("Belum ada Work Order untuk ditandatangani");
    });

    it("keeps the backend message for other API errors", () => {
        expect(signOffErrorMessage(err(409, "SIGN_OFF_EXISTS", "Sudah ditandatangani"))).toBe("Sudah ditandatangani");
    });

    it("uses a fallback for an unknown error", () => {
        expect(signOffErrorMessage(new Error("internal detail"))).toBe("Gagal memproses tanda tangan");
    });

    it("detects the stale conflict by code", () => {
        expect(isSignOffStale(err(409, "SIGN_OFF_STALE"))).toBe(true);
        expect(isSignOffStale(err(409, "SIGN_OFF_EXISTS"))).toBe(false);
        expect(isSignOffStale(new Error("x"))).toBe(false);
    });
});

// T91 (BR27, FD05): a finished legacy unit answers 409 RECOMMENDATION_LEGACY_CLOSED to every old action.
describe("legacy closed mapping (T91)", () => {
    it("maps RECOMMENDATION_LEGACY_CLOSED to the text of ui.md, and not to the server text", () => {
        expect(signOffErrorMessage(err(409, "RECOMMENDATION_LEGACY_CLOSED", "server text"))).toBe("Unit lama sudah selesai. Tidak ada aksi lagi.");
    });

    it("keeps the text of today for a 409 with another code", () => {
        expect(signOffErrorMessage(err(409, "RECOMMENDATION_FLOW_UNIT", "Unit memakai alur baru"))).toBe("Unit memakai alur baru");
        expect(signOffErrorMessage(err(409, "RECOMMENDATION_LOCKED"))).toBe("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.");
    });
});

describe("workflow error mapping", () => {
    it("maps the workflow codes to the texts of ui.md", () => {
        expect(signOffErrorMessage(err(422, "RECOMMENDATION_NOT_ALL_APPROVED"))).toBe("Semua WO harus disetujui dulu");
        expect(signOffErrorMessage(err(409, "RECOMMENDATION_HAS_PO"))).toBe("Sudah ada PO untuk WO unit ini");
        expect(signOffErrorMessage(err(409, "RECOMMENDATION_LOCKED"))).toBe("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.");
        expect(signOffErrorMessage(err(422, "RECOMMENDATION_NOT_RELEASED"))).toBe("WO belum dirilis ke Purchase");
    });
});
