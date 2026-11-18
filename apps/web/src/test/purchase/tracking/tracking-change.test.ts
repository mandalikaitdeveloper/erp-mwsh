import { describe, expect, it } from "vitest";
import { ResponsePurchaseTrackingChangeSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { describeTrackingChange } from "@/features/purchase/tracking/tracking-change";
import { change } from "./fixtures";

const parse = (overrides: Record<string, unknown>) => ResponsePurchaseTrackingChangeSchema.parse(change(overrides));

describe("describeTrackingChange", () => {
    it("names the target and operation", () => {
        expect(describeTrackingChange(parse({ target: "PRODUCTION", operation: "SET" })).title).toBe("Progres produksi diatur");
        expect(describeTrackingChange(parse({ target: "SHIPMENT", operation: "CREATE" })).title).toBe("Pengiriman dibuat");
        expect(describeTrackingChange(parse({ target: "SHIPMENT", operation: "UPDATE" })).title).toBe("Pengiriman diubah");
    });

    it("lists the new values of a first save", () => {
        const result = describeTrackingChange(parse({ before: null, after: { stage: "IN_PRODUCTION", blocker_note: null, actual_start_date: "2026-11-02" } }));
        expect(result.lines).toEqual(["Tahap: Dalam Produksi", "Tanggal mulai aktual: 2026-11-02"]);
    });

    it("shows both values of a correction (AC30)", () => {
        const result = describeTrackingChange(
            parse({
                target: "SHIPMENT",
                operation: "UPDATE",
                before: { arrived_on: "2026-11-10", reference: "BL-1" },
                after: { arrived_on: "2026-11-12", reference: "BL-1" },
                reason: "Salah input tanggal",
            }),
        );
        expect(result.lines).toEqual(["Tanggal tiba: 2026-11-10 → 2026-11-12"]);
    });

    it("shows a cleared value as an empty marker", () => {
        const result = describeTrackingChange(parse({ target: "SHIPMENT", operation: "UPDATE", before: { eta_date: "2026-11-25" }, after: { eta_date: null } }));
        expect(result.lines).toEqual(["ETA: 2026-11-25 → —"]);
    });

    it("summarizes an allocation set by item count and quantity", () => {
        const result = describeTrackingChange(
            parse({
                target: "SHIPMENT",
                operation: "UPDATE",
                before: { items: [{ po_item_slug: "a", quantity: 10 }] },
                after: { items: [{ po_item_slug: "a", quantity: 30 }, { po_item_slug: "b", quantity: 5 }] },
            }),
        );
        expect(result.lines).toEqual(["Item: 1 item (10) → 2 item (35)"]);
    });

    it("keeps an unknown field readable instead of hiding it", () => {
        const result = describeTrackingChange(parse({ before: null, after: { new_field: 3 } }));
        expect(result.lines).toEqual(["new_field: 3"]);
    });
});
