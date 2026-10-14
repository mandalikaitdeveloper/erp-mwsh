import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../../lib/errors.js";

const round2 = (value: Prisma.Decimal): Prisma.Decimal => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const ZERO = new Prisma.Decimal(0);

export type ExistingAmendTerm = {
    slug: string;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
    percent_of_total: Prisma.Decimal;
    due_date: Date;
    status: "PAID" | "UNPAID";
    paid_at: Date | null;
    paid_by: string | null;
    sort_order: number;
};

export type AmendTermInput = { slug?: string; amount: number; due_date: Date };

export type ResolvedAmendTerm = {
    slug: string;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    percentOfTotal: Prisma.Decimal;
    dueDate: Date;
    sortOrder: number;
    status: "PAID" | "UNPAID";
    paidAt: Date | null;
    paidBy: string | null;
};

// totalAmount here is the supplier payable (goods + supplier-billed charges), not the cash-out total.
// BR-15 (revised): PAID terms lock their nominal, IDR nominal and due date; percent is derived.
// The last UNPAID term in payload order absorbs the remainder in both currencies.
export function resolveAmendPaymentTerms(input: {
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    exchangeRate: Prisma.Decimal;
    existing: readonly ExistingAmendTerm[];
    incoming: readonly AmendTermInput[];
    newSlug: () => string;
}): ResolvedAmendTerm[] {
    const bySlug = new Map(input.existing.map((term) => [term.slug, term]));
    const paid = input.existing.filter((term) => term.status === "PAID");
    for (const term of paid) {
        const replacement = input.incoming.find((candidate) => candidate.slug === term.slug);
        if (replacement === undefined || replacement.due_date.getTime() !== term.due_date.getTime()) {
            throw new BadRequestError("Termin pembayaran yang sudah dibayar tidak dapat diubah", "PAID_PAYMENT_TERM_LOCKED");
        }
        if (!new Prisma.Decimal(replacement.amount).equals(term.amount)) {
            throw new BadRequestError("Nominal termin yang sudah dibayar tidak dapat berubah", "PAID_PAYMENT_TERM_AMOUNT_LOCKED");
        }
    }
    if (input.incoming.length === 0) return [];

    const paidTotal = paid.reduce((sum, term) => sum.add(term.amount), ZERO);
    if (input.totalAmount.lessThan(paidTotal)) {
        throw new BadRequestError("Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar", "AMEND_TOTAL_BELOW_PAID");
    }

    const isPaid = (term: AmendTermInput): boolean => term.slug !== undefined && bySlug.get(term.slug)?.status === "PAID";
    const lastUnpaidIndex = input.incoming.reduce((last, term, index) => (isPaid(term) ? last : index), -1);
    // Without an UNPAID term nothing can absorb a difference, in either currency.
    const paidTotalIdr = paid.reduce((sum, term) => sum.add(term.amount_idr), ZERO);
    if (lastUnpaidIndex < 0 && (!paidTotal.equals(input.totalAmount) || !paidTotalIdr.equals(input.totalAmountIdr))) {
        throw new BadRequestError("Total termin tidak sama dengan tagihan supplier", "PAYMENT_TERMS_TOTAL_MISMATCH");
    }

    const rows = input.incoming.map((term, index) => {
        const old = term.slug === undefined ? undefined : bySlug.get(term.slug);
        if (old?.status === "PAID") return { term, old, amount: old.amount, amountIdr: old.amount_idr };
        if (index === lastUnpaidIndex) return { term, old, amount: ZERO, amountIdr: ZERO };
        const amount = round2(new Prisma.Decimal(term.amount));
        return { term, old, amount, amountIdr: round2(amount.mul(input.exchangeRate)) };
    });
    if (lastUnpaidIndex >= 0) {
        const others = rows.filter((_, index) => index !== lastUnpaidIndex);
        const remainder = input.totalAmount.sub(others.reduce((sum, row) => sum.add(row.amount), ZERO));
        const remainderIdr = input.totalAmountIdr.sub(others.reduce((sum, row) => sum.add(row.amountIdr), ZERO));
        if (remainder.lessThanOrEqualTo(0) || remainderIdr.lessThan(0)) {
            throw new BadRequestError("Nominal termin melebihi tagihan supplier", "PAYMENT_TERMS_EXCEED_TOTAL");
        }
        const last = rows[lastUnpaidIndex]!;
        rows[lastUnpaidIndex] = { ...last, amount: remainder, amountIdr: remainderIdr };
    }

    return rows.map((row, sortOrder) => ({
        slug: row.old?.slug ?? input.newSlug(),
        amount: row.amount,
        amountIdr: row.amountIdr,
        percentOfTotal: input.totalAmount.isZero() ? ZERO : round2(row.amount.div(input.totalAmount).mul(100)),
        dueDate: row.term.due_date,
        sortOrder,
        status: row.old?.status ?? "UNPAID",
        paidAt: row.old?.paid_at ?? null,
        paidBy: row.old?.paid_by ?? null,
    }));
}
