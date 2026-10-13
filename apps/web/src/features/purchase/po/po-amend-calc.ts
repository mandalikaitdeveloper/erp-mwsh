// Preview only: the server recomputes every amount. Rounding mirrors po.service.ts
// (subtotal rounded once, each charge rounded, IDR rounded per part, half-up to 2 dp).
export const round2 = (value: number): number => {
    const sign = value < 0 ? -1 : 1;
    return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
};

export type AmendCalcLine = { effectiveQty: number; unitPrice: number };
export type AmendCalcCharge = { charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number };
export type AmendTotals = { subtotal: number; chargeTotal: number; total: number; totalIdr: number };

export function calculateAmendTotals(lines: readonly AmendCalcLine[], charges: readonly AmendCalcCharge[], rate: number): AmendTotals {
    const subtotal = round2(lines.reduce((sum, line) => sum + line.effectiveQty * line.unitPrice, 0));
    const subtotalIdr = round2(subtotal * rate);
    const amounts = charges.map((charge) => round2(charge.charge_type === "PERCENT" ? subtotal * (charge.percent_value ?? 0) / 100 : charge.fixed_amount ?? 0));
    const chargeTotal = round2(amounts.reduce((sum, amount) => sum + amount, 0));
    const chargeTotalIdr = round2(amounts.reduce((sum, amount) => sum + round2(amount * rate), 0));
    return { subtotal, chargeTotal, total: round2(subtotal + chargeTotal), totalIdr: round2(subtotalIdr + chargeTotalIdr) };
}

// `input` keeps the raw text the user is typing (e.g. "1500,") so decimals survive re-renders.
export type AmendTermRow = { slug?: string; amount: number; due_date: string; locked: boolean; input?: string };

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

export function summarizeAmendTerms(terms: ReadonlyArray<{ amount: number; locked: boolean }>, total: number): { paidTotal: number; percentages: number[]; error: string | null } {
    const paidTotal = round2(terms.filter((term) => term.locked).reduce((sum, term) => sum + term.amount, 0));
    const percentages = terms.map((term) => (total > 0 ? round2((term.amount / total) * 100) : 0));
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    const error = terms.some((term) => !Number.isFinite(term.amount)) ? "Nominal termin tidak valid"
        : total < paidTotal ? "Total baru lebih kecil dari nominal yang sudah dibayar"
        : lastUnlocked >= 0 && (terms[lastUnlocked]?.amount ?? 0) <= 0 ? "Nominal termin melebihi total PO"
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
