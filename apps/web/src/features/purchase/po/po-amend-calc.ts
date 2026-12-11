// Preview only: the server recomputes every amount. Rounding mirrors po.service.ts
// (subtotal rounded once, each charge rounded, IDR rounded per part, half-up to 2 dp).
import { round2, summarizeChargeScopes, type ScopeCharge } from "./po-charge-scope";

export { round2 };

export type AmendCalcLine = { effectiveQty: number; unitPrice: number };
export type AmendCalcCharge = ScopeCharge;
export type AmendTotals = {
    // chargeTotal holds the charges that are not discounts; the discount has its own positive fields (po-discount BR2, BR5).
    subtotal: number; chargeTotal: number; total: number; totalIdr: number;
    discount: number; discountIdr: number; netGoods: number; discountExceedsSubtotal: boolean;
    // Goods + supplier-billed charges: the payment-term basis.
    supplierPayable: number; supplierPayableIdr: number; thirdParty: number; thirdPartyIdr: number;
};

export function calculateAmendTotals(lines: readonly AmendCalcLine[], charges: readonly AmendCalcCharge[], rate: number): AmendTotals {
    const scopes = summarizeChargeScopes(lines.reduce((sum, line) => sum + line.effectiveQty * line.unitPrice, 0), charges, rate);
    return {
        subtotal: scopes.subtotal, chargeTotal: round2(scopes.total - scopes.netGoods), total: scopes.total, totalIdr: scopes.totalIdr,
        discount: scopes.discount, discountIdr: scopes.discountIdr, netGoods: scopes.netGoods, discountExceedsSubtotal: scopes.discountExceedsSubtotal,
        supplierPayable: scopes.supplierPayable, supplierPayableIdr: scopes.supplierPayableIdr, thirdParty: scopes.thirdParty, thirdPartyIdr: scopes.thirdPartyIdr,
    };
}

// `input` keeps the raw text the user is typing (e.g. "1500,") so decimals survive re-renders.
/** `locked`: the term holds an allocated payment (BR13). `partlyPaid`: locked, but not closed (only the last term can be). */
export type AmendTermRow = { slug?: string; amount: number; due_date: string; locked: boolean; partlyPaid?: boolean; input?: string };

export function rebalanceAmendTerms(terms: readonly AmendTermRow[], total: number, defaultDueDate: string): AmendTermRow[] {
    if (terms.length === 0) return [];
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    const paidTotal = round2(terms.filter((term) => term.locked).reduce((sum, term) => sum + term.amount, 0));
    if (lastUnlocked < 0) {
        return total > paidTotal ? [...terms, { amount: round2(total - paidTotal), due_date: defaultDueDate, locked: false }] : [...terms];
    }
    const others = round2(terms.reduce((sum, term, index) => (index === lastUnlocked ? sum : sum + term.amount), 0));
    return terms.map((term, index) => (index === lastUnlocked ? { ...term, amount: round2(total - others) } : term));
}

export function summarizeAmendTerms(terms: ReadonlyArray<{ amount: number; locked: boolean }>, total: number): { paidTotal: number; percentages: Array<number | null>; error: string | null } {
    const paidTotal = round2(terms.filter((term) => term.locked).reduce((sum, term) => sum + term.amount, 0));
    // A payable below the paid total has no valid split: every percent is null (shown as "-").
    const percentages = terms.map((term) => (total < paidTotal ? null : total > 0 ? round2((term.amount / total) * 100) : 0));
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    // FQ01: every unlocked term must be above 0, not only the one that absorbs the change.
    const nonPositive = terms.findIndex((term) => !term.locked && term.amount <= 0);
    const error = terms.some((term) => !Number.isFinite(term.amount)) ? "Nominal termin tidak valid"
        : total < paidTotal ? "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar."
        : nonPositive === lastUnlocked && nonPositive >= 0 ? "Termin terakhir yang belum dibayar harus lebih dari 0."
        : nonPositive >= 0 ? "Nominal termin yang belum dibayar harus lebih dari 0."
        : null;
    return { paidTotal, percentages, error };
}

// Currency change (only allowed without PAID terms): keep each unlocked term's share of the old
// total, so nominal amounts never carry over from the previous currency.
export function rescaleAmendTerms(terms: readonly AmendTermRow[], fromTotal: number, toTotal: number): AmendTermRow[] {
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    const unlockedCount = terms.filter((term) => !term.locked).length;
    const scaled = terms.map((term) => {
        if (term.locked) return term;
        const amount = fromTotal > 0 ? round2(term.amount * toTotal / fromTotal) : round2(toTotal / unlockedCount);
        return { ...term, amount, input: undefined };
    });
    return lastUnlocked < 0 ? scaled : rebalanceAmendTerms(scaled, toTotal, scaled[lastUnlocked]!.due_date);
}

// Amount text from an input: accepts "1500.5" and the id-ID "1500,5"; anything else is NaN.
export function parseAmountInput(text: string): number {
    const normalized = text.trim().replace(",", ".");
    return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : Number.NaN;
}
