import { describe, expect, it } from "vitest";
import { RequestPurchaseTrackingArrivalSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    arrivalFieldForApiPath,
    arrivalFormDefaults,
    arrivalFormFromAttempt,
    arrivalFormSchema,
    arrivalFormToRequest,
    splitArrivalDocuments,
    type ArrivalFormValues,
} from "@/features/purchase/tracking/tracking-arrival-form.schema";
import type { ArrivalDocument, ArrivalDocumentKind } from "@/features/qc/incoming/incoming-forms";
import { KEY, shipment } from "./fixtures";

const saved = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const chosen = (id: string, name = "sj.pdf") => ({ id, file: new File(["%PDF-1.7"], name, { type: "application/pdf" }) });
const document = (kind: ArrivalDocumentKind, id = "sel-1", name = "sj.pdf"): ArrivalDocument => ({ selection: chosen(id, name), kind });
const values = (overrides: Partial<ArrivalFormValues> = {}): ArrivalFormValues => ({
    arrived_on: "2026-11-21",
    destination_warehouse_slug: "gudang-rm-a",
    sj_number: "SJ-OASE-0001",
    sj_date: "2026-11-12",
    notes: "",
    item_destinations: {},
    documents: [document("SURAT_JALAN")],
    ...overrides,
});
const ARRIVAL_DOCUMENT_REQUIRED = "Lampirkan minimal 1 file Surat Jalan atau Packing List";

describe("arrival form defaults", () => {
    it("prefills the SJ number from the reference and the SJ date from the ship date", () => {
        expect(arrivalFormDefaults(saved({ reference: "SJ-OASE-0001" }), "2026-11-21")).toEqual({
            arrived_on: "2026-11-21",
            destination_warehouse_slug: "",
            sj_number: "SJ-OASE-0001",
            sj_date: "2026-11-12",
            notes: "",
            item_destinations: {},
            documents: [],
        });
    });

    it("AC5: leaves the SJ number and the SJ date empty when the shipment has neither a reference nor a ship date, and keeps arrived_on today", () => {
        const defaults = arrivalFormDefaults(saved({ reference: null, shipped_on: null, is_shipped: false }), "2026-11-21");
        expect(defaults.arrived_on).toBe("2026-11-21");
        expect(defaults.sj_number).toBe("");
        expect(defaults.sj_date).toBe("");
    });

    it("AC6: a known reference SJ-01 and ship date 2026-12-08 prefill the SJ number and the SJ date", () => {
        const defaults = arrivalFormDefaults(saved({ reference: "SJ-01", shipped_on: "2026-12-08T00:00:00.000Z" }), "2026-12-10");
        expect(defaults.sj_number).toBe("SJ-01");
        expect(defaults.sj_date).toBe("2026-12-08");
    });
});

describe("arrivalFormSchema", () => {
    it("accepts a complete form", () => {
        expect(arrivalFormSchema.safeParse(values()).success).toBe(true);
    });

    it("AC30: accepts a Kertas Tester row with an FG warehouse next to the RM destination", () => {
        expect(arrivalFormSchema.safeParse(values({ item_destinations: { "item-a": "gudang-fg-a" } })).success).toBe(true);
    });

    it("AC29: requires one destination warehouse and shows the Gudang tujuan message", () => {
        const result = arrivalFormSchema.safeParse(values({ destination_warehouse_slug: "" }));
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
            ["destination_warehouse_slug", "Gudang tujuan wajib dipilih"],
        ]);
    });

    it("requires the arrival date", () => {
        const result = arrivalFormSchema.safeParse(values({ arrived_on: "" }));
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["arrived_on"]);
    });

    it("AC5: accepts an empty SJ number and an empty SJ date (BR2)", () => {
        expect(arrivalFormSchema.safeParse(values({ sj_number: "  ", sj_date: "" })).success).toBe(true);
    });

    it("AC1: accepts one Packing List document and no Surat Jalan document", () => {
        expect(arrivalFormSchema.safeParse(values({ documents: [document("PACKING_LIST", "sel-pl", "pl.pdf")] })).success).toBe(true);
    });

    it("AC2: accepts one Surat Jalan document", () => {
        expect(arrivalFormSchema.safeParse(values({ documents: [document("SURAT_JALAN")] })).success).toBe(true);
    });

    it("AC3: refuses a form without any document with the Surat Jalan or Packing List message at documents", () => {
        const result = arrivalFormSchema.safeParse(values({ documents: [] }));
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([["documents", ARRIVAL_DOCUMENT_REQUIRED]]);
    });

    it("limits the documents to 5 files", () => {
        const six = [1, 2, 3, 4, 5, 6].map((n) => document("PACKING_LIST", `sel-${n}`, `${n}.pdf`));
        const result = arrivalFormSchema.safeParse(values({ documents: six }));
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["documents"]);
    });

    it("refuses a document kind that is not Surat Jalan or Packing List", () => {
        // reason: a wrong kind that the typed form never builds; the schema is the last guard.
        const result = arrivalFormSchema.safeParse(values({ documents: [{ selection: chosen("sel-x"), kind: "LAINNYA" as ArrivalDocumentKind }] }));
        expect(result.success).toBe(false);
    });

    it("refuses an entry that is not a chosen file", () => {
        // reason: a wrong shape that the typed form never builds; the schema is the last guard.
        const result = arrivalFormSchema.safeParse(values({ documents: [{ selection: { id: "sel-x", file: "sj.pdf" }, kind: "SURAT_JALAN" }] as unknown as ArrivalDocument[] }));
        expect(result.success).toBe(false);
    });

    it("limits the SJ number to 100 and the notes to 2000 characters", () => {
        const result = arrivalFormSchema.safeParse(values({ sj_number: "x".repeat(101), notes: "y".repeat(2001) }));
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(expect.arrayContaining(["sj_number", "notes"]));
    });
});

describe("arrivalFormToRequest", () => {
    it("AC30: builds the wire body without the key, sends the RM destination, and passes the shipment revision (AC18)", () => {
        const body = arrivalFormToRequest(values({ notes: "  Datang pagi  ", sj_number: " SJ-1 " }), 3);
        expect(body).toEqual({
            expected_revision: 3,
            arrived_on: "2026-11-21",
            destination_warehouse_slug: "gudang-rm-a",
            sj_number: "SJ-1",
            sj_date: "2026-11-12",
            notes: "Datang pagi",
        });
        expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, idempotency_key: KEY }).success).toBe(true);
    });

    it("AC30: sends items[] with the FG warehouse of a Kertas Tester row and keeps the RM destination", () => {
        const body = arrivalFormToRequest(values({ item_destinations: { "item-a": "gudang-fg-a" } }), 3);
        expect(body).toEqual({
            expected_revision: 3,
            arrived_on: "2026-11-21",
            destination_warehouse_slug: "gudang-rm-a",
            items: [{ po_item_slug: "item-a", destination_warehouse_slug: "gudang-fg-a" }],
            sj_number: "SJ-OASE-0001",
            sj_date: "2026-11-12",
        });
        expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, idempotency_key: KEY }).success).toBe(true);
    });

    it("AC30: a row that keeps the Gudang tujuan and a row left empty add no items entry", () => {
        expect(arrivalFormToRequest(values({ item_destinations: { "item-a": "gudang-rm-a", "item-b": "" } }), 3)).not.toHaveProperty("items");
    });

    it("leaves out empty notes", () => {
        expect(arrivalFormToRequest(values(), 1)).not.toHaveProperty("notes");
    });

    it("AC5: leaves the SJ number and the SJ date out of the wire body when they are empty", () => {
        const body = arrivalFormToRequest(values({ sj_number: "  ", sj_date: "" }), 1);
        expect(body).not.toHaveProperty("sj_number");
        expect(body).not.toHaveProperty("sj_date");
        expect(RequestPurchaseTrackingArrivalSchema.safeParse({ ...body, idempotency_key: KEY }).success).toBe(true);
    });

    it("keeps the chosen files out of the wire body (they travel as multipart parts)", () => {
        const body = arrivalFormToRequest(values({ documents: [document("PACKING_LIST", "sel-pl", "pl.pdf")] }), 1);
        expect(body).not.toHaveProperty("sj_files");
        expect(body).not.toHaveProperty("packing_list_files");
    });
});

describe("splitArrivalDocuments", () => {
    it("AC1: a Packing List document goes to packing_list_files only", () => {
        const pl = document("PACKING_LIST", "sel-pl", "pl.pdf");
        expect(splitArrivalDocuments([pl])).toEqual({ sj_files: [], packing_list_files: [pl.selection] });
    });

    it("AC2: a Surat Jalan document goes to sj_files only, in the order of the area", () => {
        const first = document("SURAT_JALAN", "sel-1", "a.pdf");
        const packing = document("PACKING_LIST", "sel-2", "b.pdf");
        const second = document("SURAT_JALAN", "sel-3", "c.pdf");
        expect(splitArrivalDocuments([first, packing, second])).toEqual({
            sj_files: [first.selection, second.selection],
            packing_list_files: [packing.selection],
        });
    });
});

describe("arrivalFieldForApiPath", () => {
    it("maps a wire path to its control and leaves unknown paths to the form message", () => {
        const documents: ArrivalDocument[] = [];
        expect(arrivalFieldForApiPath("destination_warehouse_slug", documents)).toBe("destination_warehouse_slug");
        expect(arrivalFieldForApiPath(["sj_number"], documents)).toBe("sj_number");
        expect(arrivalFieldForApiPath("expected_revision", documents)).toBeNull();
        expect(arrivalFieldForApiPath("payload.sj_files", documents)).toBeNull();
        expect(arrivalFieldForApiPath("items.0.quantity", documents)).toBeNull();
    });

    it("maps the arrival document path to the documents area", () => {
        expect(arrivalFieldForApiPath("documents", [])).toBe("documents");
        expect(arrivalFieldForApiPath(["documents"], [])).toBe("documents");
    });

    it("maps a file part to the document of its kind and index", () => {
        const documents = [document("PACKING_LIST", "sel-1"), document("SURAT_JALAN", "sel-2"), document("SURAT_JALAN", "sel-3")];
        expect(arrivalFieldForApiPath("sj_files.1", documents)).toBe("documents.2");
        expect(arrivalFieldForApiPath(["sj_files", 0], documents)).toBe("documents.1");
        expect(arrivalFieldForApiPath("packing_list_files.0", documents)).toBe("documents.0");
    });

    it("maps a file part without an index to the documents area", () => {
        expect(arrivalFieldForApiPath("sj_files", [document("SURAT_JALAN")])).toBe("documents");
    });

    it("AC31: maps a refused destination of item 1 to the row of that item", () => {
        expect(arrivalFieldForApiPath("items.1.destination_warehouse_slug", [], ["item-a", "item-b"])).toBe("item_destinations.item-b");
    });
});

describe("arrivalFormFromAttempt", () => {
    it("AC30: a restored attempt shows the FG warehouse of its Kertas Tester row", () => {
        const body = arrivalFormToRequest(values({ item_destinations: { "item-a": "gudang-fg-a" } }), 3);
        expect(arrivalFormFromAttempt(body, [], []).item_destinations).toEqual({ "item-a": "gudang-fg-a" });
    });
});
