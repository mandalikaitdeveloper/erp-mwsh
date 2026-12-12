import { describe, expect, it } from "vitest";
import {
    RequestPurchaseTrackingProductionSchema,
    RequestPurchaseTrackingShipmentCreateSchema,
    ResponsePurchaseTrackingItemSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import {
    productionFormDefaults,
    productionFormSchema,
    productionFieldForApiPath,
    productionFormToRequest,
    productionEstimatedFinish,
    shipmentFieldForApiPath,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
    shipmentEtaDate,
    shipmentEtaView,
    shipmentFormWithAttempt,
    shipmentItemShippableQty,
    splitShipmentDocuments,
    type ProductionFormValues,
    type ShipmentFormValues,
} from "@/features/purchase/tracking/tracking-form.schema";
import { formatDayText } from "@/features/purchase/tracking/tracking-format";
import { production, shipment, trackingItem } from "./fixtures";

const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const savedShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));

const productionValues = (overrides: Partial<ProductionFormValues> = {}): ProductionFormValues => ({
    stage: "IN_PRODUCTION",
    planned_start_date: "",
    production_days: "",
    actual_start_date: "",
    actual_finish_date: "",
    blocker_note: "",
    reason: "",
    ...overrides,
});

const shipmentValues = (overrides: Partial<ShipmentFormValues> = {}): ShipmentFormValues => ({
    transport_method: "SEA",
    transport_choice: "SEA",
    other_transport_method: "",
    reference: "",
    shipped_on: "",
    transit_days: "",
    items: [{ po_item_slug: "item-a", quantity: "" }],
    sj_number: "",
    sj_date: "",
    destination_warehouse_slug: "",
    item_destinations: {},
    documents: [],
    note: "",
    ...overrides,
});

const pdf = (name = "pl.pdf") => new File(["x"], name, { type: "application/pdf" });
const document = (id: string, kind: "SURAT_JALAN" | "PACKING_LIST" = "PACKING_LIST") => ({ selection: { id, file: pdf(`${id}.pdf`) }, kind });

describe("production form", () => {
    it("starts a first save at WAITING with empty dates", () => {
        expect(productionFormDefaults(null)).toEqual(productionValues({ stage: "WAITING" }));
    });

    it("fills the form from the saved production as date inputs (AC41)", () => {
        const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ blocker_note: "Menunggu bahan" }));
        expect(productionFormDefaults(saved)).toEqual({
            stage: "IN_PRODUCTION",
            planned_start_date: "2026-11-01",
            production_days: "",
            actual_start_date: "2026-11-02",
            actual_finish_date: "",
            blocker_note: "Menunggu bahan",
            reason: "",
        });
    });

    it("offers the same three stages for every category (AC21)", () => {
        for (const stage of ["WAITING", "IN_PRODUCTION", "READY_TO_SHIP"] as const) {
            expect(productionFormSchema({ requireReason: false }).safeParse(productionValues({ stage })).success).toBe(true);
        }
        expect(productionFormSchema({ requireReason: false }).safeParse(productionValues({ stage: "DONE" as never })).success).toBe(false);
    });

    it("converts empty dates and note to null so a saved value can be cleared", () => {
        expect(productionFormToRequest(productionValues({ blocker_note: "  Tunda  " }), 2)).toEqual({
            expected_revision: 2,
            stage: "IN_PRODUCTION",
            planned_start_date: null,
            production_days: null,
            actual_start_date: null,
            actual_finish_date: null,
            blocker_note: "Tunda",
        });
    });

    it("sends the reason only when the user typed one", () => {
        expect(productionFormToRequest(productionValues({ reason: " Koreksi tanggal " }), 3)).toMatchObject({ reason: "Koreksi tanggal" });
        expect(productionFormToRequest(productionValues(), 3)).not.toHaveProperty("reason");
    });

    it("uses expected revision 0 for the first save", () => {
        expect(productionFormToRequest(productionValues(), 0).expected_revision).toBe(0);
    });

    it("requires a reason on a completed PO and not on an active PO (AC29)", () => {
        const required = productionFormSchema({ requireReason: true }).safeParse(productionValues());
        expect(required.success).toBe(false);
        expect(required.error?.issues[0]).toMatchObject({ path: ["reason"], message: "Catatan koreksi wajib diisi" });
        expect(productionFormSchema({ requireReason: true }).safeParse(productionValues({ reason: "Salah input" })).success).toBe(true);
        expect(productionFormSchema({ requireReason: false }).safeParse(productionValues()).success).toBe(true);
    });

    it("rejects an invalid date and a finish date before its start date", () => {
        const bad = productionFormSchema({ requireReason: false }).safeParse(
            productionValues({ planned_start_date: "2026-02-31", actual_start_date: "2026-11-10", actual_finish_date: "2026-11-01" }),
        );
        expect(bad.success).toBe(false);
        const paths = bad.error?.issues.map((issue) => issue.path.join(".")) ?? [];
        expect(paths).toContain("planned_start_date");
        expect(paths).toContain("actual_finish_date");
    });

    it("limits the blocker note to 500 characters", () => {
        expect(productionFormSchema({ requireReason: false }).safeParse(productionValues({ blocker_note: "x".repeat(501) })).success).toBe(false);
    });

    describe("production days (BR17, AC21, AC22)", () => {
        const days = (value: string, start = "2027-03-05") =>
            productionFormSchema({ requireReason: false }).safeParse(productionValues({ planned_start_date: start, production_days: value }));

        it("accepts an empty value and the whole numbers 1 to 999", () => {
            for (const value of ["", "1", "31", "999"]) expect(days(value).success).toBe(true);
        });

        it.each(["0", "1000", "1.5", "-3", "abc", "1e2"])("refuses %s with the field message", (value) => {
            const result = days(value);
            expect(result.success).toBe(false);
            expect(result.error?.issues[0]).toMatchObject({ path: ["production_days"], message: "Isi bilangan bulat 1 sampai 999." });
        });

        it("needs a start date when days are filled", () => {
            const result = days("30", "");
            expect(result.success).toBe(false);
            expect(result.error?.issues[0]).toMatchObject({ path: ["production_days"], message: "Isi Mulai Produksi terlebih dahulu." });
        });

        it("fills the days from the saved production", () => {
            const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ production_days: 31 }));
            expect(productionFormDefaults(saved).production_days).toBe("31");
        });

        it("sends production_days as a number and never planned_finish_date", () => {
            const body = productionFormToRequest(productionValues({ planned_start_date: "2027-03-05", production_days: "30" }), 1);
            expect(body).toMatchObject({ planned_start_date: "2027-03-05", production_days: 30 });
            expect(body).not.toHaveProperty("planned_finish_date");
        });

        it("computes the estimated finish as start + days, and null when one is missing or invalid", () => {
            expect(productionEstimatedFinish("2027-03-05", "30")).toBe("2027-04-04");
            expect(productionEstimatedFinish("2027-03-05", "")).toBeNull();
            expect(productionEstimatedFinish("", "30")).toBeNull();
            expect(productionEstimatedFinish("2027-03-05", "0")).toBeNull();
        });

        it("formatDayText shows dd/MM/yyyy for a real calendar day and a dash otherwise", () => {
            expect(formatDayText("2027-04-04")).toBe("04/04/2027");
            for (const bad of ["2027-99-99", "2027-02-31", "", "abc", null]) expect(formatDayText(bad)).toBe("—");
        });

        it("maps a 422 at production_days to its field", () => {
            expect(productionFieldForApiPath(["production_days"])).toBe("production_days");
        });
    });
});

describe("shipment form defaults", () => {
    it("lists every PO item with an empty quantity for a new shipment", () => {
        const items = [item(), item({ slug: "item-b" })];
        expect(shipmentFormDefaults(null, items).items).toEqual([
            { po_item_slug: "item-a", quantity: "" },
            { po_item_slug: "item-b", quantity: "" },
        ]);
    });

    it("fills a saved shipment and keeps the transit days empty when the carrier gave none (AC33)", () => {
        const saved = savedShipment({ eta_date: null, transit_days: null, missing_eta: true });
        const values = shipmentFormDefaults(saved, [item(), item({ slug: "item-b" })]);
        expect(values).toMatchObject({ transport_method: "SEA", reference: "BL-001", shipped_on: "2026-11-12", transit_days: "" });
        expect(values).not.toHaveProperty("eta_date");
        expect(values).not.toHaveProperty("arrived_on");
        expect(values).toMatchObject({ note: "", sj_number: "", sj_date: "", destination_warehouse_slug: "", item_destinations: {}, documents: [] });
        expect(values.items).toEqual([
            { po_item_slug: "item-a", quantity: "40" },
            { po_item_slug: "item-b", quantity: "" },
        ]);
    });

    it("maps a saved method outside the preset list to Lainnya", () => {
        expect(shipmentFormDefaults(savedShipment({ transport_method: "Ekspedisi khusus" }), [item()])).toMatchObject({
            transport_choice: "OTHER",
            other_transport_method: "Ekspedisi khusus",
        });
    });

    it("matches a saved transport code to its preset choice", () => {
        expect(shipmentFormDefaults(savedShipment({ transport_method: " sea " }), [item()])).toMatchObject({
            transport_choice: "SEA",
            other_transport_method: "",
        });
    });
});

describe("shipment form validation", () => {
    const schema = shipmentFormSchema({ requireNote: false });
    const valid = shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "5" }] });

    it("accepts one item with a quantity", () => {
        expect(schema.safeParse(valid).success).toBe(true);
    });

    it("needs a transport method (AC42)", () => {
        const result = schema.safeParse({ ...valid, transport_method: "  " });
        expect(result.error?.issues[0]).toMatchObject({ path: ["transport_method"] });
    });

    it("accepts a preset method and converts it to the stored label", () => {
        const values = shipmentValues({ transport_choice: "SEA", transport_method: "SEA", items: [{ po_item_slug: "item-a", quantity: "5" }] });
        expect(schema.safeParse(values).success).toBe(true);
        expect(shipmentFormToCreateRequest(values).transport_method).toBe("Laut (SEA)");
    });

    it("requires text for Lainnya and converts the custom value", () => {
        const missing = schema.safeParse(shipmentValues({ transport_choice: "OTHER", other_transport_method: "" }));
        expect(missing.error?.issues[0]).toMatchObject({ path: ["other_transport_method"] });
        const values = shipmentValues({ transport_choice: "OTHER", other_transport_method: "Ekspedisi khusus" });
        expect(shipmentFormToCreateRequest(values).transport_method).toBe("Ekspedisi khusus");
    });

    it("needs at least one item quantity", () => {
        expect(schema.safeParse(shipmentValues()).success).toBe(false);
    });

    it("rejects zero, negative, text and three-decimal quantities, and accepts a decimal comma", () => {
        for (const quantity of ["0", "-1", "abc", "1.234"]) {
            expect(schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity }] })).success, quantity).toBe(false);
        }
        expect(schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "2,5" }] })).success).toBe(true);
    });

    it("accepts explicit decimals with up to two fractional digits", () => {
        for (const quantity of ["5", "10", "2.5", "2,5", "0.25", "0,05", "1000000", " 7 "]) {
            expect(schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity }] })).success, quantity).toBe(true);
        }
    });

    it("rejects hex, exponent, signed, thousands and spaced notation instead of converting it", () => {
        for (const quantity of ["0x10", "1e3", "1E3", "+5", "1.000", "1,000", "1.000,50", "1 000", ".5", "5.", "Infinity", "٣"]) {
            const result = schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity }] }));
            expect(result.success, quantity).toBe(false);
            expect(result.error?.issues[0]?.path, quantity).toEqual(["items", 0, "quantity"]);
        }
    });

    it("explains an ambiguous format in Indonesian", () => {
        const result = schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "1.000" }] }));
        expect(result.error?.issues[0]?.message).toBe("Format kuantitas tidak valid. Tulis angka dengan titik atau koma desimal, maksimal 2 digit.");
    });

    it("applies the shared allocation rules: blank and duplicate slugs and more than 100 items", () => {
        const blank = schema.safeParse(shipmentValues({ items: [{ po_item_slug: "  ", quantity: "5" }] }));
        expect(blank.success).toBe(false);
        // A slug has no control, so its problem lands on the list.
        expect(blank.error?.issues[0]?.path).toEqual(["items"]);

        const duplicate = schema.safeParse(shipmentValues({ items: [{ po_item_slug: "a", quantity: "5" }, { po_item_slug: "a", quantity: "6" }] }));
        expect(duplicate.success).toBe(false);
        expect(duplicate.error?.issues[0]).toMatchObject({ path: ["items"], message: "Item PO tidak boleh duplikat dalam satu pengiriman" });

        const many = Array.from({ length: 101 }, (_unused, index) => ({ po_item_slug: `item-${index}`, quantity: "1" }));
        const tooMany = schema.safeParse(shipmentValues({ items: many }));
        expect(tooMany.success).toBe(false);
        expect(tooMany.error?.issues[0]).toMatchObject({ path: ["items"], message: "Maksimal 100 item" });
        expect(schema.safeParse(shipmentValues({ items: many.slice(0, 100) })).success).toBe(true);
    });

    it("counts only populated rows toward the item limit", () => {
        const rows = Array.from({ length: 150 }, (_unused, index) => ({ po_item_slug: `item-${index}`, quantity: index < 3 ? "1" : "" }));
        expect(schema.safeParse(shipmentValues({ items: rows })).success).toBe(true);
    });

    it("holds no arrival date: it comes only from Tandai Tiba (Q3)", () => {
        expect(shipmentFormToCreateRequest({ ...valid, arrived_on: "2026-11-01" } as ShipmentFormValues)).not.toHaveProperty("arrived_on");
    });

    it("requires a note on a completed PO (correction)", () => {
        const required = shipmentFormSchema({ requireNote: true });
        expect(required.safeParse(valid).error?.issues[0]).toMatchObject({ path: ["note"] });
        expect(required.safeParse({ ...valid, note: "Koreksi jumlah" }).success).toBe(true);
    });
});

describe("shipment form documents rule (BR1, BR3)", () => {
    const schema = shipmentFormSchema({ requireNote: false });
    const base = shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "5" }] });

    it("keeps the ship date and destination optional without a document (AC1)", () => {
        expect(schema.safeParse(base).success).toBe(true);
    });

    it("refuses a new document without Tanggal Kirim, with a field error on shipped_on (AC3)", () => {
        const result = schema.safeParse({ ...base, destination_warehouse_slug: "gudang-rm", documents: [document("a")] });
        expect(result.success).toBe(false);
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["shipped_on"], message: "Tanggal Kirim wajib diisi jika ada dokumen" })]);
    });

    it("refuses a new document without a destination warehouse", () => {
        const result = schema.safeParse({ ...base, shipped_on: "2026-12-12", documents: [document("a")] });
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["destination_warehouse_slug"], message: "Gudang tujuan wajib dipilih jika ada dokumen" })]);
    });

    it("accepts a document with the ship date and the destination (AC2)", () => {
        expect(schema.safeParse({ ...base, shipped_on: "2026-12-12", destination_warehouse_slug: "gudang-rm", documents: [document("a")] }).success).toBe(true);
    });

    it("counts a stored document: the date and the destination stay required", () => {
        const withStored = shipmentFormSchema({ requireNote: false, storedDocumentCount: 1 });
        const result = withStored.safeParse(base);
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["shipped_on", "destination_warehouse_slug"]);
    });

    it("holds at most 5 documents, stored and new together", () => {
        const values = { ...base, shipped_on: "2026-12-12", destination_warehouse_slug: "gudang-rm" };
        const five = Array.from({ length: 5 }, (_unused, index) => document(`d${index}`));
        expect(schema.safeParse({ ...values, documents: five }).success).toBe(true);
        expect(schema.safeParse({ ...values, documents: [...five, document("d5")] }).error?.issues[0]).toMatchObject({ path: ["documents"] });
        const withStored = shipmentFormSchema({ requireNote: false, storedDocumentCount: 2 });
        expect(withStored.safeParse({ ...values, documents: five.slice(0, 3) }).success).toBe(true);
        expect(withStored.safeParse({ ...values, documents: five.slice(0, 4) }).error?.issues[0]).toMatchObject({ path: ["documents"] });
    });

    it("checks the SJ number and the SJ date against the shared fields", () => {
        const result = schema.safeParse({ ...base, sj_number: "x".repeat(101), sj_date: "2026-02-31" });
        expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(["sj_number", "sj_date"]);
        expect(schema.safeParse({ ...base, sj_number: " SJ-01 ", sj_date: "2026-12-12" }).success).toBe(true);
    });

    it("splits the documents into the two multipart parts by kind, in order", () => {
        const documents = [document("a", "SURAT_JALAN"), document("b"), document("c", "SURAT_JALAN")];
        const { sj_files, packing_list_files } = splitShipmentDocuments(documents);
        expect(sj_files.map((entry) => entry.id)).toEqual(["a", "c"]);
        expect(packing_list_files.map((entry) => entry.id)).toEqual(["b"]);
    });
});

describe("shipment note rule (BR12)", () => {
    const original = savedShipment({ shipped_on: "2026-12-12T00:00:00.000Z", eta_date: "2026-12-20T00:00:00.000Z", transit_days: 8 });
    const same = shipmentFormDefaults(original, [item()]);
    const schemaFor = (saved: typeof original | null) => shipmentFormSchema({ requireNote: false, saved });

    it("refuses changed transit days without a note, with a field error on note (AC15)", () => {
        const result = schemaFor(original).safeParse({ ...same, transit_days: "15" });
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["note"] })]);
    });

    it("accepts changed transit days with a note (AC16)", () => {
        expect(schemaFor(original).safeParse({ ...same, transit_days: "15", note: "Kapal ditunda supplier" }).success).toBe(true);
    });

    it("requires the note for a changed or cleared ship date", () => {
        expect(schemaFor(original).safeParse({ ...same, shipped_on: "2026-12-13" }).error?.issues[0]).toMatchObject({ path: ["note"] });
        expect(schemaFor(original).safeParse({ ...same, shipped_on: "", transit_days: "" }).error?.issues[0]).toMatchObject({ path: ["note"] });
    });

    it("needs no note when the date was empty before, when nothing changed, or for a new shipment", () => {
        const noEta = savedShipment({ eta_date: null, transit_days: null, shipped_on: "2026-12-12T00:00:00.000Z" });
        const values = shipmentFormDefaults(noEta, [item()]);
        expect(schemaFor(noEta).safeParse({ ...values, transit_days: "15" }).success).toBe(true);
        expect(schemaFor(original).safeParse(same).success).toBe(true);
        expect(schemaFor(null).safeParse({ ...same, transit_days: "15" }).success).toBe(true);
    });
});

describe("shipment transit days (BR26, AC30, AC31, AC43)", () => {
    const schema = shipmentFormSchema({ requireNote: false });
    const base = shipmentFormDefaults(null, [item()]);
    const filled = { ...base, items: [{ po_item_slug: "item-a", quantity: "5" }], shipped_on: "2026-03-01" };
    const issueOf = (values: ShipmentFormValues) => schema.safeParse(values).error?.issues.map((entry) => ({ path: entry.path, message: entry.message }));

    it("refuses -1, 366, a decimal, and text with the field message of ui.md", () => {
        for (const days of ["-1", "366", "1.5", "abc"]) {
            expect(issueOf({ ...filled, transit_days: days })).toEqual([{ path: ["transit_days"], message: "Isi bilangan bulat 0 sampai 365." }]);
        }
    });

    it("accepts the bounds 0 and 365 and an empty value", () => {
        for (const days of ["0", "365", "35", ""]) expect(schema.safeParse({ ...filled, transit_days: days }).success).toBe(true);
    });

    it("refuses days without a ship date at transit_days", () => {
        expect(issueOf({ ...filled, shipped_on: "", transit_days: "35" })).toEqual([{ path: ["transit_days"], message: "Isi Tanggal Kirim terlebih dahulu." }]);
    });

    it("computes the ETA as ship date + days and never sends eta_date (AC30)", () => {
        expect(shipmentEtaDate("2027-03-01", "35")).toBe("2027-04-05");
        expect(shipmentEtaDate("2027-03-01", "0")).toBe("2027-03-01");
        expect(shipmentEtaDate("2027-03-01", "")).toBe("");
        expect(shipmentEtaDate("", "35")).toBe("");
        expect(shipmentEtaDate("2027-03-01", "366")).toBe("");
        const body = shipmentFormToCreateRequest({ ...filled, shipped_on: "2027-03-01", transit_days: "35" });
        expect(body).toMatchObject({ shipped_on: "2027-03-01", transit_days: 35 });
        expect(body).not.toHaveProperty("eta_date");
    });

    it("sends transit_days 0, and leaves an empty value out", () => {
        expect(shipmentFormToCreateRequest({ ...filled, transit_days: "0" })).toMatchObject({ transit_days: 0 });
        expect(shipmentFormToCreateRequest({ ...filled, transit_days: "" })).not.toHaveProperty("transit_days");
    });

    it("keeps the stored ETA of a legacy shipment (transit days null) and marks it as old data (AC32)", () => {
        const legacy = savedShipment({ transit_days: null, shipped_on: "2027-01-01T00:00:00.000Z", eta_date: "2027-01-11T00:00:00.000Z" });
        const values = shipmentFormDefaults(legacy, [item()]);
        expect(values.transit_days).toBe("");
        expect(shipmentEtaView(values, legacy)).toEqual({ date: "2027-01-11", legacy: true });
        expect(shipmentEtaView({ ...values, transit_days: "10" }, legacy)).toEqual({ date: "2027-01-11", legacy: false });
        expect(shipmentEtaView({ ...values, shipped_on: "2027-01-02" }, legacy)).toEqual({ date: "", legacy: false });
        // A legacy shipment that is saved untouched sends nothing for the ETA.
        expect(shipmentFormToUpdateRequest(values, legacy)).toBeNull();
    });
});

describe("shipment create request", () => {
    it("sends filled fields and quantities only, and leaves an unknown ETA out (AC33, AC42)", () => {
        const body = shipmentFormToCreateRequest(
            shipmentValues({
                reference: " BL-9 ",
                shipped_on: "2026-11-12",
                items: [{ po_item_slug: "item-a", quantity: "2,5" }, { po_item_slug: "item-b", quantity: "" }],
            }),
        );
        expect(body).toEqual({
            transport_method: "Laut (SEA)",
            reference: "BL-9",
            shipped_on: "2026-11-12",
            items: [{ po_item_slug: "item-a", quantity: 2.5 }],
        });
        expect(body).not.toHaveProperty("eta_date");
        expect(body).not.toHaveProperty("reason");
        expect(body).not.toHaveProperty("note");
        expect(body).not.toHaveProperty("destination_warehouse_slug");
    });

    it("sends the note, the SJ data, the destination, and a different item destination (AC2)", () => {
        const body = shipmentFormToCreateRequest(
            shipmentValues({
                shipped_on: "2026-12-12",
                note: " Kapal ditunda ",
                sj_number: " SJ-01 ",
                sj_date: "2026-12-12",
                destination_warehouse_slug: "gudang-rm",
                item_destinations: { "item-a": "gudang-fg", "item-b": "gudang-rm" },
                items: [{ po_item_slug: "item-a", quantity: "60" }, { po_item_slug: "item-b", quantity: "5" }],
            }),
        );
        expect(body).toEqual({
            transport_method: "Laut (SEA)",
            shipped_on: "2026-12-12",
            note: "Kapal ditunda",
            sj_number: "SJ-01",
            sj_date: "2026-12-12",
            destination_warehouse_slug: "gudang-rm",
            items: [
                { po_item_slug: "item-a", quantity: 60, destination_warehouse_slug: "gudang-fg" },
                { po_item_slug: "item-b", quantity: 5 },
            ],
        });
    });

    it("keeps a ready-stock shipment without production data (AC22)", () => {
        const body = shipmentFormToCreateRequest(shipmentValues({ shipped_on: "2026-11-12", items: [{ po_item_slug: "item-a", quantity: "10" }] }));
        expect(body.shipped_on).toBe("2026-11-12");
    });

    it("never sends the old over-shipment reason", () => {
        expect(shipmentFormToCreateRequest(shipmentValues({ note: "Lebih", items: [{ po_item_slug: "item-a", quantity: "1" }] }))).not.toHaveProperty("reason");
    });
});

describe("shipment update request", () => {
    const original = savedShipment();
    const same = shipmentFormDefaults(original, [item()]);

    it("returns null when nothing changed", () => {
        expect(shipmentFormToUpdateRequest(same, original)).toBeNull();
    });

    it("sends only the changed transit days with the expected revision (AC19, AC32)", () => {
        expect(shipmentFormToUpdateRequest({ ...same, transit_days: "19" }, original)).toEqual({ expected_revision: 1, transit_days: 19 });
    });

    it("sends the days with a changed ship date, so the server computes the ETA again", () => {
        expect(shipmentFormToUpdateRequest({ ...same, shipped_on: "2026-11-14" }, original)).toEqual({ expected_revision: 1, shipped_on: "2026-11-14", transit_days: 13 });
    });

    it("sends a null to clear the days and the ship date together", () => {
        expect(shipmentFormToUpdateRequest({ ...same, shipped_on: "", transit_days: "" }, original)).toEqual({
            expected_revision: 1, shipped_on: null, transit_days: null,
        });
    });

    it("keeps a saved transport code unchanged when another field changes", () => {
        const saved = savedShipment({ transport_method: "SEA" });
        const values = shipmentFormDefaults(saved, [item()]);
        expect(values.transport_choice).toBe("SEA");
        expect(shipmentFormToUpdateRequest({ ...values, transit_days: "19" }, saved)).toEqual({ expected_revision: 1, transit_days: 19 });
    });

    it("sends the preset label when the transport choice changes", () => {
        const saved = savedShipment({ transport_method: "SEA" });
        const values = shipmentFormDefaults(saved, [item()]);
        expect(shipmentFormToUpdateRequest({ ...values, transport_choice: "AIR" }, saved)).toMatchObject({ transport_method: "Udara (AIR)" });
    });

    it("never sends an arrival date, and sends a null to clear an optional field", () => {
        expect(shipmentFormToUpdateRequest({ ...same, arrived_on: "2026-11-24", reference: "" } as ShipmentFormValues, original)).toEqual({
            expected_revision: 1,
            reference: null,
        });
    });

    it("replaces the whole allocation set when a quantity changes", () => {
        const body = shipmentFormToUpdateRequest(
            { ...same, items: [{ po_item_slug: "item-a", quantity: "30" }, { po_item_slug: "item-b", quantity: "5" }] },
            original,
        );
        expect(body).toEqual({
            expected_revision: 1,
            items: [{ po_item_slug: "item-a", quantity: 30 }, { po_item_slug: "item-b", quantity: 5 }],
        });
    });

    it("adds the typed note to a changed request", () => {
        expect(shipmentFormToUpdateRequest({ ...same, transit_days: "19", note: " Kapal ditunda " }, original)).toEqual({
            expected_revision: 1,
            transit_days: 19,
            note: "Kapal ditunda",
        });
    });

    it("sends a note alone as a change: the note stays editable after the receive (BR6)", () => {
        expect(shipmentFormToUpdateRequest({ ...same, note: "Barang sudah di gudang" }, original)).toEqual({ expected_revision: 1, note: "Barang sudah di gudang" });
    });

    it("sends the changed SJ data and destination, and a null to clear the SJ data", () => {
        const saved = savedShipment({ sj_number: "SJ-01", sj_date: "2026-12-12T00:00:00.000Z", destination: { slug: "gudang-rm", name: "Gudang RM" } });
        const values = shipmentFormDefaults(saved, [item()]);
        expect(values).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-12", destination_warehouse_slug: "gudang-rm" });
        expect(shipmentFormToUpdateRequest(values, saved)).toBeNull();
        expect(shipmentFormToUpdateRequest({ ...values, sj_number: "", sj_date: "" }, saved)).toEqual({ expected_revision: 1, sj_number: null, sj_date: null });
        expect(shipmentFormToUpdateRequest({ ...values, sj_number: "SJ-02", destination_warehouse_slug: "gudang-rm-2" }, saved)).toEqual({
            expected_revision: 1,
            sj_number: "SJ-02",
            destination_warehouse_slug: "gudang-rm-2",
        });
    });

    it("sends the items with a changed item destination", () => {
        const saved = savedShipment({
            items: [{ po_item_slug: "item-a", rm_code: "RM-A", rm_name: "Bahan A", unit: "KG", quantity: 40, destination: { slug: "gudang-fg", name: "Gudang FG", kind: "FG" } }],
        });
        const values = shipmentFormDefaults(saved, [item()]);
        expect(values.item_destinations).toEqual({ "item-a": "gudang-fg" });
        expect(shipmentFormToUpdateRequest(values, saved)).toBeNull();
        expect(shipmentFormToUpdateRequest({ ...values, item_destinations: {} }, saved)).toEqual({
            expected_revision: 1,
            items: [{ po_item_slug: "item-a", quantity: 40 }],
        });
    });

    it("keeps the files out of the wire body: they go in their own parts", () => {
        const body = shipmentFormToUpdateRequest({ ...same, transit_days: "19", documents: [document("a")] }, original);
        expect(body).not.toHaveProperty("documents");
    });

    it("makes new files alone a valid save: the body repeats the destination so the shared schema sees a change (AC2)", () => {
        const values = { ...same, destination_warehouse_slug: "gudang-rm", documents: [document("a")] };
        expect(shipmentFormToUpdateRequest(values, original)).toMatchObject({ expected_revision: 1, destination_warehouse_slug: "gudang-rm" });
        expect(shipmentFormToUpdateRequest({ ...same, documents: [] }, original)).toBeNull();
    });
});

describe("shipment form restored from a pending attempt", () => {
    const items = [item(), item({ slug: "item-b", rm: { slug: "rm-b", code: "RM-B", name: "Bahan B", uom: "KG" } })];

    it("puts the pending create body on the empty defaults", () => {
        const values = shipmentFormWithAttempt(shipmentFormDefaults(null, items), {
            transport_method: "Udara (AIR)",
            reference: "AWB-999",
            shipped_on: "2026-11-01",
            transit_days: 30,
            items: [{ po_item_slug: "item-b", quantity: 10 }],
        });
        expect(values).toMatchObject({ transport_choice: "AIR", other_transport_method: "", reference: "AWB-999", transit_days: "30", shipped_on: "2026-11-01" });
        expect(values.items).toEqual([{ po_item_slug: "item-a", quantity: "" }, { po_item_slug: "item-b", quantity: "10" }]);
        expect(shipmentFormToCreateRequest(values)).toEqual({
            transport_method: "Udara (AIR)", reference: "AWB-999", shipped_on: "2026-11-01", transit_days: 30, items: [{ po_item_slug: "item-b", quantity: 10 }],
        });
    });

    it("keeps the saved values for fields the pending update did not change", () => {
        const saved = savedShipment({ reference: "BL-001" });
        const values = shipmentFormWithAttempt(shipmentFormDefaults(saved, items), {
            expected_revision: saved.revision,
            transit_days: null,
            note: "Koreksi jadwal",
        });
        expect(values.reference).toBe("BL-001");
        expect(values.transit_days).toBe("");
        expect(values.note).toBe("Koreksi jadwal");
        expect(values.items).toEqual(shipmentFormDefaults(saved, items).items);
    });

    it("restores the SJ data, the destinations, and the chosen files of the pending attempt", () => {
        const files = { sj_files: [{ id: "f1", file: pdf("sj.pdf") }], packing_list_files: [{ id: "f2", file: pdf("pl.pdf") }] };
        const values = shipmentFormWithAttempt(
            shipmentFormDefaults(null, items),
            {
                transport_method: "Laut (SEA)",
                shipped_on: "2026-12-12",
                sj_number: "SJ-01",
                sj_date: "2026-12-12",
                destination_warehouse_slug: "gudang-rm",
                note: "Catatan",
                items: [{ po_item_slug: "item-a", quantity: 10, destination_warehouse_slug: "gudang-fg" }],
            },
            files,
        );
        expect(values).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-12", destination_warehouse_slug: "gudang-rm", note: "Catatan", item_destinations: { "item-a": "gudang-fg" } });
        expect(values.documents.map((entry) => [entry.selection.id, entry.kind])).toEqual([["f1", "SURAT_JALAN"], ["f2", "PACKING_LIST"]]);
    });

    it("shows a transport method outside the options as Lainnya", () => {
        const values = shipmentFormWithAttempt(shipmentFormDefaults(null, items), { transport_method: "Kurir lokal", items: [{ po_item_slug: "item-a", quantity: 1 }] });
        expect(values).toMatchObject({ transport_choice: "OTHER", other_transport_method: "Kurir lokal" });
    });
});

describe("API error path mapping", () => {
    const rows = [
        { po_item_slug: "item-a", quantity: "" },
        { po_item_slug: "item-b", quantity: "7" },
        { po_item_slug: "item-c", quantity: "3" },
    ];
    const submitted = ["item-b", "item-c"];

    it("maps an item error through the submitted slugs, not the position in the form", () => {
        expect(shipmentFieldForApiPath(["items", 0, "quantity"], submitted, rows)).toBe("items.1.quantity");
        expect(shipmentFieldForApiPath("items.1.quantity", submitted, rows)).toBe("items.2.quantity");
    });

    it("shows an error on a slug at the quantity of its row", () => {
        expect(shipmentFieldForApiPath(["items", 1, "po_item_slug"], submitted, rows)).toBe("items.2.quantity");
    });

    it("maps a whole-list error and known fields to visible controls", () => {
        expect(shipmentFieldForApiPath(["items"], submitted, rows)).toBe("items");
        for (const field of ["reference", "shipped_on", "transit_days", "note", "sj_number", "sj_date", "destination_warehouse_slug"] as const) {
            expect(shipmentFieldForApiPath([field], submitted, rows)).toBe(field);
        }
        expect(shipmentFieldForApiPath(["transport_method"], submitted, rows, "SEA")).toBe("transport_choice");
        expect(shipmentFieldForApiPath(["transport_method"], submitted, rows, "OTHER")).toBe("other_transport_method");
        expect(shipmentFieldForApiPath(["arrived_on"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath(["eta_date"], submitted, rows)).toBeNull();
    });

    it("maps a file error to the document area, and an item destination to the row of its item", () => {
        expect(shipmentFieldForApiPath(["sj_files", 0], submitted, rows)).toBe("documents");
        expect(shipmentFieldForApiPath(["packing_list_files"], submitted, rows)).toBe("documents");
        expect(shipmentFieldForApiPath(["items", 1, "destination_warehouse_slug"], submitted, rows)).toBe("item_destinations.item-c");
        expect(shipmentFieldForApiPath(["items", 9, "destination_warehouse_slug"], submitted, rows)).toBeNull();
    });

    it("returns null for a path without a control so the caller shows a form message", () => {
        expect(shipmentFieldForApiPath(["expected_revision"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath(["idempotency_key"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath(["items", 9, "quantity"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath([], submitted, rows)).toBeNull();
    });

    it("maps production errors to their fields and the rest to null", () => {
        expect(productionFieldForApiPath(["planned_start_date"])).toBe("planned_start_date");
        expect(productionFieldForApiPath(["planned_finish_date"])).toBeNull();
        expect(productionFieldForApiPath("blocker_note")).toBe("blocker_note");
        expect(productionFieldForApiPath(["reason"])).toBe("reason");
        expect(productionFieldForApiPath(["expected_revision"])).toBeNull();
        expect(productionFieldForApiPath(["idempotency_key"])).toBeNull();
    });
});

describe("shipment item shippable quantity (BR31)", () => {
    it("uses the live shippable quantity for a new shipment", () => {
        expect(shipmentItemShippableQty(item({ shippable_qty: 12.5 }), null)).toBe(12.5);
    });

    it("adds this shipment's saved item quantity back when editing", () => {
        const saved = savedShipment({ items: [{ po_item_slug: "item-a", rm_code: null, rm_name: "A", unit: "KG", quantity: 7.5 }] });
        expect(shipmentItemShippableQty(item({ shippable_qty: 12.5 }), saved)).toBe(20);
    });

    it("does not add an arrived shipment's quantity back", () => {
        const saved = savedShipment({ arrived_on: "2026-11-18T00:00:00.000Z", items: [{ po_item_slug: "item-a", rm_code: null, rm_name: "A", unit: "KG", quantity: 7.5 }] });
        expect(shipmentItemShippableQty(item({ shippable_qty: 0 }), saved)).toBe(0);
    });

    it("adds back a planned shipment's quantity before arrival", () => {
        const saved = savedShipment({ shipped_on: null, is_shipped: false, items: [{ po_item_slug: "item-a", rm_code: null, rm_name: "A", unit: "KG", quantity: 7.5 }] });
        expect(shipmentItemShippableQty(item({ shippable_qty: 12.5 }), saved)).toBe(20);
    });

    it("does not add a saved quantity for another item", () => {
        const saved = savedShipment({ items: [{ po_item_slug: "item-b", rm_code: null, rm_name: "B", unit: "KG", quantity: 7.5 }] });
        expect(shipmentItemShippableQty(item({ shippable_qty: 12.5 }), saved)).toBe(12.5);
    });
});

describe("wire bounds come from @erp/shared (FF02)", () => {
    const overlongAround = (limit: number) => [limit, limit + 1].map((length) => "x".repeat(length));
    const limitOf = (wire: { safeParse: (value: unknown) => { success: boolean } }): number => {
        let length = 1;
        while (wire.safeParse("x".repeat(length)).success) length += 1;
        return length - 1;
    };
    const messages = (schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: Array<{ message: string; path: PropertyKey[] }> } } }, values: unknown, field: string) =>
        (schema.safeParse(values).error?.issues ?? []).filter((issue) => issue.path[0] === field).map((issue) => issue.message);

    it.each([
        ["blocker_note", RequestPurchaseTrackingProductionSchema.shape.blocker_note],
        ["reason", RequestPurchaseTrackingProductionSchema.shape.reason],
    ] as const)("production %s accepts exactly what the shared field accepts", (field, wire) => {
        const limit = limitOf(wire);
        const [atLimit, overLimit] = overlongAround(limit);
        const schema = productionFormSchema({ requireReason: false });
        expect(messages(schema, productionValues({ [field]: atLimit }), field)).toEqual([]);
        expect(messages(schema, productionValues({ [field]: overLimit }), field)).toEqual([wireMessage(wire, overLimit)]);
    });

    it("shipment reference accepts exactly what the shared field accepts", () => {
        const wire = RequestPurchaseTrackingShipmentCreateSchema.shape.reference;
        const [atLimit, overLimit] = overlongAround(limitOf(wire));
        const schema = shipmentFormSchema({ requireNote: false });
        expect(messages(schema, shipmentValues({ reference: atLimit }), "reference")).toEqual([]);
        expect(messages(schema, shipmentValues({ reference: overLimit }), "reference")).toEqual([wireMessage(wire, overLimit)]);
    });

    function wireMessage(wire: { safeParse: (value: unknown) => { error?: { issues: Array<{ message: string }> } } }, value: string): string {
        return wire.safeParse(value).error?.issues[0]?.message ?? "";
    }
});
