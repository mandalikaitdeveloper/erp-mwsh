import { describe, expect, it } from "vitest";
import {
    ResponsePurchaseTrackingItemSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import {
    overShippedItemSlugs,
    productionFormDefaults,
    productionFormSchema,
    productionFormToRequest,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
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
    reference: "",
    shipped_on: "",
    eta_date: "",
    arrived_on: "",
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
        expect(required.error?.issues[0]).toMatchObject({ path: ["reason"], message: "Alasan koreksi wajib diisi" });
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
        expect(values).toMatchObject({ transport_method: "SEA", reference: "BL-001", shipped_on: "2026-11-12", eta_date: "", arrived_on: "" });
        expect(values.items).toEqual([
            { po_item_slug: "item-a", quantity: "40" },
            { po_item_slug: "item-b", quantity: "" },
        ]);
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

    it("needs at least one item quantity", () => {
        expect(schema.safeParse(shipmentValues()).success).toBe(false);
    });

    it("rejects zero, negative, text and three-decimal quantities, and accepts a decimal comma", () => {
        for (const quantity of ["0", "-1", "abc", "1.234"]) {
            expect(schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity }] })).success, quantity).toBe(false);
        }
        expect(schema.safeParse(shipmentValues({ items: [{ po_item_slug: "item-a", quantity: "2,5" }] })).success).toBe(true);
    });

    it("rejects an arrival date before the confirmation date", () => {
        const result = schema.safeParse({ ...valid, shipped_on: "2026-11-10", arrived_on: "2026-11-01" });
        expect(result.error?.issues.some((issue) => issue.path[0] === "arrived_on")).toBe(true);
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
            transport_method: "SEA",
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

    it("adds the reason when typed", () => {
        expect(shipmentFormToCreateRequest(shipmentValues({ reason: " Lebih ", items: [{ po_item_slug: "item-a", quantity: "1" }] }))).toMatchObject({ reason: "Lebih" });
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

    it("sends the actual arrival date (AC13) and a null to clear an optional field", () => {
        expect(shipmentFormToUpdateRequest({ ...same, arrived_on: "2026-11-24", reference: "" }, original)).toEqual({
            expected_revision: 1,
            arrived_on: "2026-11-24",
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

describe("over-shipment reason hint (AC23, AC24)", () => {
    const items = [item({ net_ordered_qty: 1000, shipped_qty: 600 })];
    const values = (quantity: string, shipped_on = "2026-11-12") => shipmentValues({ shipped_on, items: [{ po_item_slug: "item-a", quantity }] });

    it("flags a confirmed quantity above net ordered", () => {
        expect(overShippedItemSlugs(values("401"), items, null)).toEqual(["item-a"]);
    });

    it("does not flag a quantity that fits the remaining amount", () => {
        expect(overShippedItemSlugs(values("400"), items, null)).toEqual([]);
    });

    it("does not count an unconfirmed shipment", () => {
        expect(overShippedItemSlugs(values("900", ""), items, null)).toEqual([]);
    });

    it("excludes the shipment's own confirmed quantity when it is edited", () => {
        const own = savedShipment({ items: [{ po_item_slug: "item-a", rm_code: null, rm_name: "A", unit: "KG", quantity: 600 }] });
        expect(overShippedItemSlugs(values("1000"), items, own)).toEqual([]);
        expect(overShippedItemSlugs(values("1001"), items, own)).toEqual(["item-a"]);
    });

    it("does not ask again for an unchanged confirmed quantity that is already above net ordered", () => {
        const over = [item({ net_ordered_qty: 1000, shipped_qty: 1025 })];
        const own = savedShipment({ items: [{ po_item_slug: "item-a", rm_code: null, rm_name: "A", unit: "KG", quantity: 1025 }] });
        expect(overShippedItemSlugs(values("1025"), over, own)).toEqual([]);
    });

    it("treats unavailable shipped data as zero shipped", () => {
        const history = [item({ net_ordered_qty: 100, shipped_qty: null })];
        expect(overShippedItemSlugs(values("101"), history, null)).toEqual(["item-a"]);
    });
});
