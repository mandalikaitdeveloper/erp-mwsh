import { describe, test, expect } from "vitest";
import { RequestPurchaseTrackingPoEtaDaysSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    ETA_DAYS_INVALID_MESSAGE,
    ETA_DAYS_REQUIRED_MESSAGE,
    ETA_REASON_REQUIRED_MESSAGE,
    ETA_UNCHANGED_MESSAGE,
    etaFieldForApiPath,
    etaFormDefaults,
    etaFormSchema,
    etaFormToRequest,
    etaPreviewDate,
} from "@/features/purchase/tracking/tracking-eta-form.schema";

const issueOf = (result: ReturnType<ReturnType<typeof etaFormSchema>["safeParse"]>, field: string) =>
    result.success ? undefined : result.error.issues.find((issue) => issue.path[0] === field)?.message;

describe("Ubah ETA form schema (shipment-eta-list BR7, BR8)", () => {
    const schema = etaFormSchema({ requireReason: true, currentDays: 95 });

    test("the field messages of ui.md", () => {
        expect(ETA_DAYS_REQUIRED_MESSAGE).toBe("Isi lead time dalam hari.");
        expect(ETA_DAYS_INVALID_MESSAGE).toBe("Lead time harus bilangan bulat 0–365 hari.");
        expect(ETA_UNCHANGED_MESSAGE).toBe("ETA sama dengan ETA PO saat ini");
    });

    test("an empty field gets the required message", () => {
        for (const value of ["", "  "]) expect(issueOf(schema.safeParse({ lead_time_days: value, reason: "Kendala" }), "lead_time_days")).toBe(ETA_DAYS_REQUIRED_MESSAGE);
    });

    test.each(["-1", "366", "12.5", "abc"])("AC15: %s fails at lead_time_days with the range message", (value) => {
        expect(issueOf(schema.safeParse({ lead_time_days: value, reason: "Kendala" }), "lead_time_days")).toBe(ETA_DAYS_INVALID_MESSAGE);
    });

    test.each(["0", "365"])("the bound %s is accepted", (value) => {
        expect(schema.safeParse({ lead_time_days: value, reason: "Kendala" }).success).toBe(true);
    });

    test("days equal to po_eta_lead_days fail at lead_time_days", () => {
        expect(issueOf(schema.safeParse({ lead_time_days: "95", reason: "Kendala" }), "lead_time_days")).toBe(ETA_UNCHANGED_MESSAGE);
    });

    test("a changed value without a reason fails at the reason field", () => {
        expect(issueOf(schema.safeParse({ lead_time_days: "96", reason: "   " }), "reason")).toBe(ETA_REASON_REQUIRED_MESSAGE);
    });

    test("AC14: a first ETA (no current days) needs no reason", () => {
        const first = etaFormSchema({ requireReason: false, currentDays: null });
        expect(first.safeParse({ lead_time_days: "60", reason: "" }).success).toBe(true);
    });

    test("a reason over 500 characters fails at the reason field with the wire message", () => {
        expect(issueOf(schema.safeParse({ lead_time_days: "96", reason: "x".repeat(501) }), "reason")).toBe("Alasan maksimal 500 karakter");
    });
});

describe("Ubah ETA converter", () => {
    test("AC13: sends integer days, the trimmed reason and the saved version; the key is added by the hook", () => {
        const body = etaFormToRequest({ lead_time_days: "95", reason: "  Kendala produksi " }, 2);
        expect(body).toEqual({ lead_time_days: 95, expected_version: 2, reason: "Kendala produksi" });
        expect(RequestPurchaseTrackingPoEtaDaysSchema.safeParse({ ...body, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(true);
    });

    test("omits the reason when it is empty (a first ETA)", () => {
        expect(etaFormToRequest({ lead_time_days: "60", reason: " " }, 0)).toEqual({ lead_time_days: 60, expected_version: 0 });
    });

    test("AC17: the field opens with po_eta_lead_days, and empty without a PO ETA", () => {
        expect(etaFormDefaults(95)).toEqual({ lead_time_days: "95", reason: "" });
        expect(etaFormDefaults(0)).toEqual({ lead_time_days: "0", reason: "" });
        expect(etaFormDefaults(null)).toEqual({ lead_time_days: "", reason: "" });
        expect(etaFormDefaults(undefined)).toEqual({ lead_time_days: "", reason: "" });
    });
});

describe("ETA PO baru preview", () => {
    const poDate = new Date("2026-04-21T00:00:00.000Z");

    test("AC13: the PO date plus 95 days is 25 July 2026", () => {
        expect(etaPreviewDate(poDate, "95")?.toISOString()).toBe("2026-07-25T00:00:00.000Z");
    });

    test("no preview for an empty, out of range, or not whole value", () => {
        for (const value of ["", "-1", "366", "12.5"]) expect(etaPreviewDate(poDate, value)).toBeNull();
    });
});

describe("Ubah ETA 422 path mapping", () => {
    test("maps lead_time_days and reason to their fields and anything else to null", () => {
        expect(etaFieldForApiPath("reason")).toBe("reason");
        expect(etaFieldForApiPath(["lead_time_days"])).toBe("lead_time_days");
        expect(etaFieldForApiPath("eta_date")).toBeNull();
        expect(etaFieldForApiPath("expected_version")).toBeNull();
    });
});
