// Preview only: the server recomputes every amount. Rounding mirrors po.service.ts
// (subtotal rounded once, each charge rounded, IDR rounded per part, half-up to 2 dp).
import type { SupplierCurrencyDTO } from "@erp/shared";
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

/** BR28: the choice for one FIXED charge of PO A in a split. `KEEP_ON_A` is the default. */
export type SplitChargeMode = "KEEP_ON_A" | "MOVE_TO_B" | "DIVIDE";

/** Decimals of the amounts of a currency: IDR stays whole, a foreign currency keeps two. */
export const currencyDecimals = (currency: SupplierCurrencyDTO): number => (currency === "IDR" ? 0 : 2);

const roundTo = (value: number, decimals: number): number => {
    const factor = 10 ** decimals;
    return Math.round(value * factor + 1e-9) / factor;
};

/**
 * Preview of the split of a FIXED charge (BR28, AC38). `DIVIDE` gives PO B `round(amount x goodsB / (goodsA + goodsB))` to the
 * currency decimals and leaves the rest on PO A. The server computes the real values at the approve.
 */
export function splitFixedCharge(amount: number, mode: SplitChargeMode, goodsA: number, goodsB: number, decimals: number): { a: number; b: number } {
    if (mode === "MOVE_TO_B") return { a: 0, b: amount };
    if (mode === "KEEP_ON_A" || goodsA + goodsB <= 0) return { a: amount, b: 0 };
    const b = roundTo(amount * goodsB / (goodsA + goodsB), decimals);
    return { a: roundTo(amount - b, decimals), b };
}

export type SplitCalcLine = AmendCalcLine & { splitQty: number };
export type SplitCalcCharge = AmendCalcCharge & { slug?: string };

/** Totals of PO A and PO B after a split, and the share of each FIXED charge (preview only, BR24, BR28). */
export function calculateSplitTotals(input: {
    lines: readonly SplitCalcLine[];
    charges: readonly SplitCalcCharge[];
    modes: Readonly<Record<string, SplitChargeMode>>;
    rate: number;
    currency: SupplierCurrencyDTO;
}): { a: AmendTotals; b: AmendTotals; goodsA: number; goodsB: number; chargeShares: Array<{ slug: string; a: number; b: number }> } {
    const moved = (line: SplitCalcLine) => (Number.isFinite(line.splitQty) && line.splitQty > 0 ? Math.min(line.splitQty, line.effectiveQty) : 0);
    const goodsB = round2(input.lines.reduce((sum, line) => sum + moved(line) * line.unitPrice, 0));
    const goodsA = round2(input.lines.reduce((sum, line) => sum + (line.effectiveQty - moved(line)) * line.unitPrice, 0));
    const decimals = currencyDecimals(input.currency);
    const chargeShares: Array<{ slug: string; a: number; b: number }> = [];
    const chargesA: AmendCalcCharge[] = [];
    const chargesB: AmendCalcCharge[] = [];
    for (const { slug, ...charge } of input.charges) {
        if (charge.charge_type === "PERCENT" || slug === undefined) {
            // A percent charge applies to each PO on its own value (BR28); a charge without a slug stays on PO A.
            chargesA.push(charge);
            if (charge.charge_type === "PERCENT") chargesB.push(charge);
            continue;
        }
        const share = splitFixedCharge(charge.fixed_amount ?? 0, input.modes[slug] ?? "KEEP_ON_A", goodsA, goodsB, decimals);
        chargeShares.push({ slug, ...share });
        chargesA.push({ ...charge, fixed_amount: share.a });
        chargesB.push({ ...charge, fixed_amount: share.b });
    }
    const totals = (goods: number, charges: readonly AmendCalcCharge[]) => calculateAmendTotals([{ effectiveQty: 1, unitPrice: goods }], charges, input.rate);
    return { a: totals(goodsA, chargesA), b: totals(goodsB, chargesB), goodsA, goodsB, chargeShares };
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

/** BB50, ui.md U20: the terms of PO B must add up to its payable. The server compares `round2(sum)` with the payable (split-ab.apply.shared.ts). */
export const TERMS_B_SUM_RULE = "Total termin harus sama dengan nilai PO B";
export function termsTotalError(terms: ReadonlyArray<{ amount: number }>, payable: number): string | null {
    const sum = round2(terms.reduce((total, term) => total + term.amount, 0));
    return sum === round2(payable) ? null : TERMS_B_SUM_RULE;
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
