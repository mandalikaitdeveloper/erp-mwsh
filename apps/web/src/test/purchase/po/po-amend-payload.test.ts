import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { RequestPurchaseOrderAmendSchema } from "@erp/shared/purchase/po/amend/amend.schema";
import { amendOutcomeMessage, buildPurchaseOrderAmendPayload, buildPurchaseOrderSplitPayload, predictAmendOutcome, type AmendSnapshot } from "@/features/purchase/po/po-amend-payload";

const initial: AmendSnapshot = {
    expectedDeliveryDate: "2026-11-01", currency: "IDR", exchangeRate: 1, exchangeRateHistoryId: null,
    items: [{ slug: "poi-1", unitPrice: 1000, syncMasterPrice: false }, { slug: "poi-2", unitPrice: 2000, syncMasterPrice: false }],
    charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "legacy-other" }],
    terms: [{ slug: "pot-1", amount: 22000, due_date: "2026-12-01" }],
};
const build = (current: Partial<AmendSnapshot>) =>
    buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "  Revisi  ", initial, current: { ...initial, ...current } });

describe("buildPurchaseOrderAmendPayload", () => {
    it("builds a keyless body that accepts a key under the required-key contract", () => {
        const key = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
        const input = { expectedVersion: 4, reason: "Revisi", initial, current: { ...initial, expectedDeliveryDate: "2026-11-05" } };
        const parse = vi.spyOn(RequestPurchaseOrderAmendSchema, "parse");
        const body = buildPurchaseOrderAmendPayload(input);
        expect(body).not.toHaveProperty("idempotency_key");
        expect(parse).toHaveBeenCalledWith(expect.objectContaining({ idempotency_key: expect.any(String) }));
        parse.mockRestore();
        const shape: Record<string, z.ZodType> = { ...RequestPurchaseOrderAmendSchema.shape };
        delete shape.po_number;
        const requiredKeySchema = z.strictObject({ ...shape, idempotency_key: z.string().uuid() });
        expect(requiredKeySchema.safeParse({ ...body, idempotency_key: key }).success).toBe(true);
        expect(requiredKeySchema.safeParse(body).success).toBe(false);
        expect(requiredKeySchema.safeParse({ ...body, idempotency_key: key, po_number: "PO-202611-000007" }).success).toBe(false);
    });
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
    it("AC27, BR24: a unit change sends unit_id with the quantity and the price, even when both are equal", () => {
        const before: AmendSnapshot = { ...initial, items: [{ slug: "poi-1", unitPrice: 100000, orderedQty: 3, syncMasterPrice: false, unitId: 12 }] };
        const body = buildPurchaseOrderAmendPayload({
            expectedVersion: 4, reason: "Ganti satuan", initial: before,
            current: { ...before, items: [{ slug: "poi-1", unitPrice: 100000, orderedQty: 3, syncMasterPrice: false, unitId: 11 }] },
        });
        expect(body.items).toEqual([{ item_slug: "poi-1", unit_id: 11, unit_price: 100000, ordered_qty: 3 }]);
    });
    it("FE1-s5-F2: a unit change counts when the initial snapshot lacks unitId but the line sends its stored unit id", () => {
        const before: AmendSnapshot = { ...initial, items: [{ slug: "poi-1", unitPrice: 100000, orderedQty: 3, syncMasterPrice: false }] };
        const body = buildPurchaseOrderAmendPayload({
            expectedVersion: 4, reason: "Ganti satuan", initial: before,
            current: { ...before, items: [{ slug: "poi-1", unitPrice: 100000, orderedQty: 3, syncMasterPrice: false, unitId: 11, initialUnitId: 12 }] },
        });
        expect(body.items).toEqual([{ item_slug: "poi-1", unit_id: 11, unit_price: 100000, ordered_qty: 3 }]);
    });
    it("an unchanged unit sends no unit_id", () => {
        const before: AmendSnapshot = { ...initial, items: [{ slug: "poi-1", unitPrice: 1000, orderedQty: 3, syncMasterPrice: false, unitId: 12 }] };
        const body = buildPurchaseOrderAmendPayload({
            expectedVersion: 4, reason: "Harga", initial: before,
            current: { ...before, items: [{ slug: "poi-1", unitPrice: 1200, orderedQty: 3, syncMasterPrice: false, unitId: 12 }] },
        });
        expect(body.items).toEqual([{ item_slug: "poi-1", unit_price: 1200 }]);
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

// PO number edit (BR8, BR9, BR10): po_date and po_number travel only when they change.
describe("buildPurchaseOrderAmendPayload PO date and number", () => {
    const dated: AmendSnapshot = { ...initial, poDate: "2026-11-03" };
    const buildDated = (current: Partial<AmendSnapshot>) =>
        buildPurchaseOrderAmendPayload({ expectedVersion: 4, reason: "PO Open Oktober", initial: dated, current: { ...dated, ...current } });

    it("sends po_date only when the PO date changed", () => {
        expect(buildDated({ poDate: "2026-10-15" })).toEqual({ expected_version: 4, reason: "PO Open Oktober", po_date: "2026-10-15" });
    });
    it("omits po_date when only the ETA changed", () => {
        const payload = buildDated({ expectedDeliveryDate: "2026-11-05" });
        expect(payload).toEqual({ expected_version: 4, reason: "PO Open Oktober", expected_delivery_date: "2026-11-05" });
        expect("po_date" in payload).toBe(false);
    });
    it("sends the manual sequence with the changed date", () => {
        expect(buildDated({ poDate: "2026-10-15", numberMode: "MANUAL", sequence: "050" })).toEqual({
            expected_version: 4, reason: "PO Open Oktober", po_date: "2026-10-15", po_number_change: { mode: "MANUAL", sequence: "050" },
        });
    });
    it("sends Format baru only when the date is unchanged", () => {
        expect(buildDated({ numberMode: "AUTOMATIC" })).toMatchObject({ po_number_change: { mode: "AUTOMATIC" } });
        expect(buildDated({ numberMode: "AUTOMATIC", poDate: "2026-10-15" })).toEqual({ expected_version: 4, reason: "PO Open Oktober", po_date: "2026-10-15" });
    });
    it("omits po_number when the toggle is off, even when the date moved", () => {
        const payload = buildDated({ poDate: "2026-10-15", numberMode: "KEEP" });
        expect(payload).toEqual({ expected_version: 4, reason: "PO Open Oktober", po_date: "2026-10-15" });
        expect("po_number" in payload).toBe(false);
    });
    it("sends the manual sequence even when it may equal the current number", () => {
        expect(buildDated({ numberMode: "MANUAL", sequence: "007" })).toMatchObject({ po_number_change: { mode: "MANUAL", sequence: "007" } });
    });
    it("sends neither po_date nor po_number when both are unchanged", () => {
        expect(() => buildDated({})).toThrow("Tidak ada perubahan pada PO");
    });
});

// FS09, BR24, BR28: a split sends only its own fields; the server finds the type from `split_lines`, the client sends no flag.
describe("buildPurchaseOrderSplitPayload", () => {
    const base = {
        expectedVersion: 4, reason: "  Pecah pengiriman ",
        lines: [{ slug: "poi-1", quantity: "4000" }, { slug: "poi-2", quantity: "" }, { slug: "poi-3", quantity: "0" }],
        charges: [{ slug: "poc-1", mode: "DIVIDE" as const }],
        termsB: { mode: "COPY_PATTERN" as const },
    };
    it("holds split_lines, split_charges, terms_b, reason, and expected_version only", () => {
        const body = buildPurchaseOrderSplitPayload(base);
        expect(body).toEqual({
            expected_version: 4, reason: "Pecah pengiriman",
            split_lines: [{ item_slug: "poi-1", quantity: 4000 }],
            split_charges: [{ charge_slug: "poc-1", mode: "DIVIDE" }],
            terms_b: { mode: "COPY_PATTERN" },
        });
        expect(Object.keys(body).sort()).toEqual(["expected_version", "reason", "split_charges", "split_lines", "terms_b"]);
    });
    it("sends no type flag and no key (the hook adds the key)", () => {
        const body = buildPurchaseOrderSplitPayload(base);
        for (const key of ["type", "is_split", "idempotency_key", "items", "charges", "payment_terms"]) expect(body).not.toHaveProperty(key);
    });
    it("accepts an id-ID comma decimal in a quantity", () => {
        expect(buildPurchaseOrderSplitPayload({ ...base, lines: [{ slug: "poi-1", quantity: "12,5" }] }).split_lines).toEqual([{ item_slug: "poi-1", quantity: 12.5 }]);
    });
    it("sends the manual terms of PO B as rows of amount and due date", () => {
        const body = buildPurchaseOrderSplitPayload({ ...base, termsB: { mode: "MANUAL", payment_terms: [{ amount: 200_000, due_date: "2027-02-24" }] } });
        expect(body.terms_b).toEqual({ mode: "MANUAL", payment_terms: [{ amount: 200_000, due_date: "2027-02-24" }] });
    });
    it("omits split_charges when the PO has no FIXED charge", () => {
        expect(buildPurchaseOrderSplitPayload({ ...base, charges: [] })).not.toHaveProperty("split_charges");
    });
    it("refuses a split without a moved quantity", () => {
        expect(() => buildPurchaseOrderSplitPayload({ ...base, lines: [{ slug: "poi-1", quantity: "" }] })).toThrow("Pilih minimal 1 baris untuk PO B");
    });
    it("refuses a quantity with more than two decimals", () => {
        expect(() => buildPurchaseOrderSplitPayload({ ...base, lines: [{ slug: "poi-1", quantity: "1,234" }] })).toThrow("Maksimal 2 angka desimal");
    });
    it("refuses a blank reason", () => {
        expect(() => buildPurchaseOrderSplitPayload({ ...base, reason: "   " })).toThrow("Catatan amend wajib diisi");
    });
    it("passes the wire schema once the key is added", () => {
        const body = buildPurchaseOrderSplitPayload(base);
        expect(RequestPurchaseOrderAmendSchema.safeParse({ ...body, idempotency_key: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f" }).success).toBe(true);
    });
});

// BR20, BR21, U9: the hint predicts the server decision from the same field list (api.md → Revision classification).
describe("predictAmendOutcome", () => {
    const payload = (extra: object) => ({ expected_version: 1, reason: "x", ...extra });
    it("applies an ETA-only change at once", () => {
        expect(predictAmendOutcome(payload({ expected_delivery_date: "2027-02-10" }), false)).toBe("APPLIED");
    });
    it("applies terms without a change of the supplier payable at once, and waits when the payable moves", () => {
        const terms = { payment_terms: [{ amount: 10, due_date: "2027-02-10" }] };
        expect(predictAmendOutcome(payload(terms), false)).toBe("APPLIED");
        expect(predictAmendOutcome(payload(terms), true)).toBe("PENDING");
    });
    it.each([
        ["items", { items: [{ item_slug: "poi-1", unit_price: 1 }] }],
        ["currency", { currency: "USD" }],
        ["exchange_rate", { exchange_rate: 16000 }],
        ["charges", { charges: [] }],
        ["no_additional_charges", { no_additional_charges: true }],
        ["vat_exempt", { vat_exempt: true }],
        ["po_date", { po_date: "2027-01-01" }],
        ["po_number_change", { po_number_change: { mode: "AUTOMATIC" } }],
    ])("waits for the approval when the request changes %s", (_name, extra) => {
        expect(predictAmendOutcome(payload({ expected_delivery_date: "2027-02-10", ...extra }) as never, false)).toBe("PENDING");
    });
    it("waits for the approval of a split", () => {
        expect(predictAmendOutcome(payload({ split_lines: [{ item_slug: "poi-1", quantity: 1 }] }) as never, false)).toBe("SPLIT");
    });
});

describe("amendOutcomeMessage", () => {
    it("names the revision number of an applied revision", () => {
        expect(amendOutcomeMessage({ revision_slug: "r", type: "AMEND", status: "APPLIED", revision_no: 2 })).toBe("Rev 2 berlaku");
    });
    it("tells that a pending revision and a pending split wait for the approval", () => {
        expect(amendOutcomeMessage({ revision_slug: "r", type: "AMEND", status: "PENDING", revision_no: null })).toBe("Revisi diajukan untuk persetujuan");
        expect(amendOutcomeMessage({ revision_slug: "r", type: "SPLIT", status: "PENDING", revision_no: null })).toBe("Split A/B diajukan untuk persetujuan");
    });
    it("keeps the old text for a response without a revision outcome", () => {
        expect(amendOutcomeMessage(undefined)).toBe("PO disimpan.");
        expect(amendOutcomeMessage(null)).toBe("PO disimpan.");
    });
});
