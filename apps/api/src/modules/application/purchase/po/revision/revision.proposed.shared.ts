import { Prisma } from "@prisma/client";
import type { PurchaseOrderRevisionPrintModelDTO, PurchaseOrderRevisionSplitReadDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import {
    calculatePurchaseOrderPaymentTerms,
    calculatePurchaseOrderTotals,
    round2,
    type ChargeInput,
} from "../../internal/purchase-order.shared.js";
import type { PurchaseOrderView, ViewCharge, ViewLine, ViewTerm } from "./revision.compare.shared.js";
import type { StoredSplitRequest } from "./revision.classify.shared.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import { replanTermsOnPayableChange, type ExistingAmendTerm } from "../amend/amend.utils.js";
import { planSplitCharges } from "./split-ab.charges.shared.js";

// The state of a PO after a revision, computed in memory for the read (transaction-control flow.md → Compare view; api.md → Revision
// read, `proposed` and `split`). Nothing here reads or writes the database: the reader loads the lookups and passes them in. The
// real writers (`runAmend`, `applySplit`) stay the authority; this file only shows what they would store.

type ChargeCategory = NonNullable<ViewCharge["category"]>;
const ZERO = new Prisma.Decimal(0);

/** The lookups of a request: unit names by id, and charge categories by slug (wire rows) and by id (stored `before` rows). */
export type ProposalLookups = {
    unitNames: ReadonlyMap<number, string>;
    categoriesBySlug: ReadonlyMap<string, ChargeCategory>;
    categoriesById: ReadonlyMap<number, ChargeCategory>;
};

type Rec = Record<string, unknown>;
const asRec = (value: unknown): Rec => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : {});
const asRows = (value: unknown): Rec[] => (Array.isArray(value) ? value.map(asRec) : []);
const asDay = (value: unknown): string | null => (typeof value === "string" ? value.slice(0, 10) : null);
const money = (value: Prisma.Decimal): number => value.toNumber();

const inputOf = (charge: ViewCharge): ChargeInput => ({
    label: charge.label,
    charge_type: charge.charge_type,
    ...(charge.percent_value === null ? {} : { percent_value: charge.percent_value }),
    ...(charge.charge_type === "FIXED" ? { fixed_amount: charge.amount } : {}),
    category: charge.category,
});

/** The lines of a view as the totals function reads them: the open quantity (ordered − cancelled) at the unit price. */
const goodsLines = (lines: readonly ViewLine[]) =>
    lines.map((line) => ({ orderedQty: new Prisma.Decimal(line.ordered_qty).minus(line.cancelled_qty), unitPrice: new Prisma.Decimal(line.unit_price) }));

/** The view with its totals and charge amounts computed from its lines and the given charge inputs (the same function as the writers). */
const withTotals = (view: PurchaseOrderView, inputs: readonly ChargeInput[]): PurchaseOrderView => {
    const totals = calculatePurchaseOrderTotals(goodsLines(view.lines), new Prisma.Decimal(view.header.exchange_rate), [...inputs]);
    return {
        ...view,
        header: {
            ...view.header,
            subtotal_amount: money(totals.subtotalAmount),
            total_amount: money(totals.totalAmount),
            supplier_payable_amount: money(totals.supplierPayableAmount),
        },
        charges: totals.resolvedCharges.map((charge, index): ViewCharge => ({
            id: view.charges[index]?.id ?? `new-${index}`,
            label: charge.label,
            charge_type: charge.chargeType,
            percent_value: charge.percentValue === null ? null : charge.percentValue.toNumber(),
            amount: money(charge.amount),
            category: { id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy },
        })),
    };
};

/**
 * Applies the fields of a stored `AMEND` request (`after`, or the `before` values of a closed row) to a view. The keys are the ones of
 * `buildAmendRequest`. The totals and the charge amounts follow the lines, the charges, and the rate; the payment terms change only when
 * the request carries them. A number change shows its mode, because the number comes from the series at the approve.
 */
export const applyAmendFields = (base: PurchaseOrderView, fields: Rec, lookups: ProposalLookups): PurchaseOrderView => {
    let view: PurchaseOrderView = { ...base, header: { ...base.header }, lines: base.lines.map((line) => ({ ...line })), charges: [...base.charges], terms: [...base.terms] };
    let recompute = false;
    const { header } = view;
    if ("expected_delivery_date" in fields) header.expected_delivery_date = asDay(fields.expected_delivery_date);
    if ("po_date" in fields) header.po_date = asDay(fields.po_date) ?? header.po_date;
    if ("po_number_change" in fields) {
        const change = fields.po_number_change;
        const mode = asRec(change);
        header.po_number = typeof change === "string" || change === null ? change : mode.mode === "MANUAL" ? `Urutan ${String(asRec(mode.sequence).value ?? mode.sequence)}` : "Otomatis";
    }
    if (typeof fields.currency === "string") { header.currency = fields.currency; recompute = true; }
    if (typeof fields.exchange_rate === "number") { header.exchange_rate = fields.exchange_rate; recompute = true; }
    if (typeof fields.vat_exempt === "boolean") header.vat_exempt = fields.vat_exempt;
    if (typeof fields.no_additional_charges === "boolean") header.no_additional_charges = fields.no_additional_charges;
    for (const row of asRows(fields.items)) {
        const line = view.lines.find((candidate) => candidate.slug === row.line_slug);
        if (line === undefined) continue;
        if (typeof row.unit_price === "number") line.unit_price = row.unit_price;
        if (typeof row.ordered_qty === "number") line.ordered_qty = row.ordered_qty;
        if (typeof row.unit_id === "number") line.unit = lookups.unitNames.get(row.unit_id) ?? line.unit;
        recompute = true;
    }
    let inputs = view.charges.map(inputOf);
    if (Array.isArray(fields.charges)) {
        recompute = true;
        view = { ...view, charges: asRows(fields.charges).map((row, index): ViewCharge => {
            const category = typeof row.category_slug === "string" ? lookups.categoriesBySlug.get(row.category_slug) : typeof row.category_id === "number" ? lookups.categoriesById.get(row.category_id) : undefined;
            const percent = row.percent_value === null || row.percent_value === undefined ? null : Number(row.percent_value);
            // D07: a stored request names a category that exists (the FK restricts a delete); a default would change the totals.
            if (category === undefined) throw new Error(`The stored request names a charge category that the lookups do not hold (charge ${index})`);
            return {
                id: base.charges[index]?.id ?? `new-${index}`,
                label: typeof row.label === "string" ? row.label : "",
                charge_type: row.charge_type === "PERCENT" ? "PERCENT" : "FIXED",
                percent_value: row.charge_type === "PERCENT" ? percent : null,
                amount: Number(row.fixed_amount ?? row.amount ?? 0),
                category,
            };
        }) };
        inputs = view.charges.map(inputOf);
    }
    if (recompute) view = withTotals(view, inputs);
    if (Array.isArray(fields.payment_terms)) {
        const payable = new Prisma.Decimal(view.header.supplier_payable_amount);
        view = { ...view, terms: asRows(fields.payment_terms).map((row, index): ViewTerm => ({
            id: base.terms[index]?.id ?? `new-${index}`,
            percent_of_total: payable.isZero() ? 0 : money(round2(new Prisma.Decimal(Number(row.amount ?? 0)).div(payable).mul(100))),
            due_date: asDay(row.due_date) ?? "",
            amount: Number(row.amount ?? 0),
        })) };
    }
    return view;
};

/** The cancel of the open quantity (BR23): each cancellation raises the cancelled quantity of its line, and the totals follow the open quantity. */
export const applyCancelFields = (base: PurchaseOrderView, cancellations: unknown): PurchaseOrderView => {
    const lines = base.lines.map((line) => ({ ...line }));
    for (const row of asRows(cancellations)) {
        const line = lines.find((candidate) => candidate.slug === row.item_slug);
        if (line !== undefined) line.cancelled_qty = new Prisma.Decimal(line.cancelled_qty).plus(Number(row.cancel_qty ?? 0)).toNumber();
    }
    return withTotals({ ...base, lines }, base.charges.map(inputOf));
};

/** The slug and the name of each charge category by id: a print charge row names its category (T74 follow-up 1). */
export type CategoryNames = ReadonlyMap<number, { slug: string; name: string }>;
/**
 * An applied split is rebuilt from its before_snapshot. The category of a charge there can be deleted later, once no current charge
 * uses it (charge-category.service.ts remove). Then the slug and the name are null; treatment and billed_by stay from the snapshot.
 */
const categoryNameOf = (names: CategoryNames, categoryId: number): { slug: string | null; name: string | null } => {
    const found = names.get(categoryId);
    return found ?? { slug: null, name: null };
};

/** The print model of a state: header, lines, charges, payment terms (data.md → Snapshot shape, with numbers as numbers). */
export const printModelOf = (view: PurchaseOrderView, names: CategoryNames): PurchaseOrderRevisionPrintModelDTO => ({
    header: { ...view.header, supplier_name: view.supplier_name },
    lines: view.lines.map((line) => ({
        line_slug: line.slug, item_name: line.item_name, unit: line.unit, ordered_qty: line.ordered_qty, cancelled_qty: line.cancelled_qty, unit_price: line.unit_price,
        line_total: money(round2(new Prisma.Decimal(line.ordered_qty).minus(line.cancelled_qty).mul(line.unit_price))),
    })),
    charges: view.charges.map((charge) => {
        const category = categoryNameOf(names, charge.category.id);
        return {
            label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value, amount: charge.amount,
            category_slug: category.slug, category_name: category.name, treatment: charge.category.treatment, billed_by: charge.category.billed_by,
        };
    }),
    payment_terms: view.terms.map((term) => ({ percent_of_total: term.percent_of_total, due_date: term.due_date, amount: term.amount })),
});

// ---------------------------------------------------------------------------------------------------------------------------
// The split (BR24, BR25, BR28; flow.md → Split, steps 3 to 6)
// ---------------------------------------------------------------------------------------------------------------------------

export type SplitProposal = {
    /** PO A after the split (the part of PO A that stays). */
    a: PurchaseOrderView;
    /** The split read of the response, without `proposed_b`. */
    read: Omit<PurchaseOrderRevisionSplitReadDTO, "proposed_b">;
    /** PO B as the approve would create it. */
    b: PurchaseOrderView;
};

const line2 = (value: Prisma.Decimal): string => value.toFixed(2);

/** The stored terms of PO A, with the payments that lock them, and its stored supplier payable in both currencies (the inputs of the approve rule). */
export type CurrentTermsOfA = { rows: readonly ExistingAmendTerm[]; payable: Prisma.Decimal; payableIdr: Prisma.Decimal };

/**
 * The terms of PO A after the split, from the same rule as the approve. A re-plan that the approve would refuse (a payable below the paid
 * terms) keeps the stored terms in the read, so the read never fails where the approve answers its own 400.
 */
const replannedTermsOfA = (
    a: PurchaseOrderView,
    current: CurrentTermsOfA,
    next: { payable: Prisma.Decimal; payableIdr: Prisma.Decimal },
    exchangeRate: Prisma.Decimal,
): ViewTerm[] => {
    try {
        const resolved = replanTermsOnPayableChange({
            existing: current.rows, current: { payable: current.payable, payableIdr: current.payableIdr }, next, exchangeRate, newSlug: () => "new",
        });
        if (resolved === null) return a.terms;
        return resolved.map((term, index): ViewTerm => ({
            id: a.terms[index]?.id ?? `new-${index}`, percent_of_total: money(term.percentOfTotal), due_date: term.dueDate.toISOString().slice(0, 10), amount: money(term.amount),
        }));
    } catch (error) {
        if (error instanceof BadRequestError) return a.terms;
        throw error;
    }
};

/**
 * The effect of a stored split request on the state `base` of PO A: the quantities of both POs, the FIXED charge choices through
 * `planSplitCharges` (the function of the approve), both totals, and the terms of PO B. `chargeSlugById` names a charge row; an id
 * that no row holds any more (an applied split rewrites the charges of PO A) stays as its own name. `numbers` holds the number of PO A
 * after the split and the number of PO B; a waiting split knows only the number of PO A (the first split adds the letter `A`).
 */
export const planSplitProposal = (
    base: PurchaseOrderView,
    request: StoredSplitRequest,
    chargeSlugById: ReadonlyMap<string, string>,
    numbers: { a: string | null; b: string | null },
    /** The stored terms of PO A and its supplier payable in IDR (a waiting split only). Without it the terms of PO A stay as `base` holds them. */
    currentTermsA?: CurrentTermsOfA,
): SplitProposal => {
    const { a: numberA, b: childNumber } = numbers;
    const movedBySlug = new Map(request.lines.map((row) => [row.line_slug, new Prisma.Decimal(row.quantity)] as const));
    const movedOf = (line: ViewLine): Prisma.Decimal => (line.slug === null ? ZERO : movedBySlug.get(line.slug) ?? ZERO);
    const valueOf = (qty: (line: ViewLine) => Prisma.Decimal): Prisma.Decimal =>
        round2(base.lines.reduce((sum, line) => sum.plus(qty(line).mul(line.unit_price)), ZERO));
    const goods = {
        a: valueOf((line) => new Prisma.Decimal(line.ordered_qty).minus(line.cancelled_qty).minus(movedOf(line))),
        b: valueOf((line) => movedOf(line)),
    };
    const modes = new Map(request.charges.map((choice) => [choice.charge_id, choice.mode] as const));

    const inputsA: ChargeInput[] = [];
    const inputsB: ChargeInput[] = [];
    const charges = base.charges.map((charge): PurchaseOrderSplitCharge => {
        const { category } = charge;
        const plan = planSplitCharges([{
            id: charge.id, label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value === null ? null : new Prisma.Decimal(charge.percent_value),
            amount: new Prisma.Decimal(charge.amount), category_id: category.id, treatment: category.treatment, billed_by: category.billed_by,
        }], modes, goods);
        inputsA.push(...plan.forA);
        inputsB.push(...plan.forB);
        const percent = charge.charge_type === "PERCENT" ? new Prisma.Decimal(charge.percent_value ?? 0) : null;
        const amountOn = (inputs: ChargeInput[], goodsValue: Prisma.Decimal): number =>
            percent !== null ? money(round2(goodsValue.mul(percent).div(100))) : inputs[0]?.fixed_amount ?? 0;
        return {
            charge_slug: chargeSlugById.get(charge.id) ?? charge.id, label: charge.label, charge_type: charge.charge_type,
            mode: percent !== null ? null : modes.get(charge.id) ?? "KEEP_ON_A",
            amount_a: amountOn(plan.forA, goods.a), amount_b: amountOn(plan.forB, goods.b),
        };
    });

    const a = withTotals({
        ...base,
        header: { ...base.header, po_number: numberA },
        lines: base.lines.map((line) => ({ ...line, ordered_qty: new Prisma.Decimal(line.ordered_qty).minus(movedOf(line)).toNumber() })),
    }, inputsA);
    // QA BB22: the approve re-plans the unpaid terms of PO A on its new payable (`replanTermsOnPayableChange`), so the proposal shows them too.
    const rateA = new Prisma.Decimal(base.header.exchange_rate);
    const totalsA = calculatePurchaseOrderTotals(goodsLines(a.lines), rateA, [...inputsA]);
    const termsA = currentTermsA === undefined ? a.terms : replannedTermsOfA(a, currentTermsA, { payable: totalsA.supplierPayableAmount, payableIdr: totalsA.supplierPayableAmountIdr }, rateA);
    const aWithTerms: PurchaseOrderView = { ...a, terms: termsA };
    const movedLines = base.lines.filter((line) => movedOf(line).greaterThan(0)).map((line): ViewLine => ({ ...line, ordered_qty: movedOf(line).toNumber(), cancelled_qty: 0 }));
    const b = withTotals({ ...base, header: { ...base.header, po_number: childNumber }, lines: movedLines, charges: [], terms: [] }, inputsB);

    const payableB = new Prisma.Decimal(b.header.supplier_payable_amount);
    const rate = new Prisma.Decimal(base.header.exchange_rate);
    const dayOf = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
    let termsB: PurchaseOrderSplitTerm[];
    if (request.terms_b.mode === "MANUAL") {
        termsB = request.terms_b.payment_terms.map((term) => ({
            percent_of_total: payableB.isZero() ? 0 : money(round2(new Prisma.Decimal(term.amount).div(payableB).mul(100))), due_date: dayOf(term.due_date), amount: term.amount,
        }));
    } else {
        termsB = calculatePurchaseOrderPaymentTerms(
            { amount: payableB, amountIdr: round2(payableB.mul(rate)) },
            base.terms.map((term) => ({ percent_of_total: term.percent_of_total, due_date: dayOf(term.due_date) })),
        ).map((term) => ({ percent_of_total: money(term.percentOfTotal), due_date: term.dueDate, amount: money(term.amount) }));
    }
    const bWithTerms: PurchaseOrderView = { ...b, terms: termsB.map((term, index) => ({ id: `b-${index}`, percent_of_total: term.percent_of_total, due_date: term.due_date.toISOString().slice(0, 10), amount: term.amount })) };

    return {
        a: aWithTerms, b: bWithTerms,
        read: {
            lines: request.lines.flatMap((row) => {
                const line = base.lines.find((candidate) => candidate.slug === row.line_slug);
                return line === undefined ? [] : [{
                    item_slug: row.line_slug, item_name: line.item_name, unit: line.unit,
                    quantity_a: line2(new Prisma.Decimal(line.ordered_qty).minus(row.quantity)), quantity_b: line2(new Prisma.Decimal(row.quantity)),
                }];
            }),
            charges,
            terms_b_mode: request.terms_b.mode,
            terms_b: termsB,
        },
    };
};

type PurchaseOrderSplitCharge = PurchaseOrderRevisionSplitReadDTO["charges"][number];
type PurchaseOrderSplitTerm = PurchaseOrderRevisionSplitReadDTO["terms_b"][number];
