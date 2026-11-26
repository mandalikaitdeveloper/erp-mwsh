import { Prisma } from "@prisma/client";
import { BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import { purchaseOrderNumberYyyymm, ManualPurchaseOrderNumberSchema } from "@erp/shared/purchase/po/po-date-rule";
import { round2 } from "../../internal/purchase-order.shared.js";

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

/** BR10: the manual PO number must carry the month of the new PO date (its `YYYYMM` part). */
export function assertManualNumberMonth(poNumber: string, poDate: Date): void {
    // BR6: a manual number takes six digits. The route validates it; a direct caller gets the same
    // 422 on po_number instead of the month check on the wrong input.
    if (!ManualPurchaseOrderNumberSchema.safeParse(poNumber).success) {
        const message = "Format nomor PO: PO-YYYYMM-NNNNNN";
        throw new ValidationError(message, [{ path: ["po_number"], message }]);
    }
    const period = `${poDate.getUTCFullYear()}${String(poDate.getUTCMonth() + 1).padStart(2, "0")}`;
    if (purchaseOrderNumberYyyymm(poNumber) === period) return;
    const message = "Bulan nomor PO harus sama dengan bulan Tanggal PO";
    throw new ValidationError(message, [{ path: ["po_number"], message }]);
}

/** The `NNNNNN` of a valid `PO-YYYYMM-NNNNNN` number, the sequence floor after a manual entry (BR10). */
export const manualNumberSequence = (poNumber: string): number => Number(poNumber.slice(10));

/**
 * BR8: the legacy four-digit form of the same sequence value, or null above 9999 (no such number
 * exists). The registry keeps retired rows too, so one lookup covers a current and a retired number.
 */
export function fourDigitPoNumber(poNumber: string): string | null {
    const value = manualNumberSequence(poNumber);
    return value <= 9999 ? `${poNumber.slice(0, 10)}${String(value).padStart(4, "0")}` : null;
}

export type AmendQtyAllocation = {
    id: string;
    month: number;
    year: number;
    workOrderId: number;
    allocated: Prisma.Decimal;
    cancelled: Prisma.Decimal;
};

export type AmendQtyPlan = {
    manualQty: Prisma.Decimal;
    // Allocations whose allocated_qty changes; a row that reaches 0 is listed in `removed` instead.
    allocations: Array<{ id: string; allocated: Prisma.Decimal }>;
    removed: string[];
};

/**
 * Split a new ordered quantity of an open PO line (hotfix 2026-11-04). A raise goes to the manual
 * quantity. A cut takes the uncancelled manual quantity first, then the PO allocations from the newest
 * Work Order. The Work Order rows themselves never change. The caller checks the lower bound first.
 */
export function planAmendLineQuantity(input: {
    ordered: Prisma.Decimal;
    cancelled: Prisma.Decimal;
    manual: Prisma.Decimal;
    allocations: readonly AmendQtyAllocation[];
    next: Prisma.Decimal;
}): AmendQtyPlan {
    const delta = input.next.minus(input.ordered);
    if (delta.greaterThanOrEqualTo(0)) return { manualQty: input.manual.plus(delta), allocations: [], removed: [] };

    const allocationCancelled = input.allocations.reduce((sum, row) => sum.plus(row.cancelled), ZERO);
    const manualActive = input.manual.minus(input.cancelled.minus(allocationCancelled));
    let rest = delta.negated();
    const fromManual = Prisma.Decimal.min(rest, Prisma.Decimal.max(manualActive, ZERO));
    rest = rest.minus(fromManual);

    const allocations: AmendQtyPlan["allocations"] = [];
    const removed: string[] = [];
    const newestFirst = [...input.allocations].sort((left, right) =>
        right.year - left.year || right.month - left.month || right.workOrderId - left.workOrderId);
    for (const row of newestFirst) {
        if (rest.lessThanOrEqualTo(0)) break;
        const take = Prisma.Decimal.min(rest, row.allocated.minus(row.cancelled));
        if (take.lessThanOrEqualTo(0)) continue;
        rest = rest.minus(take);
        const allocated = row.allocated.minus(take);
        if (allocated.equals(0)) removed.push(row.id);
        else allocations.push({ id: row.id, allocated });
    }
    if (rest.greaterThan(0)) throw new Error("planAmendLineQuantity: the cut is larger than the active quantity");
    return { manualQty: input.manual.minus(fromManual), allocations, removed };
}
