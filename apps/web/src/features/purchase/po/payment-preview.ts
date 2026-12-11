import { allocatePurchaseOrderPayments, type AllocationPaymentInput, type AllocationResult } from "@erp/shared/purchase/po/payment/payment-allocation";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount } from "@/lib/utils/currency";

export type PaymentPreviewRow = { key: string; label: string; text: string };

const minor = (value: string): number => Math.round(Number(value) * 100);
const day = (value: Date | string): string => (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
const instant = (value: Date | string): string => (typeof value === "string" ? value : value.toISOString());


type PaymentRun = { before: AllocationResult; after: AllocationResult };

/** Runs the shared allocation without and with the new payment. `null` while the ledger is not loaded or the input is refused. */
function runAllocation(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string): PaymentRun | null {
    const terms = po.payment_terms ?? [];
    if (terms.length === 0 || po.payments === undefined || Number.isNaN(Number(amount)) || amount.trim() === "") return null;
    const termInputs = terms.map((term) => ({ key: term.slug, planned_amount: term.planned_amount, planned_amount_idr: term.planned_amount_idr }));
    if (termInputs.some((term) => term.planned_amount === undefined || term.planned_amount_idr === undefined)) return null;

    const existing: AllocationPaymentInput[] = [];
    for (const payment of po.payments) {
        if (payment.status !== "ACTIVE") continue;
        const pinned = payment.source === "LEGACY" ? terms[(payment.term_index ?? 0) - 1]?.slug ?? null : null;
        if (payment.source === "LEGACY" && pinned === null) return null;
        existing.push({ id: payment.slug, source: payment.source, amount: payment.amount.toFixed(2), paid_on: day(payment.paid_on), created_at: instant(payment.created_at), legacy_term_key: pinned });
    }
    // No `created_at`: the shared allocation sorts the new payment after every stored payment of the same `paid_on`.
    const added: AllocationPaymentInput = { id: "~new", source: "MANUAL", amount, paid_on: paidOn, legacy_term_key: null };
    const base = {
        terms: termInputs.map((term) => ({ key: term.key, planned_amount: (term.planned_amount ?? 0).toFixed(2), planned_amount_idr: (term.planned_amount_idr ?? 0).toFixed(2) })),
        exchange_rate: po.exchange_rate.toFixed(6),
    };
    try {
        return {
            before: allocatePurchaseOrderPayments({ ...base, payments: existing }),
            after: allocatePurchaseOrderPayments({ ...base, payments: [...existing, added] }),
        };
    } catch {
        return null;
    }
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
export function buildPaymentPreview(po: ResponsePurchaseOrderDTO, amount: string, paidOn: string): PaymentPreviewRow[] | null {
    const run = runAllocation(po, amount, paidOn);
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
    return rows;
}
