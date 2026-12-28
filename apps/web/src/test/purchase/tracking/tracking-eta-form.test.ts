import { describe, test, expect } from "vitest";
import { RequestPurchaseTrackingPoEtaSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    ETA_DATE_REQUIRED_MESSAGE,
    ETA_REASON_REQUIRED_MESSAGE,
    ETA_UNCHANGED_MESSAGE,
    etaFieldForApiPath,
    etaFormDefaults,
    etaFormSchema,
    etaFormToRequest,
} from "@/features/purchase/tracking/tracking-eta-form.schema";

const issueOf = (result: ReturnType<ReturnType<typeof etaFormSchema>["safeParse"]>, field: string) =>
    result.success ? undefined : result.error.issues.find((issue) => issue.path[0] === field)?.message;

describe("Ubah ETA form schema (AC13)", () => {
    const schema = etaFormSchema({ requireReason: true, currentEta: "2027-01-10" });

    test("AC13: a changed ETA without a reason fails at the reason field", () => {
        const result = schema.safeParse({ eta_date: "2027-01-15", reason: "   " });
        expect(issueOf(result, "reason")).toBe(ETA_REASON_REQUIRED_MESSAGE);
    });

    test("a first ETA (no current ETA) needs no reason", () => {
        const first = etaFormSchema({ requireReason: false, currentEta: null });
        expect(first.safeParse({ eta_date: "2027-01-15", reason: "" }).success).toBe(true);
    });

    test("an ETA equal to the current one fails at the date field", () => {
        const result = schema.safeParse({ eta_date: "2027-01-10", reason: "Kendala produksi" });
        expect(issueOf(result, "eta_date")).toBe(ETA_UNCHANGED_MESSAGE);
    });

    test("an empty date fails at the date field with the required message (Q5)", () => {
        expect(issueOf(schema.safeParse({ eta_date: "", reason: "Kendala produksi" }), "eta_date")).toBe(ETA_DATE_REQUIRED_MESSAGE);
    });

    test("a reason over 500 characters fails at the reason field with the wire message", () => {
        expect(issueOf(schema.safeParse({ eta_date: "2027-01-15", reason: "x".repeat(501) }), "reason")).toBe("Alasan maksimal 500 karakter");
    });

    test("accepts a changed ETA with a reason", () => {
        expect(schema.safeParse({ eta_date: "2027-01-15", reason: "Kendala produksi" }).success).toBe(true);
    });
});

describe("Ubah ETA converter", () => {
    test("sends the trimmed reason and the saved version; the key is added by the hook", () => {
        const body = etaFormToRequest({ eta_date: "2027-01-15", reason: "  Kendala produksi " }, 2);
        expect(body).toEqual({ eta_date: "2027-01-15", expected_version: 2, reason: "Kendala produksi" });
        expect(RequestPurchaseTrackingPoEtaSchema.safeParse({ ...body, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(true);
    });

    test("omits the reason when it is empty (a first ETA)", () => {
        expect(etaFormToRequest({ eta_date: "2027-01-15", reason: " " }, 0)).toEqual({ eta_date: "2027-01-15", expected_version: 0 });
    });

    test("starts with an empty form", () => {
        expect(etaFormDefaults()).toEqual({ eta_date: "", reason: "" });
    });
});

describe("Ubah ETA 422 path mapping", () => {
    test("maps eta_date and reason to their fields and anything else to null", () => {
        expect(etaFieldForApiPath("reason")).toBe("reason");
        expect(etaFieldForApiPath(["eta_date"])).toBe("eta_date");
        expect(etaFieldForApiPath("expected_version")).toBeNull();
    });
});
