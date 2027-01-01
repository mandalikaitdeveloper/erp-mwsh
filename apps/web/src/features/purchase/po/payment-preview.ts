import { allocatePurchaseOrderPayments, type AllocationPaymentInput, type AllocationRemainderChoice, type AllocationResult } from "@erp/shared/purchase/po/payment/payment-allocation";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount } from "@/lib/utils/currency";

export type PaymentPreviewRow = { key: string; label: string; text: string };
/** The target of a new payment: the earliest open term, its 1-based position, and its remainder as a decimal string. */
export type PaymentTargetTerm = { slug: string; number: number; remaining: string };
export type PaymentChoiceInput = { choice?: AllocationRemainderChoice; dueDate?: string };

const NEW_PAYMENT_ID = "~new";
const minor = (value: string): number => Math.round(Number(value) * 100);
const day = (value: Date | string): string => (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
const instant = (value: Date | string): string => (typeof value === "string" ? value : value.toISOString());

type PaymentRun = { before: AllocationResult; after: AllocationResult };

/**
 * Runs the shared allocation without and with the new payment. `null` while the ledger is not loaded or the input is refused.
 * The choice is always set: a `null` choice on the new payment would apply the rule from before the release (BR10).
 */
function runAllocation(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string, choice: AllocationRemainderChoice = "KEEP"): PaymentRun | null {
    const terms = po.payment_terms ?? [];
    if (terms.length === 0 || po.payments === undefined || Number.isNaN(Number(amount)) || amount.trim() === "") return null;
    const termInputs = terms.map((term) => ({
        key: term.slug,
        planned_amount: term.planned_amount,
        planned_amount_idr: term.planned_amount_idr,
        created_by_payment_key: term.created_by_payment_slug ?? null,
    }));
    if (termInputs.some((term) => term.planned_amount === undefined || term.planned_amount_idr === undefined)) return null;

    const existing: AllocationPaymentInput[] = [];
    for (const payment of po.payments) {
        if (payment.status !== "ACTIVE") continue;
        const pinned = payment.source === "LEGACY" ? terms[(payment.term_index ?? 0) - 1]?.slug ?? null : null;
        if (payment.source === "LEGACY" && pinned === null) return null;
        existing.push({ id: payment.slug, source: payment.source, amount: payment.amount.toFixed(2), paid_on: day(payment.paid_on), created_at: instant(payment.created_at), legacy_term_key: pinned, remainder_choice: payment.remainder_choice ?? null });
    }
    // No `created_at`: the shared allocation sorts the new payment after every stored payment of the same `paid_on`.
    const added: AllocationPaymentInput = { id: NEW_PAYMENT_ID, source: "MANUAL", amount, paid_on: paidOn, legacy_term_key: null, remainder_choice: choice };
    const base = {
        terms: termInputs.map((term) => ({ ...term, planned_amount: (term.planned_amount ?? 0).toFixed(2), planned_amount_idr: (term.planned_amount_idr ?? 0).toFixed(2) })),
        exchange_rate: po.exchange_rate.toFixed(6),
    };
    try {
        return {
            before: allocatePurchaseOrderPayments({ ...base, payments: existing }),
            after: allocatePurchaseOrderPayments({ ...base, payments: [...existing, added], pending_payment_key: NEW_PAYMENT_ID }),
        };
    } catch {
        return null;
    }
}

/** po-payment-term BR1, BR2: the earliest open term in `sort_order`. `null` without one, or while the ledger is not loaded. UX only. */
export function paymentTargetTerm(po: ResponsePurchaseOrderDTO): PaymentTargetTerm | null {
    for (const [index, term] of (po.payment_terms ?? []).entries()) {
        if (term.paid_amount === undefined) return null;
        const remaining = minor(term.amount.toFixed(2)) - minor(term.paid_amount.toFixed(2));
        if (term.status !== "PAID" && remaining > 0) return { slug: term.slug, number: index + 1, remaining: (remaining / 100).toFixed(2) };
    }
    return null;
}

/** po-payment-term BR5: only an amount above 0 and below the target remainder has a remainder to place. */
export const needsRemainderChoice = (amount: string, target: PaymentTargetTerm | null): boolean =>
    target !== null && minor(amount) > 0 && minor(amount) < minor(target.remaining);

/** po-payment-term BR6: `MOVE` would send the remainder to a term that does not exist yet, so it needs a due date. */
export function needsNewTerm(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string): boolean {
    return (runAllocation(po, amount, paidOn, "MOVE")?.after.new_term ?? null) !== null;
}

/** Money of the new payment that no open term can take, as a decimal string (`0.00` when it all fits). `null` when it cannot be computed. */
export function paymentUnallocatedAmount(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string): string | null {
    return runAllocation(po, amount, paidOn)?.after.unallocated_amount ?? null;
}

/**
 * `Pratinjau alokasi`: the shared allocation run on the loaded terms with the new payment added. Display only; the
 * server result decides (FA01). Returns `null` while the ledger fields are not loaded, for an empty or too large amount,
 * and for data the allocation refuses.
 */
export function buildPaymentPreview(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string, input: PaymentChoiceInput = {}): PaymentPreviewRow[] | null {
    const run = runAllocation(po, amount, paidOn, input.choice);
    if (run === null || minor(run.after.unallocated_amount) > 0) return null;
    const { before, after } = run;
    const money = (cents: number): string => formatCurrencyAmount(cents / 100, po.currency);
    const rows: PaymentPreviewRow[] = [];
    after.terms.forEach((term, index) => {
        const prior = before.terms[index]!;
        const paidDelta = minor(term.paid_amount) - minor(prior.paid_amount);
        const amountDelta = minor(term.amount) - minor(prior.amount);
        let text: string | null = null;
        if (paidDelta > 0 && term.closed) text = `${money(paidDelta)} → Lunas${amountDelta < 0 ? `, termin menjadi ${money(minor(term.amount))}` : ""}`;
        else if (paidDelta > 0) text = `${money(paidDelta)} → Dibayar Sebagian, sisa ${money(minor(term.amount) - minor(term.paid_amount))}`;
        else if (amountDelta > 0) text = `bertambah ${money(amountDelta)} dari termin sebelumnya, menjadi ${money(minor(term.amount))}`;
        if (text !== null) rows.push({ key: term.key, label: `Termin ${index + 1}`, text });
    });
    if (after.new_term !== null) {
        const due = input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`).toLocaleDateString("id-ID", { timeZone: "UTC" }) : "belum diisi";
        rows.push({ key: "~new-term", label: `Termin ${after.terms.length + 1} (baru)`, text: `${money(minor(after.new_term.amount))}, jatuh tempo ${due}` });
    }
    return rows;
}
