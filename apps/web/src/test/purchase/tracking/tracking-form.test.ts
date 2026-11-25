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
    shipmentFieldForApiPath,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
    shipmentFormWithAttempt,
    shipmentItemShippableQty,
    type ProductionFormValues,
    type ShipmentFormValues,
} from "@/features/purchase/tracking/tracking-form.schema";
import { production, shipment, trackingItem } from "./fixtures";

const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const savedShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));

const productionValues = (overrides: Partial<ProductionFormValues> = {}): ProductionFormValues => ({
    stage: "IN_PRODUCTION",
    planned_start_date: "",
    planned_finish_date: "",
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
    eta_date: "",
    items: [{ po_item_slug: "item-a", quantity: "" }],
    reason: "",
    ...overrides,
});

describe("production form", () => {
    it("starts a first save at WAITING with empty dates", () => {
        expect(productionFormDefaults(null)).toEqual(productionValues({ stage: "WAITING" }));
    });

    it("fills the form from the saved production as date inputs (AC41)", () => {
        const saved = ResponsePurchaseTrackingProductionSchema.parse(production({ blocker_note: "Menunggu bahan" }));
        expect(productionFormDefaults(saved)).toEqual({
            stage: "IN_PRODUCTION",
            planned_start_date: "2026-11-01",
            planned_finish_date: "2026-11-20",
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
        expect(productionFormToRequest(productionValues({ planned_finish_date: "2026-12-01", blocker_note: "  Tunda  " }), 2)).toEqual({
            expected_revision: 2,
            stage: "IN_PRODUCTION",
            planned_start_date: null,
            planned_finish_date: "2026-12-01",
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
});

describe("shipment form defaults", () => {
    it("lists every PO item with an empty quantity for a new shipment", () => {
        const items = [item(), item({ slug: "item-b" })];
        expect(shipmentFormDefaults(null, items).items).toEqual([
            { po_item_slug: "item-a", quantity: "" },
            { po_item_slug: "item-b", quantity: "" },
        ]);
    });

    it("fills a saved shipment and keeps the ETA empty when the carrier gave none (AC33)", () => {
        const saved = savedShipment({ eta_date: null, missing_eta: true });
        const values = shipmentFormDefaults(saved, [item(), item({ slug: "item-b" })]);
        expect(values).toMatchObject({ transport_method: "SEA", reference: "BL-001", shipped_on: "2026-11-12", eta_date: "" });
        expect(values).not.toHaveProperty("arrived_on");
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
    const schema = shipmentFormSchema({ requireReason: false });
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

    it("requires a reason when the form says so (AC24, AC29)", () => {
        const required = shipmentFormSchema({ requireReason: true });
        expect(required.safeParse(valid).error?.issues[0]).toMatchObject({ path: ["reason"] });
        expect(required.safeParse({ ...valid, reason: "Kelebihan kirim disetujui" }).success).toBe(true);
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
    });

    it("keeps a ready-stock shipment without production data (AC22)", () => {
        const body = shipmentFormToCreateRequest(shipmentValues({ shipped_on: "2026-11-12", items: [{ po_item_slug: "item-a", quantity: "10" }] }));
        expect(body.shipped_on).toBe("2026-11-12");
    });

    it("does not include an over-shipment reason in a create request", () => {
        expect(shipmentFormToCreateRequest(shipmentValues({ reason: "Lebih", items: [{ po_item_slug: "item-a", quantity: "1" }] }))).not.toHaveProperty("reason");
    });
});

describe("shipment update request", () => {
    const original = savedShipment();
    const same = shipmentFormDefaults(original, [item()]);

    it("returns null when nothing changed", () => {
        expect(shipmentFormToUpdateRequest(same, original)).toBeNull();
    });

    it("sends only the changed ETA with the expected revision (AC19, AC32)", () => {
        expect(shipmentFormToUpdateRequest({ ...same, eta_date: "2026-12-01" }, original)).toEqual({ expected_revision: 1, eta_date: "2026-12-01" });
    });

    it("keeps a saved transport code unchanged when another field changes", () => {
        const saved = savedShipment({ transport_method: "SEA" });
        const values = shipmentFormDefaults(saved, [item()]);
        expect(values.transport_choice).toBe("SEA");
        expect(shipmentFormToUpdateRequest({ ...values, eta_date: "2026-12-01" }, saved)).toEqual({ expected_revision: 1, eta_date: "2026-12-01" });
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

    it("adds the typed reason to a changed request but never makes it a change on its own", () => {
        expect(shipmentFormToUpdateRequest({ ...same, reason: "Koreksi" }, original)).toBeNull();
        expect(shipmentFormToUpdateRequest({ ...same, eta_date: "2026-12-01", reason: "Koreksi" }, original)).toMatchObject({ reason: "Koreksi" });
    });
});

describe("shipment form restored from a pending attempt", () => {
    const items = [item(), item({ slug: "item-b", rm: { slug: "rm-b", code: "RM-B", name: "Bahan B", uom: "KG" } })];

    it("puts the pending create body on the empty defaults", () => {
        const values = shipmentFormWithAttempt(shipmentFormDefaults(null, items), {
            transport_method: "Udara (AIR)",
            reference: "AWB-999",
            eta_date: "2026-12-01",
            items: [{ po_item_slug: "item-b", quantity: 10 }],
        });
        expect(values).toMatchObject({ transport_choice: "AIR", other_transport_method: "", reference: "AWB-999", eta_date: "2026-12-01", shipped_on: "" });
        expect(values.items).toEqual([{ po_item_slug: "item-a", quantity: "" }, { po_item_slug: "item-b", quantity: "10" }]);
        expect(shipmentFormToCreateRequest(values)).toEqual({
            transport_method: "Udara (AIR)", reference: "AWB-999", eta_date: "2026-12-01", items: [{ po_item_slug: "item-b", quantity: 10 }],
        });
    });

    it("keeps the saved values for fields the pending update did not change", () => {
        const saved = savedShipment({ reference: "BL-001" });
        const values = shipmentFormWithAttempt(shipmentFormDefaults(saved, items), {
            expected_revision: saved.revision,
            eta_date: null,
            reason: "Koreksi jadwal",
        });
        expect(values.reference).toBe("BL-001");
        expect(values.eta_date).toBe("");
        expect(values.reason).toBe("Koreksi jadwal");
        expect(values.items).toEqual(shipmentFormDefaults(saved, items).items);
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
        for (const field of ["reference", "shipped_on", "eta_date", "reason"] as const) {
            expect(shipmentFieldForApiPath([field], submitted, rows)).toBe(field);
        }
        expect(shipmentFieldForApiPath(["transport_method"], submitted, rows, "SEA")).toBe("transport_choice");
        expect(shipmentFieldForApiPath(["transport_method"], submitted, rows, "OTHER")).toBe("other_transport_method");
        expect(shipmentFieldForApiPath(["arrived_on"], submitted, rows)).toBeNull();
    });

    it("returns null for a path without a control so the caller shows a form message", () => {
        expect(shipmentFieldForApiPath(["expected_revision"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath(["idempotency_key"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath(["items", 9, "quantity"], submitted, rows)).toBeNull();
        expect(shipmentFieldForApiPath([], submitted, rows)).toBeNull();
    });

    it("maps production errors to their fields and the rest to null", () => {
        expect(productionFieldForApiPath(["planned_finish_date"])).toBe("planned_finish_date");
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
        const schema = shipmentFormSchema({ requireReason: false });
        expect(messages(schema, shipmentValues({ reference: atLimit }), "reference")).toEqual([]);
        expect(messages(schema, shipmentValues({ reference: overLimit }), "reference")).toEqual([wireMessage(wire, overLimit)]);
    });

    function wireMessage(wire: { safeParse: (value: unknown) => { error?: { issues: Array<{ message: string }> } } }, value: string): string {
        return wire.safeParse(value).error?.issues[0]?.message ?? "";
    }
});
