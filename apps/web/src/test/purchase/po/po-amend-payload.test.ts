import { describe, expect, it } from "vitest";
import { buildPurchaseOrderAmendPayload, type AmendSnapshot } from "@/features/purchase/po/po-amend-payload";

const initial: AmendSnapshot = {
    expectedDeliveryDate: "2026-11-01", currency: "IDR", exchangeRate: 1, exchangeRateHistoryId: null,
    items: [{ slug: "poi-1", unitPrice: 1000, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 2000, syncMasterPrice: false }],
    charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "legacy-other" }],
    terms: [{ slug: "pot-1", amount: 22000, due_date: "2026-12-01" }],
};
const build = (current: Partial<AmendSnapshot>) =>
    buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "  Revisi  ", initial, current: { ...initial, ...current } });

describe("buildPurchaseOrderAmendPayload", () => {
    it("sends only ETA when only ETA changed", () => {
        expect(build({ expectedDeliveryDate: "2026-11-05" })).toEqual({ expected_version: 4, reason: "Revisi", expected_delivery_date: "2026-11-05" });
    });
    it("clears ETA with null", () => {
        expect(build({ expectedDeliveryDate: "" })).toMatchObject({ expected_delivery_date: null });
    });
    it("sends changed prices and terms", () => {
        expect(build({
            items: [{ slug: "poi-1", unitPrice: 1200, syncMasterPrice: true }, initial.items[1]!],
            terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
        })).toEqual({
            expected_version: 4, reason: "Revisi",
            items: [{ item_slug: "poi-1", unit_price: 1200, sync_master_price: true }],
            payment_terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
        });
    });
    it("sends a rate-only change with the rebalanced terms", () => {
        const usd: AmendSnapshot = { ...initial, currency: "USD", exchangeRate: 15800, items: [{ slug: "poi-1", unitPrice: 0.07, syncMasterPrice: false }], charges: [], terms: [{ slug: "pot-1", amount: 0.7, due_date: "2026-12-01" }] };
        expect(buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "Kurs", initial: usd, current: { ...usd, exchangeRate: 16000 }, totalChanged: true }))
            .toEqual({ expected_version: 4, reason: "Kurs", exchange_rate: 16000, payment_terms: [{ slug: "pot-1", amount: 0.7, due_date: "2026-12-01" }] });
    });
    it("an unchanged rate sends nothing", () => {
        const usd: AmendSnapshot = { ...initial, currency: "USD", exchangeRate: 15800 };
        expect(() => buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial: usd, current: { ...usd } })).toThrow("Tidak ada perubahan pada PO");
    });
    it("sends the negotiated rate with a currency change and no snapshot id", () => {
        const payload = build({ currency: "USD", exchangeRate: 15500,
            items: [{ slug: "poi-1", unitPrice: 0.07, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 0.13, syncMasterPrice: false }],
            charges: [], terms: [{ slug: "pot-1", amount: 1.35, due_date: "2026-12-01" }] });
        expect(payload).toMatchObject({ currency: "USD", exchange_rate: 15500 });
        expect(payload).not.toHaveProperty("expected_exchange_rate_history_id");
    });
    it("sends every item, charges and snapshot id on currency change", () => {
        const payload = build({ currency: "USD", exchangeRate: undefined, exchangeRateHistoryId: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
            items: [{ slug: "poi-1", unitPrice: 0.07, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 0.13, syncMasterPrice: false }],
            charges: [], terms: [{ slug: "pot-1", amount: 1.35, due_date: "2026-12-01" }] });
        expect(payload).toMatchObject({
            currency: "USD", expected_exchange_rate_history_id: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f",
            items: [{ item_slug: "poi-1", unit_price: 0.07 }, { item_slug: "poi-2", unit_price: 0.13 }], charges: [],
        });
    });
    it("sends charges when only the charge category changed", () => {
        expect(build({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "ppn-lokal-11" }] }))
            .toMatchObject({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "ppn-lokal-11" }] });
    });
    it("sends terms whenever the total changed even if term rows look equal", () => {
        expect(buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial, current: { ...initial, items: [{ slug: "poi-1", unitPrice: 1100, syncMasterPrice: false }, initial.items[1]!] }, totalChanged: true }))
            .toHaveProperty("payment_terms");
    });
    it("does not send sync_master_price for an unchanged price (review #2)", () => {
        expect(() => build({ items: [{ slug: "poi-1", unitPrice: 1000, syncMasterPrice: true }, initial.items[1]!] }))
            .toThrow("Tidak ada perubahan pada PO");
    });
    it("throws when nothing changed", () => {
        expect(() => build({})).toThrow("Tidak ada perubahan pada PO");
    });
});

// Hotfix 2026-11-04: an open PO line can change its ordered quantity.
describe("buildPurchaseOrderAmendPayload ordered quantity", () => {
    it("sends a quantity-only line without a price", () => {
        expect(build({ items: [{ slug: "poi-1", unitPrice: 1000, orderedQty: 12, syncMasterPrice: false }, initial.items[1]!] }))
            .toEqual({ expected_version: 4, reason: "Revisi", items: [{ item_slug: "poi-1", ordered_qty: 12 }] });
    });
    it("sends quantity and price together on one line", () => {
        expect(build({ items: [{ slug: "poi-1", unitPrice: 1100, orderedQty: 12, syncMasterPrice: false }, initial.items[1]!] }))
            .toMatchObject({ items: [{ item_slug: "poi-1", unit_price: 1100, ordered_qty: 12 }] });
    });
    it("an unchanged quantity sends nothing", () => {
        const withQty: AmendSnapshot = { ...initial, items: initial.items.map((item) => ({ ...item, orderedQty: 10 })) };
        expect(() => buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial: withQty, current: withQty })).toThrow("Tidak ada perubahan pada PO");
    });
});
