import { describe, expect, it } from "vitest";
import {
    RequestPurchaseTrackingProductionSchema,
    RequestPurchaseTrackingShipmentCreateSchema,
    ResponsePurchaseTrackingBatchSchema,
    ResponsePurchaseTrackingItemSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import {
    canShipItem,
    shipmentSheetItems,
    productionFormDefaults,
    productionFormSchema,
    productionFieldForApiPath,
    productionFormToRequest,
    finishProductionRequest,
    batchFormDefaults,
    batchFormSchema,
    batchFormToCreateRequest,
    batchFormToUpdateRequest,
    finishBatchRequest,
    productionEstimatedFinish,
    productionStartDay,
    shipmentShipDay,
    shipmentTransitDaysAvailable,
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
import { batch as batchFixture, production, shipment, trackingItem } from "./fixtures";

const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const savedShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));

const productionValues = (overrides: Partial<ProductionFormValues> = {}): ProductionFormValues => ({
    production_days: "",
    blocker_note: "",
    reason: "",
    ...overrides,
});

const shipmentValues = (overrides: Partial<ShipmentFormValues> = {}): ShipmentFormValues => ({
    transport_method: "SEA",
    transport_choice: "SEA",
    other_transport_method: "",
    reference: "",
    transit_days: "",
    items: [{ po_item_slug: "item-a", quantity: "" }],
    sj_number: "",
    sj_date: "",
    // BR36: every save holds a document and a destination warehouse.
    destination_warehouse_slug: "gudang-rm",
    item_destinations: {},
    documents: [document("base")],
    note: "",
    ...overrides,
});

/** BR36: a form that is valid on the document and destination rules. */
const holdsDocument = <T extends { destination_warehouse_slug: string }>(values: T): T & { documents: ShipmentFormValues["documents"] } => ({
    ...values,
    documents: [document("held")],
    destination_warehouse_slug: values.destination_warehouse_slug || "gudang-rm",
});

const pdf = (name = "pl.pdf") => new File(["x"], name, { type: "application/pdf" });
const document = (id: string, kind: "SURAT_JALAN" | "PACKING_LIST" = "PACKING_LIST") => ({ selection: { id, file: pdf(`${id}.pdf`) }, kind });

describe("production form", () => {
    it("starts a first save with empty fields and no stage (IP-BR6)", () => {
        expect(productionFormDefaults(null)).toEqual(productionValues());
    });

    it("fills the form from the saved production, without a date (AC41, BR35)", () => {
        const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ blocker_note: "Menunggu bahan" }));
        expect(productionFormDefaults(saved)).toEqual({
            production_days: "",
            blocker_note: "Menunggu bahan",
            reason: "",
        });
    });

    it("IP-AC5: the form has no stage field, a stage in the input is dropped", () => {
        const parsed = productionFormSchema({ requireReason: false }).safeParse({ ...productionValues(), stage: "READY_TO_SHIP" });
        expect(parsed.success).toBe(true);
        expect(parsed.data).not.toHaveProperty("stage");
    });

    it("converts empty days and note to null so a saved value can be cleared", () => {
        expect(productionFormToRequest(productionValues({ blocker_note: "  Tunda  " }), 2)).toEqual({
            expected_revision: 2,
            stage: "WAITING",
            production_days: null,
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

    it("AC49, BR35: the form holds no date, and the request never sends one (strict wire schema: 422)", () => {
        const values = productionValues({ production_days: "30" });
        expect(Object.keys(values).filter((key) => key.endsWith("_date"))).toEqual([]);
        const body = productionFormToRequest(values, 2);
        for (const removed of ["planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date"]) expect(body).not.toHaveProperty(removed);
        expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...body, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(true);
    });

    it("AC51: finished goes on the wire only for Tandai Selesai (true) and Batalkan Selesai (false)", () => {
        expect(productionFormToRequest(productionValues(), 2, true)).toMatchObject({ finished: true });
        expect(productionFormToRequest(productionValues(), 2, false)).toMatchObject({ finished: false });
        expect(productionFormToRequest(productionValues(), 2)).not.toHaveProperty("finished");
    });

    describe("derived stage (IP-BR6, IP-AC13, IP-AC14)", () => {
        it("a plain save sends WAITING without days and IN_PRODUCTION with days", () => {
            expect(productionFormToRequest(productionValues({ production_days: "" }), 1).stage).toBe("WAITING");
            expect(productionFormToRequest(productionValues({ production_days: "10" }), 1).stage).toBe("IN_PRODUCTION");
            expect(productionFormToRequest(productionValues({ production_days: "10" }), 1)).not.toHaveProperty("finished");
        });

        it("Tandai Selesai sends READY_TO_SHIP and Batalkan Selesai sends IN_PRODUCTION", () => {
            expect(productionFormToRequest(productionValues(), 2, true)).toMatchObject({ stage: "READY_TO_SHIP", finished: true });
            expect(productionFormToRequest(productionValues(), 2, false)).toMatchObject({ stage: "IN_PRODUCTION", finished: false });
        });

        it("IP-AC14: a plain save of a finished item keeps READY_TO_SHIP, with days changed or cleared", () => {
            expect(productionFormToRequest(productionValues({ production_days: "10" }), 3, undefined, true)).toMatchObject({ stage: "READY_TO_SHIP" });
            expect(productionFormToRequest(productionValues({ production_days: "" }), 3, undefined, true)).toMatchObject({ stage: "READY_TO_SHIP", production_days: null });
            expect(productionFormToRequest(productionValues({ production_days: "10" }), 3, undefined, true)).not.toHaveProperty("finished");
        });
    });

    describe("inline status request (IP-BR2)", () => {
        it("Tandai Selesai sends the saved days, note, and revision with finished true", () => {
            const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ production_days: 7, blocker_note: "Menunggu bahan", revision: 4 }));
            expect(finishProductionRequest(saved, true)).toEqual({
                expected_revision: 4,
                stage: "READY_TO_SHIP",
                production_days: 7,
                blocker_note: "Menunggu bahan",
                finished: true,
            });
        });

        it("Batalkan Selesai sends finished false and IN_PRODUCTION", () => {
            const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ production_days: 7, actual_finish_date: "2026-11-10T00:00:00.000Z", stage: "READY_TO_SHIP", revision: 5 }));
            expect(finishProductionRequest(saved, false)).toMatchObject({ expected_revision: 5, stage: "IN_PRODUCTION", finished: false, production_days: 7, blocker_note: null });
        });

        it("sends no date and no reason, and passes the wire schema", () => {
            const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ production_days: 7 }));
            const body = finishProductionRequest(saved, true);
            expect(body).not.toHaveProperty("reason");
            expect(RequestPurchaseTrackingProductionSchema.safeParse({ ...body, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(true);
        });
    });

    it("the start of the dialog is the stored start, or today while the system has not set one", () => {
        const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ planned_start_date: "2027-03-05T00:00:00.000Z" }));
        expect(productionStartDay(saved, "2027-03-10")).toBe("2027-03-05");
        expect(productionStartDay(null, "2027-03-10")).toBe("2027-03-10");
        expect(productionEstimatedFinish(productionStartDay(null, "2027-03-10"), "30")).toBe("2027-04-09");
    });

    it("limits the blocker note to 500 characters", () => {
        expect(productionFormSchema({ requireReason: false }).safeParse(productionValues({ blocker_note: "x".repeat(501) })).success).toBe(false);
    });

    describe("production days (BR17, AC21, AC22)", () => {
        const days = (value: string) => productionFormSchema({ requireReason: false }).safeParse(productionValues({ production_days: value }));

        it("accepts an empty value and the whole numbers 1 to 999", () => {
            for (const value of ["", "1", "31", "999"]) expect(days(value).success).toBe(true);
        });

        it.each(["0", "1000", "1.5", "-3", "abc", "1e2"])("refuses %s with the field message", (value) => {
            const result = days(value);
            expect(result.success).toBe(false);
            expect(result.error?.issues[0]).toMatchObject({ path: ["production_days"], message: "Isi bilangan bulat 1 sampai 999." });
        });

        it("needs no start date from the user: the system sets it (BR35)", () => {
            expect(days("30").success).toBe(true);
        });

        it("fills the days from the saved production", () => {
            const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ production_days: 31 }));
            expect(productionFormDefaults(saved).production_days).toBe("31");
        });

        it("sends production_days as a number and never planned_finish_date", () => {
            const body = productionFormToRequest(productionValues({ production_days: "30" }), 1);
            expect(body).toMatchObject({ production_days: 30 });
            expect(body).not.toHaveProperty("planned_finish_date");
            expect(body).not.toHaveProperty("planned_start_date");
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
        expect(values).toMatchObject({ transport_method: "SEA", reference: "BL-001", transit_days: "" });
        expect(values).not.toHaveProperty("shipped_on");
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
    const base = shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "5" }], documents: [], destination_warehouse_slug: "" });

    it("AC54, BR36: a save without a document is refused at documents, with the message of ui.md", () => {
        const result = schema.safeParse({ ...base, destination_warehouse_slug: "gudang-rm" });
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["documents"], message: "Lampirkan minimal 1 dokumen untuk dikirim ke QC." })]);
    });

    it("BR36: the destination warehouse is required with or without a document", () => {
        const result = schema.safeParse(base);
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["documents", "destination_warehouse_slug"]);
    });

    it("needs no ship date for a document: the system sets it when the shipment is created (BR35)", () => {
        expect(schema.safeParse({ ...base, destination_warehouse_slug: "gudang-rm", documents: [document("a")] }).success).toBe(true);
    });

    it("refuses a new document without a destination warehouse", () => {
        const result = schema.safeParse({ ...base, documents: [document("a")] });
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["destination_warehouse_slug"], message: "Gudang tujuan wajib dipilih" })]);
    });

    it("AC55: a saved shipment without a stored document needs one at its next edit; a stored document counts", () => {
        expect(schema.safeParse({ ...base, destination_warehouse_slug: "gudang-rm" }).success).toBe(false);
        const withStored = shipmentFormSchema({ requireNote: false, storedDocumentCount: 1 });
        expect(withStored.safeParse({ ...base, destination_warehouse_slug: "gudang-rm" }).success).toBe(true);
    });

    it("accepts a document with the ship date and the destination (AC2)", () => {
        expect(schema.safeParse({ ...base, destination_warehouse_slug: "gudang-rm", documents: [document("a")] }).success).toBe(true);
    });

    it("addendum: after Terima Fisik BR36 no longer applies: a received legacy shipment without a document saves", () => {
        const received = shipmentFormSchema({ requireNote: false, received: true });
        expect(received.safeParse(base).success).toBe(true);
    });

    it("AC56, BR37: only finished items with shippable quantity open a shipment; stored items stay listed", () => {
        const finished = item({ slug: "item-f", production: production({ actual_finish_date: "2026-12-01T00:00:00.000Z" }), shippable_qty: 5000 });
        // The server holds back an unfinished quantity (PB-BR3), so its `shippable_qty` is 0 for an item with no finished batch.
        const unfinished = item({ slug: "item-a", production: production({ actual_finish_date: null }), shippable_qty: 0 });
        const noProduction = item({ slug: "item-c", production: null, shippable_qty: 0 });
        const none = item({ slug: "item-d", production: production({ actual_finish_date: "2026-12-01T00:00:00.000Z" }), shippable_qty: 0 });
        expect(canShipItem(finished)).toBe(true);
        expect(canShipItem(unfinished)).toBe(false);
        expect(canShipItem(noProduction)).toBe(false);
        expect(canShipItem(none)).toBe(false);
        expect(shipmentSheetItems([finished, unfinished, noProduction, none], null).map((entry) => entry.slug)).toEqual(["item-f"]);
        // BR37: the default saved shipment holds item-a: its stored quantity stays listed although production is not finished.
        expect(shipmentSheetItems([finished, unfinished, noProduction], savedShipment()).map((entry) => entry.slug)).toEqual(["item-f", "item-a"]);
    });

    it("AC58, BR38: Kirim opens a new shipment with that item at its shippable quantity and the others empty", () => {
        const finished = item({ production: production({ actual_finish_date: "2026-12-01T00:00:00.000Z" }), shippable_qty: 5000 });
        const other = item({ slug: "item-b", production: null, shippable_qty: 0 });
        expect(shipmentFormDefaults(null, [finished, other], finished.slug).items).toEqual([
            { po_item_slug: finished.slug, quantity: "5000" },
            { po_item_slug: "item-b", quantity: "" },
        ]);
        expect(shipmentFormDefaults(null, [finished, other], "item-b").items.map((entry) => entry.quantity)).toEqual(["", ""]);
        expect(shipmentFormDefaults(null, [finished, other]).items.map((entry) => entry.quantity)).toEqual(["", ""]);
    });

    it("the 422 paths of the destination and the documents map to their fields", () => {
        expect(shipmentFieldForApiPath(["documents"], [], [])).toBe("documents");
        expect(shipmentFieldForApiPath(["destination_warehouse_slug"], [], [])).toBe("destination_warehouse_slug");
    });

    it("counts a stored document: the destination stays required", () => {
        const withStored = shipmentFormSchema({ requireNote: false, storedDocumentCount: 1 });
        const result = withStored.safeParse(base);
        expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["destination_warehouse_slug"]);
    });

    it("holds at most 5 documents, stored and new together", () => {
        const values = { ...base, destination_warehouse_slug: "gudang-rm" };
        const five = Array.from({ length: 5 }, (_unused, index) => document(`d${index}`));
        expect(schema.safeParse({ ...values, documents: five }).success).toBe(true);
        expect(schema.safeParse({ ...values, documents: [...five, document("d5")] }).error?.issues[0]).toMatchObject({ path: ["documents"] });
        const withStored = shipmentFormSchema({ requireNote: false, storedDocumentCount: 2 });
        expect(withStored.safeParse({ ...values, documents: five.slice(0, 3) }).success).toBe(true);
        expect(withStored.safeParse({ ...values, documents: five.slice(0, 4) }).error?.issues[0]).toMatchObject({ path: ["documents"] });
    });

    it("checks the SJ number and the SJ date against the shared fields", () => {
        const result = schema.safeParse({ ...holdsDocument(base), sj_number: "x".repeat(101), sj_date: "2026-02-31" });
        expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(["sj_number", "sj_date"]);
        expect(schema.safeParse({ ...holdsDocument(base), sj_number: " SJ-01 ", sj_date: "2026-12-12" }).success).toBe(true);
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
    const same = holdsDocument(shipmentFormDefaults(original, [item()]));
    const schemaFor = (saved: typeof original | null) => shipmentFormSchema({ requireNote: false, saved });

    it("refuses changed transit days without a note, with a field error on note (AC15)", () => {
        const result = schemaFor(original).safeParse({ ...same, transit_days: "15" });
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["note"] })]);
    });

    it("accepts changed transit days with a note (AC16)", () => {
        expect(schemaFor(original).safeParse({ ...same, transit_days: "15", note: "Kapal ditunda supplier" }).success).toBe(true);
    });

    it("requires the note for cleared transit days (the ETA goes away)", () => {
        expect(schemaFor(original).safeParse({ ...same, transit_days: "" }).error?.issues[0]).toMatchObject({ path: ["note"] });
    });

    it("needs no note when the date was empty before, when nothing changed, or for a new shipment", () => {
        const noEta = savedShipment({ eta_date: null, transit_days: null, shipped_on: "2026-12-12T00:00:00.000Z" });
        const values = holdsDocument(shipmentFormDefaults(noEta, [item()]));
        expect(schemaFor(noEta).safeParse({ ...values, transit_days: "15" }).success).toBe(true);
        expect(schemaFor(original).safeParse(same).success).toBe(true);
        expect(schemaFor(null).safeParse({ ...same, transit_days: "15" }).success).toBe(true);
    });
});

describe("shipment transit days (BR26, AC30, AC31, AC43)", () => {
    const schema = shipmentFormSchema({ requireNote: false });
    const base = holdsDocument(shipmentFormDefaults(null, [item()]));
    const filled ={ ...base, items: [{ po_item_slug: "item-a", quantity: "5" }] };
    const issueOf = (values: ShipmentFormValues) => schema.safeParse(values).error?.issues.map((entry) => ({ path: entry.path, message: entry.message }));

    it("refuses -1, 366, a decimal, and text with the field message of ui.md", () => {
        for (const days of ["-1", "366", "1.5", "abc"]) {
            expect(issueOf({ ...filled, transit_days: days })).toEqual([{ path: ["transit_days"], message: "Isi bilangan bulat 0 sampai 365." }]);
        }
    });

    it("accepts the bounds 0 and 365 and an empty value", () => {
        for (const days of ["0", "365", "35", ""]) expect(schema.safeParse({ ...filled, transit_days: days }).success).toBe(true);
    });

    it("AC53: the ship date is the day of the creation, and the stored date of a saved shipment (BR35)", () => {
        expect(shipmentShipDay(null, "2027-03-01")).toBe("2027-03-01");
        expect(shipmentShipDay(savedShipment({ shipped_on: "2027-02-20T00:00:00.000Z" }), "2027-03-01")).toBe("2027-02-20");
        expect(shipmentShipDay(savedShipment({ shipped_on: null }), "2027-03-01")).toBe("");
    });

    it("AC53: a new shipment of 35 days created on 2027-03-01 shows the ETA 2027-04-05; a saved one keeps its ship date", () => {
        expect(shipmentEtaView({ transit_days: "35" }, null, "2027-03-01")).toEqual({ date: "2027-04-05", legacy: false });
        const saved = savedShipment({ shipped_on: "2027-03-01T00:00:00.000Z", eta_date: "2027-04-05T00:00:00.000Z", transit_days: 35 });
        // Editing the days later counts from the stored ship date, not from today.
        expect(shipmentEtaView({ transit_days: "40" }, saved, "2027-06-01")).toEqual({ date: "2027-04-10", legacy: false });
    });

    it("computes the ETA as ship date + days and never sends eta_date (AC30)", () => {
        expect(shipmentEtaDate("2027-03-01", "35")).toBe("2027-04-05");
        expect(shipmentEtaDate("2027-03-01", "0")).toBe("2027-03-01");
        expect(shipmentEtaDate("2027-03-01", "")).toBe("");
        expect(shipmentEtaDate("", "35")).toBe("");
        expect(shipmentEtaDate("2027-03-01", "366")).toBe("");
        const body = shipmentFormToCreateRequest({ ...filled, transit_days: "35" });
        expect(body).toMatchObject({ transit_days: 35 });
        // AC52, BR35: no date in the body: the strict wire schema refuses shipped_on and eta_date.
        expect(body).not.toHaveProperty("eta_date");
        expect(body).not.toHaveProperty("shipped_on");
        expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...body, idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(true);
        expect(RequestPurchaseTrackingShipmentCreateSchema.safeParse({ ...body, shipped_on: "2027-03-01", idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f" }).success).toBe(false);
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
        // A legacy shipment that is saved untouched sends nothing for the ETA.
        expect(shipmentFormToUpdateRequest(values, legacy)).toBeNull();
    });
});

describe("shipment create request", () => {
    it("sends filled fields and quantities only, and leaves an unknown ETA out (AC33, AC42)", () => {
        const body = shipmentFormToCreateRequest(
            shipmentValues({
                destination_warehouse_slug: "",
                reference: " BL-9 ",
                items: [{ po_item_slug: "item-a", quantity: "2,5" }, { po_item_slug: "item-b", quantity: "" }],
            }),
        );
        expect(body).toEqual({
            transport_method: "Laut (SEA)",
            reference: "BL-9",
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

    it("keeps a ready-stock shipment without production data (AC22), with no ship date in the body (BR35)", () => {
        const body = shipmentFormToCreateRequest(shipmentValues({ destination_warehouse_slug: "", items: [{ po_item_slug: "item-a", quantity: "10" }] }));
        expect(body).toEqual({ transport_method: "Laut (SEA)", items: [{ po_item_slug: "item-a", quantity: 10 }] });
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

    it("AC53: never sends a ship date on an update: it does not change after the save (BR35)", () => {
        const body = shipmentFormToUpdateRequest({ ...same, transit_days: "19", shipped_on: "2026-11-14" } as ShipmentFormValues, original);
        expect(body).toEqual({ expected_revision: 1, transit_days: 19 });
        expect(body).not.toHaveProperty("shipped_on");
    });

    it("S3-B review: a saved shipment without a ship date never sends transit_days, whatever the form holds", () => {
        const legacy = savedShipment({ shipped_on: null, eta_date: null, transit_days: null });
        expect(shipmentTransitDaysAvailable(legacy)).toBe(false);
        expect(shipmentTransitDaysAvailable(original)).toBe(true);
        expect(shipmentTransitDaysAvailable(null)).toBe(true);
        const values = { ...shipmentFormDefaults(legacy, [item()]), transit_days: "19", reference: "BL-7" };
        const body = shipmentFormToUpdateRequest(values, legacy);
        expect(body).toEqual({ expected_revision: 1, reference: "BL-7" });
        expect(body).not.toHaveProperty("transit_days");
    });

    it("sends a null to clear the days", () => {
        expect(shipmentFormToUpdateRequest({ ...same, transit_days: "" }, original)).toEqual({ expected_revision: 1, transit_days: null });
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
            transit_days: 30,
            items: [{ po_item_slug: "item-b", quantity: 10 }],
        });
        expect(values).toMatchObject({ transport_choice: "AIR", other_transport_method: "", reference: "AWB-999", transit_days: "30" });
        expect(values.items).toEqual([{ po_item_slug: "item-a", quantity: "" }, { po_item_slug: "item-b", quantity: "10" }]);
        expect(shipmentFormToCreateRequest(values)).toEqual({
            transport_method: "Udara (AIR)", reference: "AWB-999", transit_days: 30, items: [{ po_item_slug: "item-b", quantity: 10 }],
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
        for (const field of ["reference", "transit_days", "note", "sj_number", "sj_date", "destination_warehouse_slug"] as const) {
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
        expect(productionFieldForApiPath(["production_days"])).toBe("production_days");
        // BR35: a removed date has no control, so its 422 shows as a form message.
        for (const removed of ["planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date"]) expect(productionFieldForApiPath([removed])).toBeNull();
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

describe("production batch form (PB-BR1, PB-BR2, PB-BR9)", () => {
    const saved = () => ResponsePurchaseTrackingBatchSchema.parse(batchFixture({ production_days: 7, blocker_note: "Menunggu bahan", revision: 4 }));
    const values = (over: Partial<ReturnType<typeof batchFormDefaults>> = {}) => ({ ...batchFormDefaults(null, 400), ...over });

    it("a new batch starts with the unallocated quantity, and no days, note, or reason", () => {
        expect(batchFormDefaults(null, 400)).toEqual({ quantity: "400", production_days: "", blocker_note: "", reason: "" });
        expect(batchFormDefaults(null, 0)).toEqual({ quantity: "", production_days: "", blocker_note: "", reason: "" });
    });

    it("a saved batch fills the form from its values", () => {
        expect(batchFormDefaults(saved(), 0)).toEqual({ quantity: "600", production_days: "7", blocker_note: "Menunggu bahan", reason: "" });
    });

    it("the quantity must be a positive number with at most two decimals", () => {
        const schema = batchFormSchema({ requireReason: false });
        expect(schema.safeParse(values({ quantity: "600" })).success).toBe(true);
        expect(schema.safeParse(values({ quantity: "12,5" })).success).toBe(true);
        for (const quantity of ["", "0", "-1", "1.234", "abc", "1e3"]) expect(schema.safeParse(values({ quantity })).success).toBe(false);
        expect(schema.safeParse(values({ quantity: "0" })).error?.issues[0]).toMatchObject({ path: ["quantity"] });
    });

    it("days are empty or a whole number from 1 to 999, and a completed PO needs the reason", () => {
        const schema = batchFormSchema({ requireReason: false });
        for (const days of ["", "1", "999"]) expect(schema.safeParse(values({ quantity: "1", production_days: days })).success).toBe(true);
        for (const days of ["0", "1000", "1.5", "x"]) expect(schema.safeParse(values({ quantity: "1", production_days: days })).success).toBe(false);
        const required = batchFormSchema({ requireReason: true }).safeParse(values({ quantity: "1" }));
        expect(required.error?.issues[0]).toMatchObject({ path: ["reason"], message: "Catatan koreksi wajib diisi" });
        expect(batchFormSchema({ requireReason: true }).safeParse(values({ quantity: "1", reason: "Salah input" })).success).toBe(true);
    });

    it("the create request has a number quantity, days or null, a trimmed note, and no stage or date", () => {
        expect(batchFormToCreateRequest(values({ quantity: "600", production_days: "7", blocker_note: "  Tunda " }))).toEqual({ quantity: 600, production_days: 7, blocker_note: "Tunda" });
        expect(batchFormToCreateRequest(values({ quantity: "12,5" }))).toEqual({ quantity: 12.5, production_days: null, blocker_note: null });
    });

    it("the update request carries the revision, the typed fields, and the reason only when typed", () => {
        expect(batchFormToUpdateRequest(values({ quantity: "500", production_days: "10" }), 4)).toEqual({ expected_revision: 4, quantity: 500, production_days: 10, blocker_note: null });
        expect(batchFormToUpdateRequest(values({ quantity: "500", reason: " Koreksi " }), 4)).toMatchObject({ reason: "Koreksi" });
        expect(batchFormToUpdateRequest(values({ quantity: "500" }), 4)).not.toHaveProperty("reason");
        for (const key of ["stage", "planned_start_date", "actual_finish_date"]) expect(batchFormToUpdateRequest(values({ quantity: "1" }), 1)).not.toHaveProperty(key);
    });

    it("Tandai Selesai and Batalkan Selesai send the saved days and note with the batch revision (PB-BR2)", () => {
        expect(finishBatchRequest(saved(), true)).toEqual({ expected_revision: 4, production_days: 7, blocker_note: "Menunggu bahan", finished: true });
        expect(finishBatchRequest(saved(), false)).toEqual({ expected_revision: 4, production_days: 7, blocker_note: "Menunggu bahan", finished: false });
    });
});

describe("shipment eligibility follows the shippable quantity (PB-BR3, PB-AC17)", () => {
    it("an item with a finished batch and shippable quantity can ship even when the item is not finished", () => {
        const partly = item({ shippable_qty: 600, production: production({ actual_finish_date: null }) });
        expect(canShipItem(partly)).toBe(true);
    });

    it("no shippable quantity means no shipment, even for a finished item", () => {
        expect(canShipItem(item({ shippable_qty: 0, production: production({ actual_finish_date: "2026-11-10T00:00:00.000Z" }) }))).toBe(false);
    });
});
