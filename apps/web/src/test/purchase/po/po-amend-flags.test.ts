import { describe, expect, it } from "vitest";
import { buildPurchaseOrderAmendPayload, type AmendSnapshot } from "@/features/purchase/po/po-amend-payload";
import { amendStateFromDetail, snapshotFromState } from "@/features/purchase/po/components/actions/amend-form";
import { buildPurchaseOrder } from "./fixtures";

const initial: AmendSnapshot = {
    expectedDeliveryDate: "2026-11-01", currency: "IDR", exchangeRate: 1, exchangeRateHistoryId: null,
    items: [{ slug: "poi-1", unitPrice: 1000, syncMasterPrice: false }],
    charges: [], terms: [],
    flags: { noAdditionalCharges: false, vatExempt: false },
};
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
const build = (current: Partial<AmendSnapshot>) =>
    buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "Revisi", initial, current: { ...initial, ...current } });

describe("amend payload flags (AC45)", () => {
    it("a flag change alone counts as a change and sends only that flag", () => {
        expect(build({ flags: { noAdditionalCharges: true, vatExempt: false } }))
            .toEqual({ expected_version: 4, reason: "Revisi", no_additional_charges: true });
        expect(build({ flags: { noAdditionalCharges: false, vatExempt: true } }))
            .toEqual({ expected_version: 4, reason: "Revisi", vat_exempt: true });
    });

    it("sends the attempt key with a flags-only change", () => {
        const current = { ...initial, flags: { noAdditionalCharges: true, vatExempt: false } };
        expect({ ...buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "Revisi", initial, current }), idempotency_key: KEY })
            .toEqual({ expected_version: 4, reason: "Revisi", idempotency_key: KEY, no_additional_charges: true });
    });

    it("a flag sent with its stored value is not a change", () => {
        expect(() => build({})).toThrow("Tidak ada perubahan pada PO");
    });

    it("turning a stored flag off is sent as false", () => {
        const stored = { ...initial, flags: { noAdditionalCharges: true, vatExempt: true } };
        const payload = buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial: stored, current: { ...stored, flags: { noAdditionalCharges: false, vatExempt: true } } });
        expect(payload).toEqual({ expected_version: 4, reason: "x", no_additional_charges: false });
    });

    it("adding a charge with its switch turned off sends the charge and the flag together", () => {
        const stored = { ...initial, flags: { noAdditionalCharges: true, vatExempt: false } };
        const payload = buildPurchaseOrderAmendPayload({
            expectedVersion: 4, reason: "x", initial: stored,
            current: { ...stored, flags: { noAdditionalCharges: false, vatExempt: false },
                charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 500, category_slug: "ongkir" }] },
        });
        expect(payload).toMatchObject({ no_additional_charges: false, charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 500, category_slug: "ongkir" }] });
    });

    it("a snapshot without flags (older caller) sends none", () => {
        const { flags: _flags, ...bare } = initial;
        expect(() => buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "x", initial: bare, current: bare })).toThrow("Tidak ada perubahan pada PO");
    });
});

describe("amend state converter", () => {
    const po = {
        ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }),
        no_additional_charges: true, vat_exempt: false,
    };

    it("takes the flag defaults from the PO detail", () => {
        expect(amendStateFromDetail(po).flags).toEqual({ noAdditionalCharges: true, vatExempt: false });
    });

    // T18: both flags are required in the response, so the amend state always reads them from the detail.
    it("reads both flags as stored, also when both are off", () => {
        expect(amendStateFromDetail({ ...po, no_additional_charges: false, vat_exempt: false }).flags).toEqual({ noAdditionalCharges: false, vatExempt: false });
    });

    it("keeps the treatment of a charge so Non-PPN can see an INPUT_VAT charge", () => {
        const withVat = { ...po, charges: buildPurchaseOrder({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 11, treatment: "INPUT_VAT" }] }).charges };
        expect(amendStateFromDetail(withVat).charges[0]).toMatchObject({ treatment: "INPUT_VAT" });
    });

    it("the snapshot carries the flags", () => {
        expect(snapshotFromState(amendStateFromDetail(po), null).flags).toEqual({ noAdditionalCharges: true, vatExempt: false });
    });
});
