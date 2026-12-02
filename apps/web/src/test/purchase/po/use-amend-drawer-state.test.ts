// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import { useAmendDrawerState } from "@/features/purchase/po/components/actions/use-amend-drawer-state";
import { buildPurchaseOrder } from "./fixtures";

const po = (() => {
    const base = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 10, price: 1 }] });
    return {
        ...base,
        payment_terms: [
            { slug: "pot-0", percent_of_total: 50, due_date: new Date("2026-11-01"), amount: 5, amount_idr: 5, status: "UNPAID" as const, paid_at: null },
            { slug: "pot-1", percent_of_total: 50, due_date: new Date("2026-12-01"), amount: 5, amount_idr: 5, status: "UNPAID" as const, paid_at: null },
        ],
    };
})();
const rates: ResponseExchangeRateDTO = {
    id: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f", base: "IDR",
    rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 110 },
    fetched_at: new Date("2026-10-13"), stale: false,
} as ResponseExchangeRateDTO;

const setup = () => renderHook(() => useAmendDrawerState({ open: true, po, rates }));

describe("useAmendDrawerState master sync (BR7, AC9)", () => {
    it("has no sync guard on a currency change and tells that the link becomes the PO currency", () => {
        const { result } = setup();
        expect(result.current).not.toHaveProperty("syncDisabledReason");
        expect(result.current.syncHint).toBe("Mata uang harga master menjadi IDR");
        act(() => result.current.changeCurrency("USD"));
        expect(result.current.syncHint).toBe("Mata uang harga master menjadi USD");
    });

    it("keeps a sync flag set after a currency change", () => {
        const { result } = setup();
        act(() => result.current.changeCurrency("USD"));
        act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "1", syncMasterPrice: true })) }));
        expect(result.current.state.lines.every((line) => line.syncMasterPrice)).toBe(true);
    });
});

describe("useAmendDrawerState", () => {
    it("restores whether payment terms were edited in the saved form", () => {
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po, rates, locked: true }));
        const saved = result.current.state;
        act(() => result.current.restore(po, saved, false));
        expect(result.current.termsTouched).toBe(false);
        act(() => result.current.restore(po, saved, true));
        expect(result.current.termsTouched).toBe(true);
    });
    it("restores the submitted terms exactly while an attempt is locked", () => {
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po, rates, locked: true }));
        const saved = { ...result.current.state, lines: result.current.state.lines.map((line) => ({ ...line, price: "2" })), terms: result.current.state.terms.map((term, index) => ({ ...term, amount: index === 0 ? 4 : 6 })) };
        act(() => result.current.restore(po, saved));
        expect(result.current.state.terms.map((term) => term.amount)).toEqual([4, 6]);
    });
    it("resets Format baru when the date changes (AC62)", () => {
        const { result } = setup();
        act(() => result.current.patch({ numberMode: "AUTOMATIC" }));
        act(() => result.current.patch({ poDate: "2026-10-31" }));
        expect(result.current.state.numberMode).toBe("KEEP");
    });
    it("treats a currency change as a total change even when the numeric total is equal", () => {
        const { result } = setup();
        act(() => result.current.changeCurrency("USD"));
        act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "1" })) }));
        expect(result.current.after.total).toBe(result.current.before.total);
        expect(result.current.totalChanged).toBe(true);
    });

    it("keeps user-edited terms while prices are typed after a currency change", () => {
        const { result } = setup();
        act(() => result.current.changeCurrency("USD"));
        act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "0.5" })) }));
        act(() => result.current.updateTerms((terms) => terms.map((term, index) => (index === 0 ? { ...term, amount: 1, due_date: "2026-11-15" } : term))));
        act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "0.6" })) }));
        expect(result.current.state.terms[0]).toMatchObject({ amount: 1, due_date: "2026-11-15" });
        expect(result.current.state.terms[1]?.amount).toBe(5);
    });

    it("rescales the original term shares until the user edits terms", () => {
        const { result } = setup();
        act(() => result.current.changeCurrency("USD"));
        act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "0.3" })) }));
        expect(result.current.state.terms.map((term) => term.amount)).toEqual([1.5, 1.5]);
    });

    it("treats an IDR-only total change as a total change (Codex F1)", () => {
        const base = buildPurchaseOrder({ status: "ORDERED", currency: "USD", items: [{ rmSlug: "a", qty: 1, price: 1 }],
            charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: null, amount: 1 }] });
        const usdPo = { ...base, exchange_rate: 16000.25 };
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po: usdPo, rates }));
        act(() => result.current.patch({
            lines: result.current.state.lines.map((line) => ({ ...line, price: "1.02" })),
            charges: result.current.state.charges.map((charge) => ({ ...charge, value: "0.98" })),
        }));
        expect(result.current.after.total).toBe(result.current.before.total);
        expect(result.current.after.totalIdr).not.toBe(result.current.before.totalIdr);
        expect(result.current.totalChanged).toBe(true);
    });
    it("rebalances terms against supplier payable, not total, when a third-party charge is added", () => {
        const base = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 10, price: 1 }], payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }] });
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po: base, rates }));
        act(() => result.current.patch({ charges: [{ label: "Bea Masuk", charge_type: "FIXED", value: "5", category_slug: "bea-masuk", billed_by: "THIRD_PARTY" }] }));
        expect(result.current.after.total).toBe(15);
        expect(result.current.after.supplierPayable).toBe(10);
        expect(result.current.state.terms.map((term) => term.amount)).toEqual([10]);
        expect(result.current.supplierPayableChanged).toBe(false);
        expect(result.current.totalChanged).toBe(true);
    });
    it("a rate edit on a USD PO moves the IDR total and rebalances terms", () => {
        const usdPo = { ...po, currency: "USD" as const, exchange_rate: 15800 };
        const { result } = renderHook(() => useAmendDrawerState({ open: true, po: usdPo, rates }));
        expect(result.current.state.exchangeRate).toBe("15800");
        act(() => result.current.patch({ exchangeRate: "16000" }));
        expect(result.current.rate).toBe(16000);
        expect(result.current.rateChanged).toBe(true);
        expect(result.current.after.totalIdr).toBe(result.current.after.total * 16000);
        expect(result.current.totalChanged).toBe(true);
        expect(result.current.supplierPayableChanged).toBe(true);
    });

    it("a currency change prefills the master rate into the editable rate", () => {
        const { result } = setup();
        act(() => result.current.changeCurrency("USD"));
        expect(result.current.state.exchangeRate).toBe("16000");
        act(() => result.current.patch({ exchangeRate: "15500" }));
        expect(result.current.rate).toBe(15500);
    });

    describe("discount (po-discount AC11, AC12, AC15)", () => {
        // PO of 10 × 1 = 10 with a stored "Diskon" row of 2 that still adds (snapshot LANDED_COST, master now DISCOUNT).
        const stored = { label: "Diskon", charge_type: "FIXED" as const, percent_value: null, amount: 2, category: { slug: "diskon", name: "Diskon" }, treatment: "LANDED_COST" as const };
        const poWithDiskon = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 10, price: 1 }], charges: [stored] });
        const masters = new Map([["diskon", { treatment: "DISCOUNT" as const, billed_by: "SUPPLIER" as const }]]);
        const setupDiskon = () => renderHook(() => useAmendDrawerState({ open: true, po: poWithDiskon, rates, masters }));

        it("AC11: an amend that sends no charges keeps the snapshot, so the row still adds", () => {
            const { result } = setupDiskon();
            act(() => result.current.patch({ lines: result.current.state.lines.map((line) => ({ ...line, price: "2" })) }));
            expect(result.current.after).toMatchObject({ subtotal: 20, discount: 0, chargeTotal: 2, total: 22 });
            expect(result.current.chargeRows).toEqual([{ amount: 2, amountIdr: 2, discount: false }]);
        });

        it("AC12: an amend that sends the charges takes the master pair, so the row deducts", () => {
            const { result } = setupDiskon();
            act(() => result.current.patch({ charges: result.current.state.charges.map((charge) => ({ ...charge, value: "3" })) }));
            expect(result.current.after).toMatchObject({ subtotal: 10, discount: 3, netGoods: 7, chargeTotal: 0, total: 7, supplierPayable: 7 });
            expect(result.current.chargeRows).toEqual([{ amount: 3, amountIdr: 3, discount: true }]);
            expect(result.current.after.discountExceedsSubtotal).toBe(false);
        });

        it("flags a discount above the subtotal", () => {
            const { result } = setupDiskon();
            act(() => result.current.patch({ charges: result.current.state.charges.map((charge) => ({ ...charge, value: "11" })) }));
            expect(result.current.after.discountExceedsSubtotal).toBe(true);
        });
    });

    it("flags a charge without a category so the drawer can block submit", () => {
        const { result } = setup();
        expect(result.current.categoriesMissing).toBe(false);
        act(() => result.current.patch({ charges: [{ label: "Ongkir", charge_type: "FIXED", value: "5", category_slug: "" }] }));
        expect(result.current.categoriesMissing).toBe(true);
    });
});
