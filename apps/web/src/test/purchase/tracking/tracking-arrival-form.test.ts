import { describe, expect, it } from "vitest";
import { RequestPurchaseTrackingArrivalSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    arrivalFieldForApiPath,
    arrivalFormDefaults,
    arrivalFormSchema,
    arrivalFormToRequest,
    type ArrivalFormValues,
} from "@/features/purchase/tracking/tracking-arrival-form.schema";
import { KEY, shipment } from "./fixtures";

const saved = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const chosen = (id: string, name = "sj.pdf") => ({ id, file: new File(["%PDF-1.7"], name, { type: "application/pdf" }) });
const values = (overrides: Partial<ArrivalFormValues> = {}): ArrivalFormValues => ({
    arrived_on: "2026-11-21",
    qc_warehouse_slug: "qc-pusat",
    sj_number: "SJ-OASE-0001",
    sj_date: "2026-11-12",
    notes: "",
    sj_files: [chosen("sel-1")],
    packing_list_files: [],
    ...overrides,
});

describe("arrival form defaults", () => {
    it("prefills the SJ number from the reference and the SJ date from the ship date", () => {
        expect(arrivalFormDefaults(saved({ reference: "SJ-OASE-0001" }), "2026-11-21")).toEqual({
            arrived_on: "2026-11-21",
            qc_warehouse_slug: "",
            sj_number: "SJ-OASE-0001",
            sj_date: "2026-11-12",
            notes: "",
            sj_files: [],
            packing_list_files: [],
        });
    });

    it("falls back to the arrival date and an empty SJ number when the shipment has neither", () => {
        const defaults = arrivalFormDefaults(saved({ reference: null, shipped_on: null, is_shipped: false }), "2026-11-21");
        expect(defaults.sj_number).toBe("");
        expect(defaults.sj_date).toBe("2026-11-21");
    });
});

describe("arrivalFormSchema", () => {
    it("accepts a complete form", () => {
        expect(arrivalFormSchema.safeParse(values()).success).toBe(true);
    });

    it("requires the QC warehouse (AC3)", () => {
        const result = arrivalFormSchema.safeParse(values({ qc_warehouse_slug: "" }));
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("qc_warehouse_slug");
    });

    it("requires the arrival date, the SJ number and the SJ date", () => {
        const result = arrivalFormSchema.safeParse(values({ arrived_on: "", sj_number: "  ", sj_date: "" }));
        expect(result.error?.issues.map((issue) => issue.path.join(".")).sort()).toEqual(expect.arrayContaining(["arrived_on", "sj_date", "sj_number"]));
    });

    it("requires a Surat Jalan file and names the message of ui.md at the sj_files area (AC2)", () => {
        const result = arrivalFormSchema.safeParse(values({ sj_files: [] }));
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([["sj_files", "File Surat Jalan wajib diunggah"]]);
    });

    it("refuses a form with only a Packing List file (AC3)", () => {
        const result = arrivalFormSchema.safeParse(values({ sj_files: [], packing_list_files: [chosen("sel-pl", "pl.pdf")] }));
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["sj_files"]);
    });

    it("accepts a Packing List file next to the Surat Jalan file (AC5)", () => {
        expect(arrivalFormSchema.safeParse(values({ packing_list_files: [chosen("sel-pl", "pl.pdf")] })).success).toBe(true);
    });

    it("refuses an entry that is not a chosen file", () => {
        // reason: a wrong shape that the typed form never builds; the schema is the last guard.
        const result = arrivalFormSchema.safeParse({ ...values(), sj_files: [{ id: "sel-x", file: "sj.pdf" }] });
        expect(result.success).toBe(false);
    });

    it("limits the SJ number to 100 and the notes to 2000 characters", () => {
        const result = arrivalFormSchema.safeParse(values({ sj_number: "x".repeat(101), notes: "y".repeat(2001) }));
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(expect.arrayContaining(["sj_number", "notes"]));
    });
});

describe("arrivalFormToRequest", () => {
    it("builds the wire body without the key and passes the shipment revision (AC18)", () => {
        const body = arrivalFormToRequest(values({ notes: "  Datang pagi  ", sj_number: " SJ-1 " }), 3);
        expect(body).toEqual({
            expected_revision: 3,
            arrived_on: "2026-11-21",
            qc_warehouse_slug: "qc-pusat",
            sj_number: "SJ-1",
            sj_date: "2026-11-12",
            notes: "Datang pagi",
        });
        expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, idempotency_key: KEY }).success).toBe(true);
    });

    it("leaves out empty notes", () => {
        expect(arrivalFormToRequest(values(), 1)).not.toHaveProperty("notes");
    });

    it("keeps the chosen files out of the wire body (they travel as multipart parts)", () => {
        const body = arrivalFormToRequest(values({ packing_list_files: [chosen("sel-pl", "pl.pdf")] }), 1);
        expect(body).not.toHaveProperty("sj_files");
        expect(body).not.toHaveProperty("packing_list_files");
    });
});

describe("arrivalFieldForApiPath", () => {
    it("maps a wire path to its control and leaves unknown paths to the form message", () => {
        expect(arrivalFieldForApiPath("qc_warehouse_slug")).toBe("qc_warehouse_slug");
        expect(arrivalFieldForApiPath(["sj_number"])).toBe("sj_number");
        expect(arrivalFieldForApiPath("expected_revision")).toBeNull();
        expect(arrivalFieldForApiPath("sj_files")).toBe("sj_files");
        expect(arrivalFieldForApiPath(["sj_files", 1])).toBe("sj_files");
        expect(arrivalFieldForApiPath("packing_list_files.0")).toBe("packing_list_files");
        expect(arrivalFieldForApiPath("payload.sj_files")).toBeNull();
        expect(arrivalFieldForApiPath("items.0.quantity")).toBeNull();
    });
});
