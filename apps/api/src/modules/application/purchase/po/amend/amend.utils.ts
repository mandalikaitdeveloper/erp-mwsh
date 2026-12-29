import { Prisma } from "@prisma/client";
import { formatRatio, parseRatio, quantityInItemUnit } from "@erp/shared/lib/unit-ratio";
import { BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import { manualCancelCapacity, round2 } from "../../internal/purchase-order.shared.js";

const ZERO = new Prisma.Decimal(0);

export type ExistingAmendTerm = {
    slug: string;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
    percent_of_total: Prisma.Decimal;
    due_date: Date;
    status: "PAID" | "UNPAID";
    /** The part of `amount` that active payments cover; a term with `paid_amount > 0` is locked (BR13). */
    paid_amount: Prisma.Decimal;
    paid_at: Date | null;
    paid_by: string | null;
    sort_order: number;
};

export type AmendTermInput = { slug?: string; amount: number; due_date: Date };

/**
 * The incoming terms of a re-plan on a new supplier payable (T32 AC43, T34 Split A/B): a term with a payment keeps its amount;
 * every other term keeps its share of the unpaid part and takes the new unpaid part (`payable` minus the paid terms).
 */
export const replanUnpaidTermInputs = (
    existing: ReadonlyArray<Pick<ExistingAmendTerm, "slug" | "amount" | "due_date" | "paid_amount">>,
    payable: Prisma.Decimal,
): AmendTermInput[] => {
    const isPaid = (term: Pick<ExistingAmendTerm, "paid_amount">): boolean => term.paid_amount.greaterThan(0);
    const paidTotal = existing.filter(isPaid).reduce((sum, term) => sum.plus(term.amount), ZERO);
    const oldUnpaid = existing.filter((term) => !isPaid(term)).reduce((sum, term) => sum.plus(term.amount), ZERO);
    const newUnpaid = payable.minus(paidTotal);
    return existing.map((term) => ({
        slug: term.slug,
        amount: isPaid(term) || oldUnpaid.isZero() ? term.amount.toNumber() : newUnpaid.mul(term.amount).div(oldUnpaid).toDecimalPlaces(2).toNumber(),
        due_date: term.due_date,
    }));
};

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
// BR13 (termin tracking S1): a term with an allocated payment (paid_amount > 0) locks its nominal, IDR nominal, due date,
// and position; percent is derived. The last unlocked term in payload order absorbs the remainder in both currencies.
export function resolveAmendPaymentTerms(input: {
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    exchangeRate: Prisma.Decimal;
    existing: readonly ExistingAmendTerm[];
    incoming: readonly AmendTermInput[];
    newSlug: () => string;
}): ResolvedAmendTerm[] {
    const bySlug = new Map(input.existing.map((term) => [term.slug, term]));
    const isLocked = (term: ExistingAmendTerm): boolean => term.paid_amount.greaterThan(0);
    const paid = input.existing.filter(isLocked);
    for (const term of paid) {
        const position = input.incoming.findIndex((candidate) => candidate.slug === term.slug);
        const replacement = input.incoming[position];
        // The position is locked too: the allocation fills terms in order, so a paid term that moves would re-flow the payments.
        if (replacement === undefined || position !== term.sort_order || replacement.due_date.getTime() !== term.due_date.getTime()) {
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

    const isPaid = (term: AmendTermInput): boolean => term.slug !== undefined && bySlug.get(term.slug)?.paid_amount.greaterThan(0) === true;
    const lastUnpaidIndex = input.incoming.reduce((last, term, index) => (isPaid(term) ? last : index), -1);
    // Without an UNPAID term nothing can absorb a difference, in either currency.
    const paidTotalIdr = paid.reduce((sum, term) => sum.add(term.amount_idr), ZERO);
    if (lastUnpaidIndex < 0 && (!paidTotal.equals(input.totalAmount) || !paidTotalIdr.equals(input.totalAmountIdr))) {
        throw new BadRequestError("Total termin tidak sama dengan tagihan supplier", "PAYMENT_TERMS_TOTAL_MISMATCH");
    }

    const rows = input.incoming.map((term, index) => {
        const old = term.slug === undefined ? undefined : bySlug.get(term.slug);
        if (old !== undefined && isLocked(old)) return { term, old, amount: old.amount, amountIdr: old.amount_idr };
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

/**
 * The terms of PO A after a Split A/B (T34, QA BB22): when the supplier payable changed (in either currency), the unpaid terms are re-planned
 * on the new payable; otherwise, or without terms, `null` (the terms stay). The approve writes this result, and the proposal of a waiting
 * split shows it, so the two never differ.
 */
export const replanTermsOnPayableChange = (input: {
    existing: readonly ExistingAmendTerm[];
    current: { payable: Prisma.Decimal; payableIdr: Prisma.Decimal };
    next: { payable: Prisma.Decimal; payableIdr: Prisma.Decimal };
    exchangeRate: Prisma.Decimal;
    newSlug: () => string;
}): ResolvedAmendTerm[] | null => {
    const changed = !input.next.payable.equals(input.current.payable) || !input.next.payableIdr.equals(input.current.payableIdr);
    if (input.existing.length === 0 || !changed) return null;
    return resolveAmendPaymentTerms({
        totalAmount: input.next.payable, totalAmountIdr: input.next.payableIdr, exchangeRate: input.exchangeRate, existing: input.existing,
        incoming: replanUnpaidTermInputs(input.existing, input.next.payable), newSlug: input.newSlug,
    });
};

export type AmendQtyAllocation = {
    id: string;
    month: number;
    year: number;
    workOrderId: number;
    allocated: Prisma.Decimal;
    cancelled: Prisma.Decimal;
    // D9 (BR2): the running total of the allocation cancels in the PO line unit (BR10 reads it for the manual part and the cut capacity).
    cancelledLine: Prisma.Decimal;
};

/**
 * D9 (BR10, BR14, RB2): the part of a cut that one allocation can give, in the item unit. The cut never puts `allocated`
 * below the exact cancel of the allocation: `max(0, allocated − max(cancelled, ceil_p(exact)))`, with `exact` =
 * `cancelledLine × n / d` (factor 1 without a ratio) and `ceil_p` the round up to the stored precision (2 decimals, whole
 * for an FG item). A closed allocation (stored `cancelled` = `allocated`) gives 0, and the outer `max(0, …)` keeps a
 * closed allocation whose `cancelledLine` is above its share from a negative capacity.
 */
export function allocationCutCapacity(
    allocation: Pick<AmendQtyAllocation, "allocated" | "cancelled" | "cancelledLine">,
    ratio?: { n: Prisma.Decimal; d: Prisma.Decimal },
    precision?: { itemType: "FG" | "RM" },
): Prisma.Decimal {
    if (allocation.cancelled.greaterThanOrEqualTo(allocation.allocated)) return ZERO;
    const exact = ratio === undefined
        ? parseRatio(allocation.cancelledLine.toFixed())
        : quantityInItemUnit(allocation.cancelledLine.toFixed(), { n: ratio.n.toFixed(), d: ratio.d.toFixed() });
    const scale = precision?.itemType === "FG" ? 1n : 100n;
    // `exact` is not negative (CHECK cancelled_line_qty >= 0), so this is the ceiling in units of 1 / scale.
    const roundedUp = new Prisma.Decimal(((exact.n * scale + exact.d - 1n) / exact.d).toString()).div(scale.toString());
    return Prisma.Decimal.max(allocation.allocated.minus(Prisma.Decimal.max(allocation.cancelled, roundedUp)), ZERO);
}

export type AmendQtyPlan = {
    manualQty: Prisma.Decimal;
    // Allocations whose allocated_qty changes; a row that reaches 0 is listed in `removed` instead.
    allocations: Array<{ id: string; allocated: Prisma.Decimal }>;
    removed: string[];
};

/**
 * BR8, BR15: the part of a cut that comes from the allocations, moved from the line unit to the item unit in exact
 * fraction math (no Decimal division). The result must keep the item precision, or the cut is refused with 422 before any write.
 */
function restInItemUnit(
    rest: Prisma.Decimal,
    ratio: { n: Prisma.Decimal; d: Prisma.Decimal },
    precision: NonNullable<Parameters<typeof planAmendLineQuantity>[0]["precision"]> | undefined,
): Prisma.Decimal {
    if (precision === undefined) throw new Error("planAmendLineQuantity: a ratio needs the item precision");
    const exact = quantityInItemUnit(rest.toFixed(), { n: ratio.n.toFixed(), d: ratio.d.toFixed() });
    const scale = precision.itemType === "FG" ? 1n : 100n;
    if ((exact.n * scale) % exact.d !== 0n) {
        const rule = precision.itemType === "FG" ? "bilangan bulat" : "paling banyak 2 desimal";
        const message = `Pengurangan qty mengambil ${rest.toFixed()} dari alokasi Work Order = ${formatRatio(exact)} ${precision.itemUnitName}; jumlah dalam satuan item harus ${rule}`;
        throw new ValidationError(message, [{ path: precision.path, message }]);
    }
    return new Prisma.Decimal(exact.n.toString()).div(exact.d.toString());
}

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
    // BR8: the frozen line ratio n/d (item-unit quantity of 1 line unit). The ordered and manual quantities are in the
    // line unit; the allocations are in the item unit. Without it the line unit is the item unit.
    ratio?: { n: Prisma.Decimal; d: Prisma.Decimal };
    // BR15: the precision of the item-unit quantity (FG whole, RM 2 decimals). Required with `ratio`; the refusal names `path`.
    precision?: { itemType: "FG" | "RM"; itemUnitName: string; path: Array<string | number> };
}): AmendQtyPlan {
    const delta = input.next.minus(input.ordered);
    if (delta.greaterThanOrEqualTo(0)) return { manualQty: input.manual.plus(delta), allocations: [], removed: [] };

    // BR10: the line cancel is in the line unit, so only the allocation cancels in the line unit (`cancelledLine`) leave it; the manual part is not below 0.
    const allocationCancelledLine = input.allocations.reduce((sum, row) => sum.plus(row.cancelledLine), ZERO);
    const manualActive = manualCancelCapacity({ manual_qty: input.manual, cancelled_qty: input.cancelled }, allocationCancelledLine);
    let rest = delta.negated();
    const fromManual = Prisma.Decimal.min(rest, manualActive);
    rest = rest.minus(fromManual);
    // What is left is cut from the allocations, so it moves to the item unit.
    if (input.ratio !== undefined && rest.greaterThan(0)) rest = restInItemUnit(rest, input.ratio, input.precision);

    const allocations: AmendQtyPlan["allocations"] = [];
    const removed: string[] = [];
    const newestFirst = [...input.allocations].sort((left, right) =>
        right.year - left.year || right.month - left.month || right.workOrderId - left.workOrderId);
    for (const row of newestFirst) {
        if (rest.lessThanOrEqualTo(0)) break;
        const take = Prisma.Decimal.min(rest, allocationCutCapacity(row, input.ratio, input.precision));
        if (take.lessThanOrEqualTo(0)) continue;
        rest = rest.minus(take);
        const allocated = row.allocated.minus(take);
        if (allocated.equals(0)) removed.push(row.id);
        else allocations.push({ id: row.id, allocated });
    }
    if (rest.greaterThan(0)) {
        // BR10: the cut is above the manual part plus the cut capacity of the allocations; nothing is written yet.
        const message = "Qty tidak dapat dikurangi sebanyak itu: sisa qty manual dan alokasi Work Order yang belum dibatalkan tidak cukup";
        throw new ValidationError(message, input.precision === undefined ? undefined : [{ path: input.precision.path, message }]);
    }
    return { manualQty: input.manual.minus(fromManual), allocations, removed };
}
