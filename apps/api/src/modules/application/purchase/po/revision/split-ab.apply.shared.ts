import { Prisma } from "@prisma/client";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseSplitChargeModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { ConflictError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseTotalsWithinBounds,
    calculatePurchaseOrderPaymentTerms,
    calculatePurchaseOrderTotals,
    createChargesAndPaymentTerms,
    derivePurchaseOrderStatusFromDb,
    isNumberTakenError,
    lineSnapshot,
    lockPurchaseOrderItems,
    makeSlug,
    reallocatePurchaseOrderTerms,
    round2,
    stalePurchaseOrder,
    type LockedPurchaseOrderRow,
    type ResolvedPaymentTerm,
} from "../../internal/purchase-order.shared.js";
import { insertInitialPoEta } from "../../internal/purchase-order-eta.shared.js";
import { planAmendLineQuantity, replanUnpaidTermInputs, resolveAmendPaymentTerms, type AmendQtyPlan } from "../amend/amend.utils.js";
import { insertSignedDocument } from "../signed-document/signed-document.store.shared.js";
import type { ParsedSignedDocument } from "../signed-document/signed-document.upload.shared.js";
import { readPurchaseOrderSnapshot, type PurchaseOrderSnapshot } from "./revision.snapshot.shared.js";
import type { StoredSplitRequest } from "./revision.classify.shared.js";
import { planSplitCharges } from "./split-ab.charges.shared.js";
import { loadMovableQuantities } from "./split-ab.movable.shared.js";

// The Split A/B apply (T34; transaction-control README BR24–BR28, D19; flow.md → Split, Split numbering). The approve of a waiting
// `SPLIT` calls `applySplit` inside its transaction, after the family locks of N6 (step 4 locks every PO of the family, step 6 the
// WOs). Every guard runs again on the current data (BR22): a refusal is a `ValidationError` or a `ConflictError`, and the caller
// turns it into 409 `PO_REVISION_GUARD_FAILED`. The WO sum guard (N16) runs in the caller, after this function.

const PO_NUMBER_MAX = 20;
const FIRST_SUFFIX = "A";
const LAST_SUFFIX = "Z";
const ZERO = new Prisma.Decimal(0);
const iso = (value: Date): string => value.toISOString().slice(0, 10);

const letterLimit = (): ValidationError =>
    new ValidationError("Huruf split PO sudah habis", undefined, 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_LETTER_LIMIT);

export type SplitNumbers = {
    base: string;
    /** `A` on the first split of a PO, `null` when PO A already has its letter. */
    firstSplit: boolean;
    numberA: string | null;
    suffixB: string;
    numberB: string;
};

/**
 * flow.md → Split numbering, under the family locks: the first split of a PO with number `N` gives `N-A` and `N-B`; a later split
 * gives PO B the highest letter of the family plus one. A number above `VarChar(20)` or the letter `Z` used: 422 `PO_SPLIT_LETTER_LIMIT`.
 */
export const chooseSplitNumbers = async (tx: Prisma.TransactionClient, po: LockedPurchaseOrderRow): Promise<SplitNumbers> => {
    const own = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { split_base_number: true } });
    if (own.split_base_number === null) {
        if (po.po_number === null) throw new ValidationError("PO belum punya nomor");
        const numberA = `${po.po_number}-${FIRST_SUFFIX}`;
        const numberB = `${po.po_number}-B`;
        if (numberB.length > PO_NUMBER_MAX) throw letterLimit();
        return { base: po.po_number, firstSplit: true, numberA, suffixB: "B", numberB };
    }
    const family = await tx.purchaseOrder.findMany({ where: { split_base_number: own.split_base_number }, select: { split_suffix: true } });
    const highest = family.reduce((max, row) => (row.split_suffix !== null && row.split_suffix > max ? row.split_suffix : max), FIRST_SUFFIX);
    if (highest >= LAST_SUFFIX) throw letterLimit();
    const suffixB = String.fromCharCode(highest.charCodeAt(0) + 1);
    const numberB = `${own.split_base_number}-${suffixB}`;
    if (numberB.length > PO_NUMBER_MAX) throw letterLimit();
    return { base: own.split_base_number, firstSplit: false, numberA: null, suffixB, numberB };
};

export type SignedDocumentPut = { key: string; parsed: ParsedSignedDocument };

export type SplitApplyInput = {
    /** PO A, locked by the family lock step. */
    po: LockedPurchaseOrderRow;
    revision: { id: string; reason: string; requested_by: string; request: StoredSplitRequest };
    /** The new `revision_no` of PO A. */
    revisionNo: number;
    /** The id of PO B, chosen before the S3 put so that the object key of its document names it. */
    poBId: string;
    documents: { a: SignedDocumentPut; b: SignedDocumentPut };
    actor: RequestUser;
    actorEmail: string;
};

export type SplitApplyResult = {
    childId: string;
    childSlug: string;
    before: PurchaseOrderSnapshot;
    after: PurchaseOrderSnapshot;
    activity: string;
};

type TermJson = { slug: string; percent_of_total: number; due_date: string; amount: number; status: string };
const termsJson = (terms: ReadonlyArray<{ slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal; status: string }>): TermJson[] =>
    terms.map((term) => ({ slug: term.slug, percent_of_total: term.percent_of_total.toNumber(), due_date: iso(term.due_date), amount: term.amount.toNumber(), status: term.status }));

/** The moved quantity of each line, the plan of its manual part and allocations, and the id of its PO B line. */
type MovedLine = {
    line: Prisma.PurchaseOrderItemGetPayload<Record<string, never>>;
    quantity: Prisma.Decimal;
    plan: AmendQtyPlan;
    childLineId: string;
    childManual: Prisma.Decimal;
};

/**
 * Applies the stored split request to PO A and creates PO B. Order of the writes: lines, allocations, charges, and terms of PO A;
 * the PO A row (new number, totals, version); then PO B with its lines, allocations, charges, terms, ETA row, and both signed
 * documents; the two history rows. It returns the snapshots of PO A and the id of PO B for the revision row.
 */
export const applySplit = async (tx: Prisma.TransactionClient, input: SplitApplyInput): Promise<SplitApplyResult> => {
    const { po, revision, revisionNo, poBId, documents, actor, actorEmail } = input;
    const request = revision.request;

    // The lines of PO A under their row locks (N6 step 5 locked the item rows; the PO lines are stable under the PO lock).
    const locked = await lockPurchaseOrderItems(tx, po.id);
    const lineRows = await tx.purchaseOrderItem.findMany({ where: { po_id: po.id } });
    const lineBySlug = new Map(lineRows.map((row) => [row.slug, row] as const));
    const requested = request.lines.map((row) => {
        const line = lineBySlug.get(row.line_slug);
        if (line === undefined) throw new ValidationError("Item PO tidak ditemukan");
        return { line, quantity: new Prisma.Decimal(row.quantity) };
    });
    if (locked.length !== lineRows.length) throw new Error(`PO ${po.slug} changed its lines under the lock`);

    // Step 1 of flow.md → Split (D19): the movable quantity again, under the family locks.
    const movable = await loadMovableQuantities(tx, requested.map(({ line }) => line.id));
    const exceeded = requested.flatMap(({ line, quantity }) => {
        const room = movable.get(line.id);
        return room !== undefined && quantity.greaterThan(room.movable) ? [{ item_slug: line.slug, max_quantity: room.movable.toFixed() }] : [];
    });
    if (exceeded.length > 0) {
        throw new ValidationError("Qty ke PO B melebihi qty yang dapat dipindah", { lines: exceeded }, 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_QTY_EXCEEDED);
    }

    // Step 2: the next letter.
    const numbers = await chooseSplitNumbers(tx, po);

    // Step 4: the quantity plan of each moved line (the amend plan: manual part first, then the allocations newest first).
    const itemIds = [...new Set(requested.flatMap(({ line }) => (line.item_id === null ? [] : [line.item_id])))];
    const items = new Map((await tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, type: true, unit: { select: { name: true } } } })).map((row) => [row.id, row] as const));
    const allocationRows = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item_id: { in: requested.map(({ line }) => line.id) } },
        select: { id: true, po_item_id: true, work_order_id: true, allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true, created_by: true, recommendation_sign_off_id: true, work_order_priority: true, work_order: { select: { month: true, year: true } } },
    });
    const moved: MovedLine[] = requested.map(({ line, quantity }) => {
        const item = line.item_id === null ? undefined : items.get(line.item_id);
        const ratio = line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? undefined : { n: line.item_unit_ratio_n, d: line.item_unit_ratio_d };
        const plan = planAmendLineQuantity({
            ordered: line.ordered_qty, cancelled: line.cancelled_qty, manual: line.manual_qty, next: line.ordered_qty.minus(quantity),
            ...(ratio === undefined ? {} : { ratio }),
            ...(item === undefined ? {} : { precision: { itemType: item.type === "FG" ? "FG" as const : "RM" as const, itemUnitName: item.unit.name, path: ["split_lines"] } }),
            allocations: allocationRows.filter((row) => row.po_item_id === line.id).map((row) => ({
                id: row.id, workOrderId: row.work_order_id, month: row.work_order.month, year: row.work_order.year,
                allocated: row.allocated_qty, cancelled: row.cancelled_qty, cancelledLine: row.cancelled_line_qty,
            })),
        });
        return { line, quantity, plan, childLineId: crypto.randomUUID(), childManual: line.manual_qty.minus(plan.manualQty) };
    });
    const movedById = new Map(moved.map((row) => [row.line.id, row] as const));
    const nextOrdered = (line: (typeof lineRows)[number]): Prisma.Decimal => line.ordered_qty.minus(movedById.get(line.id)?.quantity ?? ZERO);
    if (lineRows.every((line) => nextOrdered(line).minus(line.cancelled_qty).lessThanOrEqualTo(0))) {
        throw new ValidationError("Split tidak boleh memindahkan seluruh qty PO A");
    }

    // Step 5: the charges of both POs, and the totals (goods values after step 4).
    const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const modes = new Map<string, PurchaseSplitChargeModeDTO>(request.charges.map((choice) => [choice.charge_id, choice.mode] as const));
    const goodsOf = (qty: (line: (typeof lineRows)[number]) => Prisma.Decimal): Prisma.Decimal =>
        round2(lineRows.reduce((sum, line) => sum.plus(qty(line).mul(line.unit_price)), ZERO));
    const goodsA = goodsOf((line) => nextOrdered(line).minus(line.cancelled_qty));
    const goodsB = goodsOf((line) => movedById.get(line.id)?.quantity ?? ZERO);
    const chargePlan = planSplitCharges(chargeRows, modes, { a: goodsA, b: goodsB });
    const totalsA = calculatePurchaseOrderTotals(lineRows.map((line) => ({ orderedQty: nextOrdered(line).minus(line.cancelled_qty), unitPrice: line.unit_price })), po.exchange_rate, chargePlan.forA);
    const totalsB = calculatePurchaseOrderTotals(moved.map((row) => ({ orderedQty: row.quantity, unitPrice: row.line.unit_price })), po.exchange_rate, chargePlan.forB);
    assertPurchaseTotalsWithinBounds(totalsA);
    assertPurchaseTotalsWithinBounds(totalsB);

    // Step 6: the terms of both POs.
    const existingTerms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    let termsB: ResolvedPaymentTerm[] = [];
    if (request.terms_b.mode === "MANUAL") {
        const sum = round2(request.terms_b.payment_terms.reduce((total, term) => total.plus(term.amount), ZERO));
        if (!sum.equals(totalsB.supplierPayableAmount)) {
            throw new ValidationError("Total termin PO B tidak sama dengan tagihan supplier PO B", undefined, 422, "PAYMENT_TERMS_TOTAL_MISMATCH");
        }
        termsB = resolveAmendPaymentTerms({
            totalAmount: totalsB.supplierPayableAmount, totalAmountIdr: totalsB.supplierPayableAmountIdr, exchangeRate: po.exchange_rate, existing: [],
            incoming: request.terms_b.payment_terms.map((term) => ({ amount: term.amount, due_date: new Date(`${term.due_date}T00:00:00.000Z`) })), newSlug: () => makeSlug("pot"),
        });
    } else if (existingTerms.length > 0) {
        termsB = calculatePurchaseOrderPaymentTerms(
            { amount: totalsB.supplierPayableAmount, amountIdr: totalsB.supplierPayableAmountIdr },
            existingTerms.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })),
        );
    }
    const payableChanged = !totalsA.supplierPayableAmount.equals(po.supplier_payable_amount) || !totalsA.supplierPayableAmountIdr.equals(po.supplier_payable_amount_idr);
    const replanned = existingTerms.length > 0 && payableChanged
        ? resolveAmendPaymentTerms({
            totalAmount: totalsA.supplierPayableAmount, totalAmountIdr: totalsA.supplierPayableAmountIdr, exchangeRate: po.exchange_rate, existing: existingTerms,
            incoming: replanUnpaidTermInputs(existingTerms, totalsA.supplierPayableAmount), newSlug: () => makeSlug("pot"),
        })
        : null;

    // ---- The writes ----
    const before = await readPurchaseOrderSnapshot(tx, po.id);
    const lineRowsAfter = new Map(lineRows.map((line) => [line.id, { ordered: nextOrdered(line), manual: movedById.get(line.id)?.plan.manualQty ?? line.manual_qty }] as const));

    // PO A lines, allocations, charges, and terms.
    if (moved.length > 0) {
        const rows = moved.map(({ line }) => {
            const next = lineRowsAfter.get(line.id)!;
            const snap = lineSnapshot(next.ordered, line.unit_price, po.exchange_rate);
            return Prisma.sql`(${line.id}::text, ${snap.line_total.toFixed(2)}::numeric, ${snap.line_total_idr.toFixed(2)}::numeric, ${next.ordered.toFixed(2)}::numeric, ${next.manual.toFixed(2)}::numeric)`;
        });
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_items AS i
            SET line_total = v.line_total, line_total_idr = v.line_total_idr, ordered_qty = v.ordered_qty, manual_qty = v.manual_qty, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows)}) AS v(id, line_total, line_total_idr, ordered_qty, manual_qty)
            WHERE i.id = v.id
        `);
    }
    const allocationWrites = moved.flatMap((row) => row.plan.allocations);
    if (allocationWrites.length > 0) {
        await tx.$executeRaw(Prisma.sql`
            UPDATE po_work_order_allocations AS a
            SET allocated_qty = v.allocated_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(allocationWrites.map((row) => Prisma.sql`(${row.id}::text, ${row.allocated.toFixed(2)}::numeric)`))}) AS v(id, allocated_qty)
            WHERE a.id = v.id
        `);
    }
    const allocationRemovals = moved.flatMap((row) => row.plan.removed);
    if (allocationRemovals.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: allocationRemovals } } });

    // The charges of PO A: rewritten from the plan (the ids change, the history row names both sides).
    const chargesBefore = chargeRows.map((row) => ({ id: row.id, amount: row.amount.toNumber() }));
    let chargesAfter: Array<{ id: string; amount: number }> = [];
    if (chargeRows.length > 0 || totalsA.resolvedCharges.length > 0) {
        await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
        const created = totalsA.resolvedCharges.map((charge) => ({ id: crypto.randomUUID(), charge }));
        if (created.length > 0) {
            await tx.purchaseOrderCharge.createMany({ data: created.map(({ id, charge }) => ({
                id, slug: makeSlug("poc"), po_id: po.id, label: charge.label, charge_type: charge.chargeType, percent_value: charge.percentValue, amount: charge.amount,
                amount_idr: charge.amountIdr, sort_order: charge.sortOrder, category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy,
            })) });
        }
        chargesAfter = created.map(({ id, charge }) => ({ id, amount: charge.amount.toNumber() }));
    }

    let paymentStatus = po.payment_status;
    if (replanned !== null) {
        const termRows = replanned.map((term) => Prisma.sql`(${term.slug}::text, ${term.amount.toFixed(2)}::numeric, ${term.amountIdr.toFixed(2)}::numeric, ${term.percentOfTotal.toFixed(2)}::numeric)`);
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_payment_terms AS t
            SET amount = v.amount, amount_idr = v.amount_idr, percent_of_total = v.percent_of_total, planned_amount = v.amount, planned_amount_idr = v.amount_idr,
                updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(termRows)}) AS v(slug, amount, amount_idr, percent_of_total)
            WHERE t.slug = v.slug AND t.po_id = ${po.id}
        `);
        paymentStatus = (await reallocatePurchaseOrderTerms(tx, { id: po.id, exchange_rate: po.exchange_rate })).paymentStatus;
    }

    // A cut down to the received quantity can close the lines of PO A: the status follows the coverage.
    const nextStatus = await derivePurchaseOrderStatusFromDb(tx, po.id);
    if (nextStatus === "CANCELLED") throw new ValidationError("Split tidak boleh memindahkan seluruh qty PO A");

    // PO A row: the new number and letter (first split), totals, version, revision. A rename retires the old number as an alias.
    const childNumber = numbers.numberB;
    try {
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: {
                ...(numbers.firstSplit ? { po_number: numbers.numberA, split_base_number: numbers.base, split_suffix: FIRST_SUFFIX } : {}),
                subtotal_amount: totalsA.subtotalAmount, subtotal_amount_idr: totalsA.subtotalAmountIdr, total_amount: totalsA.totalAmount, total_amount_idr: totalsA.totalAmountIdr,
                supplier_payable_amount: totalsA.supplierPayableAmount, supplier_payable_amount_idr: totalsA.supplierPayableAmountIdr,
                payment_status: paymentStatus, status: nextStatus, version: po.version + 1, revision_no: revisionNo, updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) stalePurchaseOrder();

        // PO B: the header of PO A, ordered by the approver.
        const own = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { vat_exempt: true, no_additional_charges: true, source: true } });
        await tx.purchaseOrder.create({ data: {
            id: poBId, slug: makeSlug("po"), po_number: childNumber, supplier_id: po.supplier_id, destination_warehouse_id: po.destination_warehouse_id,
            source: own.source, status: "ORDERED", currency: po.currency, exchange_rate: po.exchange_rate, exchange_rate_date: po.exchange_rate_date,
            exchange_rate_history_id: po.exchange_rate_history_id, version: 1, po_date: po.po_date, expected_delivery_date: po.expected_delivery_date, notes: po.notes,
            subtotal_amount: totalsB.subtotalAmount, subtotal_amount_idr: totalsB.subtotalAmountIdr, total_amount: totalsB.totalAmount, total_amount_idr: totalsB.totalAmountIdr,
            supplier_payable_amount: totalsB.supplierPayableAmount, supplier_payable_amount_idr: totalsB.supplierPayableAmountIdr, payment_status: "UNPAID",
            no_additional_charges: own.no_additional_charges, vat_exempt: own.vat_exempt, revision_no: 0,
            split_base_number: numbers.base, split_suffix: numbers.suffixB, split_from_po_id: po.id,
            created_by: revision.requested_by, updated_by: actorEmail, ordered_by: actorEmail, ordered_at: new Date(),
        } });
    } catch (error) {
        // D13: the registry guards are the last guards of the new numbers.
        if (isNumberTakenError(error)) throw new ConflictError("Nomor PO split sudah dipakai", "PO_SPLIT_NUMBER_TAKEN");
        throw error;
    }

    // PO B lines, allocations, charges, terms, and the first PO ETA row.
    await tx.purchaseOrderItem.createMany({ data: moved.map((row) => {
        const { line } = row;
        const snap = lineSnapshot(row.quantity, line.unit_price, po.exchange_rate);
        return {
            id: row.childLineId, slug: makeSlug("poi"), po_id: poBId, rm_id: line.rm_id, item_id: line.item_id, item_type: line.item_type, unit_id: line.unit_id,
            item_unit_ratio_n: line.item_unit_ratio_n, item_unit_ratio_d: line.item_unit_ratio_d, rm_code_snapshot: line.rm_code_snapshot, rm_name_snapshot: line.rm_name_snapshot,
            rm_uom_snapshot: line.rm_uom_snapshot, ordered_qty: row.quantity, cancelled_qty: 0, manual_qty: row.childManual, manual_reason: line.manual_reason,
            manual_priority: line.manual_priority, unit_price: line.unit_price, unit_price_idr: snap.unit_price_idr, line_total: snap.line_total, line_total_idr: snap.line_total_idr,
            expected_delivery_date: line.expected_delivery_date, notes: line.notes, override_reason: line.override_reason,
        };
    }) });
    const movedAllocations = moved.flatMap((row) => allocationRows.filter((alloc) => alloc.po_item_id === row.line.id).flatMap((alloc) => {
        const cut = row.plan.allocations.find((write) => write.id === alloc.id);
        const left = cut !== undefined ? cut.allocated : row.plan.removed.includes(alloc.id) ? ZERO : alloc.allocated_qty;
        const take = alloc.allocated_qty.minus(left);
        return take.greaterThan(0) ? [{
            work_order_id: alloc.work_order_id, po_item_id: row.childLineId, allocated_qty: take, created_by: alloc.created_by, updated_by: actorEmail,
            recommendation_sign_off_id: alloc.recommendation_sign_off_id, work_order_priority: alloc.work_order_priority,
        }] : [];
    }));
    if (movedAllocations.length > 0) await tx.pOWorkOrderAllocation.createMany({ data: movedAllocations });
    const chargesB = totalsB.resolvedCharges;
    await createChargesAndPaymentTerms(tx, poBId, chargesB, termsB);
    await insertInitialPoEta(tx, poBId, po.expected_delivery_date, actorEmail);

    // Step 8: the documents. PO A gets a new active `SPLIT_ORIGIN` row; PO B starts with its `SPLIT_CHILD` row at revision 0.
    const documentA = await insertSignedDocument(tx, { po_id: po.id, key: documents.a.key, parsed: documents.a.parsed, source: "SPLIT_ORIGIN", revision_no: revisionNo, revision_id: revision.id, uploaded_by: actor.email });
    const documentB = await insertSignedDocument(tx, { po_id: poBId, key: documents.b.key, parsed: documents.b.parsed, source: "SPLIT_CHILD", revision_no: 0, revision_id: revision.id, uploaded_by: actor.email });

    // Step 9: the history rows (data.md → History row shape; BR27).
    const created = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poBId }, select: { slug: true, payment_terms: { orderBy: { sort_order: "asc" } }, charges: { orderBy: { sort_order: "asc" } } } });
    const numberA = numbers.numberA ?? po.po_number ?? "";
    const termsAfter = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    await tx.purchaseOrderChange.create({ data: {
        po_id: po.id, po_item_id: null, type: "SPLIT_APPLIED", reason: revision.reason, created_by: actorEmail,
        before: {
            version: po.version, po_number: po.po_number,
            lines: Object.fromEntries(moved.map((row) => [row.line.id, { ordered_qty: row.line.ordered_qty.toNumber() }])),
            charges: Object.fromEntries(chargesBefore.map((row) => [row.id, { amount: row.amount }])),
            terms: termsJson(existingTerms),
        },
        after: {
            version: po.version + 1, ...(numbers.firstSplit ? { po_number: numberA } : {}),
            lines: Object.fromEntries(moved.map((row) => [row.line.id, { ordered_qty: nextOrdered(row.line).toNumber() }])),
            charges: Object.fromEntries(chargesAfter.map((row) => [row.id, { amount: row.amount }])),
            split_to: { po_id: poBId, slug: created.slug, po_number: childNumber },
            revision_no: revisionNo, signed_document_slug: documentA.slug, signed_document_slug_b: documentB.slug, terms: termsJson(termsAfter),
        },
    } });
    await tx.purchaseOrderChange.create({ data: {
        po_id: poBId, po_item_id: null, type: "SPLIT_CREATED", reason: revision.reason, created_by: actorEmail,
        before: { version: 0 },
        after: {
            version: 1, split_from: { po_id: po.id, slug: po.slug, po_number: numberA },
            lines: Object.fromEntries(moved.map((row) => [row.childLineId, { ordered_qty: row.quantity.toNumber() }])),
            charges: Object.fromEntries(created.charges.map((row, index) => [row.id, { amount: row.amount.toNumber(), split_mode: chargePlan.modesB[index] ?? null }])),
            signed_document_slug: documentB.slug, terms_b_mode: request.terms_b.mode, terms: termsJson(created.payment_terms),
        },
    } });

    return {
        childId: poBId, childSlug: created.slug, before, after: await readPurchaseOrderSnapshot(tx, po.id),
        activity: `Split Purchase Order disetujui ${po.slug} Rev ${revisionNo}: ${numberA}, ${childNumber}`,
    };
};
