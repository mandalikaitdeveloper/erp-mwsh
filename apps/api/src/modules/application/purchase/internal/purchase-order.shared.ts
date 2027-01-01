import { Prisma, type PurchaseChargeBilledBy, type PurchaseChargeTreatment } from "@prisma/client";
import { PurchaseOrderChangeType, PurchaseOrderSource, PurchaseOrderStatus, SupplierCurrency } from "@erp/shared/enums";
import { z } from "zod";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { compareRatio, parseRatio, quantityInItemUnit, unitOptionsFor, type ConversionTreeInput, type Ratio, type RatioText } from "@erp/shared/lib/unit-ratio";
import { isPurchaseOrderDateAllowed, resolvePurchaseOrderDateRule, type PurchaseOrderDateRule } from "@erp/shared/purchase/po/po-date-rule";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { PURCHASE_ORDER_ERROR_CODE, type PurchaseOrderChargeBreakdownDTO, type PurchaseOrderChargeInputSchema } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { allocatePurchaseOrderPayments } from "@erp/shared/purchase/po/payment/payment-allocation";
import type { RequestUser } from "../../../../types/index.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, BadRequestError } from "../../../../lib/errors.js";
import { derivePurchaseOrderStatusFromCoverage } from "../../../../lib/purchase-coverage/coverage.utils.js";
import { MS_PER_DAY, jakartaDay } from "../../../../lib/business-day.js";
import { loadPurchaseOrderCoverageStatus } from "../../../../lib/purchase-coverage/coverage.js";
import { RATE_STALE_MS } from "../../../../lib/exchange-rate.js";
import { round2 } from "../../../../lib/money.js";
import { randomUUID } from "node:crypto";

export type PurchaseOrderSource = (typeof PurchaseOrderSource)[number];
export type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[number];
export type PurchaseOrderChangeType =
    (typeof PurchaseOrderChangeType)[number];
export type PurchaseOrderCurrency = (typeof SupplierCurrency)[number];
export type PurchaseOrderAction = "read" | "write" | "delete" | "order" | "approve" | "publish" | "amend" | "receive" | "reverse" | "pay" | "document";

export const MUTABLE_ORDERED_PO_STATUSES: readonly PurchaseOrderStatus[] = [
    "ORDERED",
    "PARTIALLY_RECEIVED",
    "RECEIVED",
];

export const RESERVING_PO_STATUSES: readonly PurchaseOrderStatus[] = [
    "DRAFT",
    "PENDING_APPROVAL",
    "ORDERED",
    "PARTIALLY_RECEIVED",
];

/** po BR3: a PO with an old `rm_id` line (item_id null) never shows, counts, or changes on `staging` until S12. */
export const ITEM_PO_ONLY_WHERE: Prisma.PurchaseOrderWhereInput = { items: { none: { item_id: null } } };

export function stalePurchaseOrder(): never {
    throw new ConflictError(
        "Versi Purchase Order sudah berubah; muat ulang data",
        "STALE_PURCHASE_ORDER_VERSION",
    );
}

/** BR9: the PO payment status follows amounts, never a term count. */
export const paymentStatusByAmount = (
    paidTotal: Prisma.Decimal,
    termTotal: Prisma.Decimal,
): "UNPAID" | "PAID" | "PARTIALLY_PAID" =>
    paidTotal.lessThanOrEqualTo(0) ? "UNPAID" : paidTotal.greaterThanOrEqualTo(termTotal) ? "PAID" : "PARTIALLY_PAID";

const isoDay = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * po-payment-term BR8: delete the created terms that no active payment fills. A term with an active document blocks the
 * write (same message as the amend). `terms` are in `sort_order`.
 */
const deleteDormantCreatedTerms = async <T extends { id: string; slug: string; created_by_payment_id: string | null }>(
    tx: Prisma.TransactionClient,
    poId: string,
    terms: ReadonlyArray<T>,
    allocated: ReadonlyArray<{ key: string; amount: string }>,
): Promise<ReadonlyArray<T>> => {
    const emptyKeys = new Set(allocated.filter((term) => term.amount === "0.00").map((term) => term.key));
    const dormant = terms.filter((term) => term.created_by_payment_id !== null && emptyKeys.has(term.id));
    if (dormant.length === 0) return [];
    const withDocuments = await tx.purchaseOrderPaymentTermDocument.findMany({
        where: { po_id: poId, term_slug: { in: dormant.map((term) => term.slug) }, deleted_at: null },
        select: { term_slug: true }, distinct: ["term_slug"],
    });
    if (withDocuments.length > 0) {
        const positions = withDocuments.map((row) => terms.findIndex((term) => term.slug === row.term_slug) + 1).sort((left, right) => left - right);
        throw new BadRequestError(`Termin ${positions.join(", ")} masih memiliki dokumen; hapus dokumennya terlebih dahulu`, "PAYMENT_TERM_HAS_DOCUMENTS");
    }
    const ids = dormant.map((term) => term.id);
    await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: poId, id: { in: ids } } });
    return dormant;
};

/**
 * Run the shared payment allocation over the terms and the active payments of a PO and write the result to the term rows
 * (flow.md#allocation). The caller holds the PO row lock (D14) and sets `payment_status` and the version. Every writer of
 * term amounts or payments calls this: payment create, payment cancel, and the amend (BR9, BR13).
 * A created term that no active payment fills is deleted (po-payment-term BR8); an active document on it refuses the run.
 */
export const reallocatePurchaseOrderTerms = async (
    tx: Prisma.TransactionClient,
    po: { id: string; exchange_rate: Prisma.Decimal },
): Promise<{
    paymentStatus: "UNPAID" | "PAID" | "PARTIALLY_PAID"; paidTotal: Prisma.Decimal; termTotal: Prisma.Decimal;
    /** The created terms that this run deleted, as stored before the run (po-payment-term BR8, S14). */
    removedTerms: Array<{ slug: string; sort_order: number; due_date: string; amount: string }>;
}> => {
    // One client runs the whole transaction: the reads go one after the other.
    const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const payments = await tx.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
    const result = allocatePurchaseOrderPayments({
        terms: terms.map((term) => ({
            key: term.id, planned_amount: term.planned_amount.toFixed(2), planned_amount_idr: term.planned_amount_idr.toFixed(2),
            created_by_payment_key: term.created_by_payment_id,
        })),
        payments: payments.map((payment) => ({
            id: payment.id, source: payment.source, amount: payment.amount.toFixed(2), paid_on: isoDay(payment.paid_on),
            created_at: payment.created_at.toISOString(), legacy_term_key: payment.legacy_term_id, remainder_choice: payment.remainder_choice,
        })),
        exchange_rate: po.exchange_rate.toFixed(6),
    });
    if (result.unallocated_amount !== "0.00") {
        throw new Error(`Payments of PO ${po.id} exceed the term total by ${result.unallocated_amount}`);
    }
    const paymentById = new Map(payments.map((payment) => [payment.id, payment]));
    const dormant = await deleteDormantCreatedTerms(tx, po.id, terms, result.terms);
    const dormantIds = new Set(dormant.map((term) => term.id));
    const kept = result.terms.filter((allocated) => !dormantIds.has(allocated.key));
    if (kept.length > 0) {
        // One statement writes every term (D09). paid_at and paid_by follow the payment that closed the term.
        const rows = kept.map((allocated) => {
            const closer = allocated.closing_payment_id === null ? undefined : paymentById.get(allocated.closing_payment_id);
            return Prisma.sql`(${allocated.key}::text, ${allocated.amount}::numeric, ${allocated.amount_idr}::numeric, ${allocated.paid_amount}::numeric, ${allocated.paid_amount_idr}::numeric, ${allocated.percent_of_total}::numeric, ${closer === undefined ? "UNPAID" : "PAID"}::"PurchaseOrderPaymentTermStatus", ${closer?.created_at.toISOString() ?? null}::timestamp, ${closer?.created_by ?? null}::text)`;
        });
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_payment_terms AS t
            SET amount = v.amount, amount_idr = v.amount_idr, paid_amount = v.paid_amount, paid_amount_idr = v.paid_amount_idr,
                percent_of_total = v.percent_of_total, status = v.status, paid_at = v.paid_at, paid_by = v.paid_by,
                updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows)}) AS v(id, amount, amount_idr, paid_amount, paid_amount_idr, percent_of_total, status, paid_at, paid_by)
            WHERE t.id = v.id AND t.po_id = ${po.id}
        `);
    }
    const paidTotal = payments.reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0));
    const termTotal = result.terms.reduce((sum, term) => sum.add(term.amount), new Prisma.Decimal(0));
    const removedTerms = dormant.map((term) => ({ slug: term.slug, sort_order: term.sort_order, due_date: isoDay(term.due_date), amount: term.amount.toFixed(2) }));
    return { paymentStatus: paymentStatusByAmount(paidTotal, termTotal), paidTotal, termTotal, removedTerms };
};

export const PURCHASE_ORDER_PERMISSIONS: Record<PurchaseOrderCategoryDTO, Record<PurchaseOrderAction, PermissionKey>> = {
    FRAGRANCE: {
        read: PERMISSIONS.purchase.fragranceRead, write: PERMISSIONS.purchase.fragranceWrite,
        delete: PERMISSIONS.purchase.fragranceDelete, order: PERMISSIONS.purchase.fragranceOrder,
        approve: PERMISSIONS.purchase.fragranceApprove, publish: PERMISSIONS.purchase.fragrancePublish, amend: PERMISSIONS.purchase.fragranceAmend,
        receive: PERMISSIONS.purchase.fragranceReceive, reverse: PERMISSIONS.purchase.fragranceReverse,
        pay: PERMISSIONS.purchase.fragrancePay,
        document: PERMISSIONS.purchase.fragranceDocument,
    },
    IMPORT: {
        read: PERMISSIONS.purchase.importRead, write: PERMISSIONS.purchase.importWrite,
        delete: PERMISSIONS.purchase.importDelete, order: PERMISSIONS.purchase.importOrder,
        approve: PERMISSIONS.purchase.importApprove, publish: PERMISSIONS.purchase.importPublish, amend: PERMISSIONS.purchase.importAmend,
        receive: PERMISSIONS.purchase.importReceive, reverse: PERMISSIONS.purchase.importReverse,
        pay: PERMISSIONS.purchase.importPay,
        document: PERMISSIONS.purchase.importDocument,
    },
    LOCAL: {
        read: PERMISSIONS.purchase.localRead, write: PERMISSIONS.purchase.localWrite,
        delete: PERMISSIONS.purchase.localDelete, order: PERMISSIONS.purchase.localOrder,
        approve: PERMISSIONS.purchase.localApprove, publish: PERMISSIONS.purchase.localPublish, amend: PERMISSIONS.purchase.localAmend,
        receive: PERMISSIONS.purchase.localReceive, reverse: PERMISSIONS.purchase.localReverse,
        pay: PERMISSIONS.purchase.localPay,
        document: PERMISSIONS.purchase.localDocument,
    },
};

export type PurchaseOrderSupplierCategory = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };

export function derivePurchaseOrderCategory(supplier: PurchaseOrderSupplierCategory): PurchaseOrderCategoryDTO {
    if (supplier.is_fragrance) return "FRAGRANCE";
    return supplier.source === "IMPORT" ? "IMPORT" : "LOCAL";
}

export function assertPurchaseOrderPermission(
    user: RequestUser,
    supplier: PurchaseOrderSupplierCategory,
    action: PurchaseOrderAction,
): void {
    const permission = PURCHASE_ORDER_PERMISSIONS[derivePurchaseOrderCategory(supplier)][action];
    if (user.is_system || user.perms.includes(permission)) return;
    throw new ForbiddenError(`Permission required: ${permission}`);
}

export const purchaseOrderCategoriesForAction = (
    user: RequestUser,
    action: PurchaseOrderAction,
): PurchaseOrderCategoryDTO[] =>
    (Object.keys(PURCHASE_ORDER_PERMISSIONS) as PurchaseOrderCategoryDTO[])
        .filter((category) => user.is_system || user.perms.includes(PURCHASE_ORDER_PERMISSIONS[category][action]));

/** Supplier filter of one PO category: fragrance by flag, the others by source. */
export const supplierCategoryFilter = (
    category: PurchaseOrderCategoryDTO,
): { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" } =>
    category === "FRAGRANCE"
        ? { is_fragrance: true }
        : { is_fragrance: false, source: category === "IMPORT" ? "IMPORT" : "LOCAL" };

export const supplierCategoryWhere = (
    categories: readonly PurchaseOrderCategoryDTO[],
): Prisma.SupplierWhereInput => ({
    OR: categories.map((category): Prisma.SupplierWhereInput => supplierCategoryFilter(category)),
});

export type PurchaseOrderStatusActive = Extract<
    PurchaseOrderStatus,
    "ORDERED" | "PARTIALLY_RECEIVED"
>;

export const MAX_DOCUMENT_TOTAL = new Prisma.Decimal("90000000000000.00");

export { MS_PER_DAY, jakartaDay };

/** The calendar day `days` after `start` (both UTC-midnight DATE values). One rule for the production save and the auto-start (BR17). */
export const addDays = (start: Date, days: number): Date => new Date(start.getTime() + days * MS_PER_DAY);

export const supplierFromLockedPo = (po: LockedPurchaseOrderRow): PurchaseOrderSupplierCategory => ({
    source: po.supplier_source,
    is_fragrance: po.supplier_is_fragrance,
});

export function derivePurchaseOrderSource(
    lines: ReadonlyArray<{
        ordered: Prisma.Decimal.Value;
        allocated: Prisma.Decimal.Value;
    }>,
): PurchaseOrderSource {
    if (lines.length === 0) return "MANUAL";
    const totalAllocated = lines.reduce(
        (sum, line) => sum.plus(line.allocated),
        new Prisma.Decimal(0),
    );
    const totalOrdered = lines.reduce(
        (sum, line) => sum.plus(line.ordered),
        new Prisma.Decimal(0),
    );
    if (totalAllocated.equals(0)) return "MANUAL";
    if (totalAllocated.equals(totalOrdered)) return "FORECAST_WORK_ORDER";
    return "MIXED";
}

// Legacy line shape kept for existing callers: netReceived already includes count corrections.
export function derivePurchaseOrderStatus(
    lines: ReadonlyArray<{
        ordered: Prisma.Decimal.Value;
        cancelled: Prisma.Decimal.Value;
        netReceived: Prisma.Decimal.Value;
        missing: Prisma.Decimal.Value;
    }>,
): Exclude<PurchaseOrderStatus, "DRAFT"> {
    return derivePurchaseOrderStatusFromCoverage(lines.map((line) => ({
        ordered: line.ordered,
        cancelled: line.cancelled,
        netReceipts: line.netReceived,
        netCorrections: 0,
        legacyMissing: line.missing,
    })));
}

/**
 * Single source of truth for recomputing a PO's status from persisted rows.
 * Reads the per-item coverage under the caller's transaction, then defers the
 * decision to derivePurchaseOrderStatus so the receipt/reversal paths and the
 * order/amend/cancel paths cannot drift apart.
 */
export async function derivePurchaseOrderStatusFromDb(
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<Exclude<PurchaseOrderStatus, "DRAFT">> {
    // Supplier coverage (receipts + count corrections + legacy missing) decides the status (contract §11).
    return loadPurchaseOrderCoverageStatus(tx, poId);
}

/**
 * The sums of a split must add up to `cancel_qty` in the line unit. D9 (BR9): the empty split (no allocation entry and a
 * manual part of 0) is valid only for a close, which derives its own split. A close with a non-empty split still adds up.
 */
export function assertCancellationDistribution(input: {
    itemCancelQty: Prisma.Decimal;
    allocationCancelQty: Prisma.Decimal;
    manualCancelQty: Prisma.Decimal;
    isClose?: boolean;
}): void {
    if (input.isClose && input.allocationCancelQty.isZero() && input.manualCancelQty.isZero()) return;
    if (
        !input.itemCancelQty.equals(
            input.allocationCancelQty.plus(input.manualCancelQty),
        )
    ) {
        throw new ValidationError(
            "Distribusi pembatalan harus sama dengan pembatalan item",
        );
    }
}

export function calculatePurchaseOrderTotals(
    lines: ReadonlyArray<{
        orderedQty: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
    }>,
    exchangeRate: Prisma.Decimal,
    charges: ChargeInput[] = [],
): PurchaseOrderTotals {
    const subtotalAmount = round2(lines.reduce(
        (sum, line) => sum.plus(line.orderedQty.mul(line.unitPrice)),
        new Prisma.Decimal(0),
    ));
    const subtotalAmountIdr = round2(subtotalAmount.mul(exchangeRate));
    const resolvedCharges = calculatePurchaseOrderCharges(subtotalAmount, exchangeRate, charges, subtotalAmountIdr);
    // BR5: net goods = subtotal − discounts; discounts are not part of the charge sums.
    const netGoods = subtotalAmount.sub(resolvedCharges.discountTotal);
    const netGoodsIdr = subtotalAmountIdr.sub(resolvedCharges.discountTotalIdr);
    return {
        subtotalAmount,
        subtotalAmountIdr,
        totalAmount: round2(netGoods.add(resolvedCharges.chargeTotal)),
        totalAmountIdr: round2(netGoodsIdr.add(resolvedCharges.chargeTotalIdr)),
        supplierPayableAmount: round2(netGoods.add(resolvedCharges.supplierChargeTotal)),
        supplierPayableAmountIdr: round2(netGoodsIdr.add(resolvedCharges.supplierChargeTotalIdr)),
        thirdPartyAmount: resolvedCharges.thirdPartyTotal,
        thirdPartyAmountIdr: resolvedCharges.thirdPartyTotalIdr,
        resolvedCharges: resolvedCharges.charges,
    };
}

// N5: the body lives in `src/lib/money.ts`, so the Estimasi Pembelian read (forecast/) and the purchase module share one rounding.
export { round2 };
// Unit prices (PO currency and IDR) carry 4 decimals; every amount derived from them stays at 2.
export const roundUnitPrice = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(UNIT_PRICE_DECIMALS, Prisma.Decimal.ROUND_HALF_UP);

// Detail-only accounting view, derived from the treatment/billed_by snapshots on each charge row.
export const chargeBreakdownFromRows = (
    rows: ReadonlyArray<{ treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy; amount: Prisma.Decimal; amount_idr: Prisma.Decimal }>,
    subtotal: Prisma.Decimal,
    subtotalIdr: Prisma.Decimal,
): PurchaseOrderChargeBreakdownDTO => {
    const pair = (predicate: (row: (typeof rows)[number]) => boolean, base = new Prisma.Decimal(0), baseIdr = new Prisma.Decimal(0)) => {
        const matched = rows.filter(predicate);
        return {
            amount: toMoneyNumber(round2(matched.reduce((sum, row) => sum.add(row.amount), base))),
            amount_idr: toMoneyNumber(round2(matched.reduce((sum, row) => sum.add(row.amount_idr), baseIdr))),
        };
    };
    const discount = sumDiscountRows(rows);
    return {
        third_party: pair((row) => row.billed_by === "THIRD_PARTY"),
        // BR7: landed cost = net goods + LANDED_COST charges.
        landed_cost: pair(
            (row) => row.treatment === "LANDED_COST",
            subtotal.sub(discount.amount), subtotalIdr.sub(discount.amountIdr),
        ),
        input_vat: pair((row) => row.treatment === "INPUT_VAT"),
        prepaid_tax: pair((row) => row.treatment === "PREPAID_TAX"),
        period_expense: pair((row) => row.treatment === "PERIOD_EXPENSE"),
    };
};

// BR7: the PO-level `charge_discount` pair; absent when the PO has no discount row (H06, AC25).
export const chargeDiscountFromRows = (
    rows: ReadonlyArray<{ treatment: PurchaseChargeTreatment; amount: Prisma.Decimal; amount_idr: Prisma.Decimal }>,
): { amount: number; amount_idr: number } | undefined => {
    const discount = sumDiscountRows(rows);
    if (discount.count === 0) return undefined;
    return { amount: toMoneyNumber(discount.amount), amount_idr: toMoneyNumber(discount.amountIdr) };
};

// S12: the discount sum stays a Decimal; callers convert to a number only in their returned pair.
const sumDiscountRows = (
    rows: ReadonlyArray<{ treatment: PurchaseChargeTreatment; amount: Prisma.Decimal; amount_idr: Prisma.Decimal }>,
): { count: number; amount: Prisma.Decimal; amountIdr: Prisma.Decimal } => {
    const discounts = rows.filter((row) => row.treatment === "DISCOUNT");
    return {
        count: discounts.length,
        amount: round2(discounts.reduce((sum, row) => sum.add(row.amount), new Prisma.Decimal(0))),
        amountIdr: round2(discounts.reduce((sum, row) => sum.add(row.amount_idr), new Prisma.Decimal(0))),
    };
};

// Line snapshot persisted on every item write and frozen at approval.
export const lineSnapshot = (orderedQty: Prisma.Decimal, unitPrice: Prisma.Decimal, rate: Prisma.Decimal): {
    unit_price_idr: Prisma.Decimal; line_total: Prisma.Decimal; line_total_idr: Prisma.Decimal;
} => {
    const lineTotal = round2(orderedQty.mul(unitPrice));
    return { unit_price_idr: roundUnitPrice(unitPrice.mul(rate)), line_total: lineTotal, line_total_idr: round2(lineTotal.mul(rate)) };
};

/** BR1 (S4-1): an RM item, or an FG item with "Rencanakan Pembelian", not in Trash. */
export const purchasableItemWhere: Prisma.ItemWhereInput = {
    deleted_at: null,
    OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
};

/** The item of a PO line with the conversion tree that gives the units of the line (BR6). */
export type PurchasableItem = {
    id: string;
    sku: string;
    name: string;
    type: "FG" | "RM";
    unit: { id: number; name: string };
    conversion: ConversionTreeInput | null;
};

type PurchasableItemRow = {
    id: string;
    sku: string;
    name: string;
    type: "FG" | "RM";
    unit: { id: number; name: string };
    unit_conversion: {
        levels: ReadonlyArray<{
            parent_quantity: Prisma.Decimal;
            child_quantity: Prisma.Decimal;
            parent_unit: { id: number; name: string };
            child_unit: { id: number; name: string };
        }>;
    } | null;
};

/** The `select` that `toPurchasableItem` reads. */
export const purchasableItemSelect = {
    id: true,
    sku: true,
    name: true,
    type: true,
    unit: { select: { id: true, name: true } },
    unit_conversion: {
        select: {
            levels: {
                orderBy: { id: "asc" as const },
                select: {
                    parent_quantity: true,
                    child_quantity: true,
                    parent_unit: { select: { id: true, name: true } },
                    child_unit: { select: { id: true, name: true } },
                },
            },
        },
    },
} satisfies Prisma.ItemSelect;

export const toPurchasableItem = (row: PurchasableItemRow): PurchasableItem => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    type: row.type,
    unit: row.unit,
    conversion: row.unit_conversion === null ? null : {
        base_unit: row.unit,
        levels: row.unit_conversion.levels.map((level) => ({
            parent_unit: level.parent_unit,
            parent_quantity: level.parent_quantity.toFixed(),
            child_unit: level.child_unit,
            child_quantity: level.child_quantity.toFixed(),
        })),
    },
});

/**
 * BR6, BR8: the exact item-unit quantity of 1 line unit. A line that keeps its stored unit keeps its stored ratio
 * (`keptRatio`, also after a conversion edit); any other unit must be the item unit or a unit of the conversion.
 * Returns `null` for a unit outside the conversion, so the caller can name the field.
 */
export const resolveLineRatio = (item: PurchasableItem, unitId: number, keptRatio?: RatioText): RatioText | null => {
    if (keptRatio) return keptRatio;
    return unitOptionsFor(item.unit, item.conversion).find((option) => option.unit_id === unitId)?.ratio ?? null;
};

/**
 * BR24: the PO lines that hold a shipment item or a receipt item. The unit of such a line cannot change. An amend
 * calls it inside its transaction after the PO row lock, so a shipment save that committed first is seen (L381).
 */
export async function findUnitLockedLineIds(
    db: Pick<Prisma.TransactionClient, "purchaseTrackingShipmentItem" | "purchaseReceiptItem">,
    poItemIds: readonly string[],
): Promise<Set<string>> {
    if (poItemIds.length === 0) return new Set();
    const where = { po_item_id: { in: [...poItemIds] } };
    const shipped = await db.purchaseTrackingShipmentItem.findMany({ where, select: { po_item_id: true }, distinct: ["po_item_id"] });
    const received = await db.purchaseReceiptItem.findMany({ where, select: { po_item_id: true }, distinct: ["po_item_id"] });
    return new Set([...shipped, ...received].map((row) => row.po_item_id));
}

/**
 * BR18: the item fields of one PO line (item, line unit, frozen ratio, item unit, quantity in the item unit).
 * Read from a stored row, so the quantity is divided without the BR15 check and kept at 2 decimals.
 */
export const lineItemIdentity = (
    item: { id: string; sku: string; name: string; type: "FG" | "RM"; unit: { id: number; name: string } },
    unit: { id: number; name: string },
    ratio: RatioText,
    orderedQty: Prisma.Decimal,
) => ({
    item: { id: item.id, sku: item.sku, name: item.name, type: item.type },
    unit: { id: unit.id, name: unit.name },
    item_unit_ratio: ratio,
    item_unit: { id: item.unit.id, name: item.unit.name },
    item_unit_qty: orderedQty.mul(ratio.n).div(ratio.d).toDecimalPlaces(2),
});

const addRatios = (a: Ratio, b: Ratio): Ratio => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const subtractRatios = (a: Ratio, b: Ratio): Ratio => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });

// BR15 (the item-unit quantity check) moved to `lib/item-unit-quantity.ts` (S4-2b N8); the PO callers import it from there.

/** BR6, BR8: ordered quantity = manual quantity (line unit) + allocated quantity (item unit), compared exactly in the item unit. */
export const orderedEqualsManualPlusAllocated = (
    ratio: RatioText,
    orderedQty: number | string,
    manualQty: number | string,
    allocatedQty: Prisma.Decimal,
): boolean => {
    const allocated = parseRatio(allocatedQty.toFixed());
    return compareRatio(quantityInItemUnit(orderedQty, ratio), addRatios(quantityInItemUnit(manualQty, ratio), allocated)) === 0;
};

/** The whole cents of a non-negative exact value, rounded down (floor2 in cents). */
const floorCents = (value: Ratio): bigint => (value.n * 100n) / value.d;

/**
 * D9 (BR5, BR14): the quantity in the PO line unit that a partial cancel can still take from one allocation. A closed
 * allocation (stored `cancelled_qty` = `allocated_qty`) gives 0. Else max(0, floor2(allocated_qty × d / n) − cancelled_line_qty),
 * in exact fraction math. A line without a ratio uses factor 1. Derived, never stored.
 */
export const deriveActiveLineQty = (
    allocation: { allocated_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal; cancelled_line_qty: Prisma.Decimal },
    ratio: RatioText | null,
): Prisma.Decimal => {
    const allocated = parseRatio(allocation.allocated_qty.toFixed());
    if (compareRatio(parseRatio(allocation.cancelled_qty.toFixed()), allocated) >= 0) return new Prisma.Decimal(0);
    // The inverse ratio d/n moves the item-unit quantity into the line unit.
    const lineValue = ratio === null ? allocated : quantityInItemUnit(allocation.allocated_qty.toFixed(), { n: ratio.d, d: ratio.n });
    const rest = floorCents(lineValue) - floorCents(parseRatio(allocation.cancelled_line_qty.toFixed()));
    return rest > 0n ? new Prisma.Decimal(rest.toString()).div(100) : new Prisma.Decimal(0);
};

/** A non-negative exact value rounded half up to whole cents. */
const halfUpCents = (value: Ratio): bigint => (value.n * 200n + value.d) / (2n * value.d);
const centsToDecimal = (cents: bigint): Prisma.Decimal => new Prisma.Decimal(cents.toString()).div(100);
/** A non-negative exact value rounded half up to 2 decimals (half_up2). */
const halfUp2 = (value: Ratio): Prisma.Decimal => centsToDecimal(halfUpCents(value));

/**
 * D9 (BR2, BR3, BR4, BR14): the partial cancel of one allocation. `cancelQty` is in the PO line unit. It refuses a closed
 * allocation (stored `cancelled_qty` = `allocated_qty`). It adds `cancelQty` to `cancelled_line_qty` and converts the new
 * total exactly with the frozen line ratio (factor 1 without one). It refuses an exact total above `allocated_qty`; else
 * it stores half_up2 of the exact total, or `allocated_qty` when the two are equal. The rounding never feeds the next cancel.
 */
export const applyPartialAllocationCancel = (
    allocation: { allocated_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal; cancelled_line_qty: Prisma.Decimal },
    cancelQty: Prisma.Decimal,
    ratio: RatioText | null,
    workOrderId: number,
): { cancelledLineQty: Prisma.Decimal; cancelledQty: Prisma.Decimal } => {
    const allocated = parseRatio(allocation.allocated_qty.toFixed());
    if (compareRatio(parseRatio(allocation.cancelled_qty.toFixed()), allocated) >= 0) {
        throw new ValidationError(`Alokasi Work Order ${workOrderId} sudah ditutup; tidak ada sisa untuk dibatalkan`);
    }
    const cancelledLineQty = allocation.cancelled_line_qty.plus(cancelQty);
    const exact = ratio === null ? parseRatio(cancelledLineQty.toFixed()) : quantityInItemUnit(cancelledLineQty.toFixed(), ratio);
    const bound = compareRatio(exact, allocated);
    if (bound > 0) throw new ValidationError(`Pembatalan alokasi melebihi nilai alokasi Work Order ${workOrderId}`);
    return { cancelledLineQty, cancelledQty: bound === 0 ? allocation.allocated_qty : halfUp2(exact) };
};

/**
 * D9 (BR7, BR8, BR14, RA1, RB1; flow.md → Close storage rule): the split of a close, derived from the stored allocations.
 * `allocations` come in the stable order (`created_at`, then `id`). `closeQty` is the whole `open_qty` of the line, in the
 * line unit. A closed allocation (stored `cancelled_qty` = `allocated_qty`) is never in the walk. The allocation part is
 * `P = min(closeQty, half_up2(Σ e))` with `e` the exact line remainder of each open allocation. The walk closes each
 * allocation whose `e` fits the part left; the next one is partly filled and the walk stops. The partly filled one gets
 * its fill rounded DOWN to 2 decimals, so its exact converted total stays at or below `allocated_qty`. The cents left go to
 * the closed allocations, largest fractional part first, ties in the stable order. The shares add up to `P`.
 * The manual part of the close is `closeQty − P`. Only the allocations that change are returned.
 */
export const planCloseAllocationSplit = <T extends { work_order_id: number; allocated_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal; cancelled_line_qty: Prisma.Decimal }>(
    allocations: readonly T[],
    closeQty: Prisma.Decimal,
    ratio: RatioText | null,
): { allocations: Array<{ allocation: T; cancelledLineQty: Prisma.Decimal; cancelledQty: Prisma.Decimal }>; manualQty: Prisma.Decimal } => {
    // The inverse ratio d/n moves an item-unit quantity into the line unit.
    const toLineUnit = (quantity: Prisma.Decimal): Ratio =>
        ratio === null ? parseRatio(quantity.toFixed()) : quantityInItemUnit(quantity.toFixed(), { n: ratio.d, d: ratio.n });
    const open = allocations.flatMap((allocation) => {
        if (compareRatio(parseRatio(allocation.cancelled_qty.toFixed()), parseRatio(allocation.allocated_qty.toFixed())) >= 0) return [];
        const exact = subtractRatios(toLineUnit(allocation.allocated_qty), parseRatio(allocation.cancelled_line_qty.toFixed()));
        return exact.n > 0n ? [{ allocation, exact }] : [];
    });
    const closeCents = floorCents(parseRatio(closeQty.toFixed()));
    const totalCents = halfUpCents(open.reduce<Ratio>((sum, entry) => addRatios(sum, entry.exact), { n: 0n, d: 1n }));
    const partCents = closeCents < totalCents ? closeCents : totalCents;

    let left: Ratio = { n: partCents, d: 100n };
    const closed: typeof open = [];
    let partial: { allocation: T; fill: Ratio } | null = null;
    for (const entry of open) {
        if (left.n === 0n) break;
        if (compareRatio(entry.exact, left) <= 0) {
            closed.push(entry);
            left = subtractRatios(left, entry.exact);
        } else {
            partial = { allocation: entry.allocation, fill: left };
            break;
        }
    }

    const partialCents = partial === null ? 0n : floorCents(partial.fill);
    const floors = closed.map((entry) => floorCents(entry.exact));
    const extraCents = partCents - partialCents - floors.reduce((sum, cents) => sum + cents, 0n);
    // The proof of flow.md (condition 2) keeps `extraCents` between 0 and the number of closed allocations.
    if (extraCents < 0n || extraCents > BigInt(closed.length)) throw new ValidationError("Pembatalan sisa tidak dapat dibagi ke alokasi Work Order");
    const byFraction = closed
        .map((entry, index) => ({ index, fraction: subtractRatios(entry.exact, { n: floors[index]!, d: 100n }) }))
        .sort((a, b) => compareRatio(b.fraction, a.fraction) || a.index - b.index);
    const extra = new Set(byFraction.slice(0, Number(extraCents)).map((entry) => entry.index));

    const planned = closed.map((entry, index) => ({
        allocation: entry.allocation,
        cancelledLineQty: entry.allocation.cancelled_line_qty.plus(centsToDecimal(floors[index]! + (extra.has(index) ? 1n : 0n))),
        cancelledQty: entry.allocation.allocated_qty,
    }));
    if (partial !== null && partialCents > 0n) {
        const next = applyPartialAllocationCancel(partial.allocation, centsToDecimal(partialCents), ratio, partial.allocation.work_order_id);
        planned.push({ allocation: partial.allocation, ...next });
    }
    return { allocations: planned, manualQty: closeQty.minus(centsToDecimal(partCents)) };
};

/**
 * D9 (BR6, PY3, Q-R23b): the manual part that a line still holds, in the PO line unit:
 * `manual_qty − (cancelled_qty − Σ cancelled_line_qty)`. A negative manual part (old data) counts as 0.
 */
export const manualCancelCapacity = (
    line: { manual_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal },
    cancelledLineTotal: Prisma.Decimal,
): Prisma.Decimal => Prisma.Decimal.max(line.manual_qty.minus(line.cancelled_qty.minus(cancelledLineTotal)), new Prisma.Decimal(0));

/**
 * D9 (BR6, PY3): refuses (422) a partial cancel whose `manual_cancel_qty` is above the manual part that the line still
 * holds (`manualCancelCapacity`). The cancel calls it before any write; the golden fixtures call the same function.
 */
export const assertManualCancelWithinCapacity = (
    line: { manual_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal },
    cancelledLineTotal: Prisma.Decimal,
    manualCancelQty: Prisma.Decimal,
    itemSlug: string,
): void => {
    if (manualCancelQty.greaterThan(manualCancelCapacity(line, cancelledLineTotal))) {
        throw new ValidationError(`Qty pembatalan manual melebihi sisa manual untuk item ${itemSlug}`);
    }
};

// Amounts are estimates until approval locks the rate.
export const isRateLocked = (status: PurchaseOrderStatus): boolean => status !== "DRAFT" && status !== "PENDING_APPROVAL";

export type ChargeCategorySnapshot = { id: number; treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy };
export type ChargeInput = {
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value?: number;
    fixed_amount?: number;
    category: ChargeCategorySnapshot;
};
export const chargeInputsFromRows = (rows: ReadonlyArray<{
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    category_id: number;
    treatment: PurchaseChargeTreatment;
    billed_by: PurchaseChargeBilledBy;
}>): ChargeInput[] => rows.map((row) => ({
    label: row.label,
    charge_type: row.charge_type,
    percent_value: row.percent_value === null ? undefined : row.percent_value.toNumber(),
    fixed_amount: row.percent_value === null ? row.amount.toNumber() : undefined,
    category: { id: row.category_id, treatment: row.treatment, billed_by: row.billed_by },
}));

type ChargeWireInput = z.output<typeof PurchaseOrderChargeInputSchema>;

// Resolves category_slug → snapshot inside the caller's transaction. A category this PO already
// carries keeps the PO's own snapshot (and may be inactive), so neither a retirement nor a
// re-classification by Accounting changes a PO that merely resends its charges; other categories
// take the current master values and must be active. Exception (BR8): when the master or the
// snapshot treatment is DISCOUNT, the row takes the master pair.
export async function resolveChargeCategories(
    tx: Prisma.TransactionClient,
    inputs: readonly ChargeWireInput[],
    poId?: string,
): Promise<ChargeInput[]> {
    if (inputs.length === 0) return [];
    const slugs = [...new Set(inputs.map((input) => input.category_slug))];
    // Key-share lock: a concurrent master delete waits for this write instead of removing the
    // category between this read and the charge insert (which would surface as an FK error).
    await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM purchase_charge_categories WHERE slug IN (${Prisma.join(slugs)}) FOR KEY SHARE`;
    const [categories, usedRows] = await Promise.all([
        tx.purchaseChargeCategory.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, treatment: true, billed_by: true, is_active: true } }),
        poId === undefined ? Promise.resolve([]) : tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { category_id: true, treatment: true, billed_by: true } }),
    ]);
    const bySlug = new Map(categories.map((category) => [category.slug, category]));
    const poSnapshots = new Map<number, Omit<ChargeCategorySnapshot, "id">>();
    for (const row of usedRows) if (!poSnapshots.has(row.category_id)) poSnapshots.set(row.category_id, { treatment: row.treatment, billed_by: row.billed_by });
    const issues: Array<{ path: Array<string | number>; message: string }> = [];
    const resolved = inputs.map((input, index): ChargeInput | null => {
        const category = bySlug.get(input.category_slug);
        if (!category) { issues.push({ path: ["charges", index, "category_slug"], message: "Jenis biaya tidak ditemukan" }); return null; }
        const snapshot = poSnapshots.get(category.id);
        if (!category.is_active && !snapshot) { issues.push({ path: ["charges", index, "category_slug"], message: "Jenis biaya sudah nonaktif" }); return null; }
        // BR8: a DISCOUNT on either side takes the master pair; the pair always moves together.
        const takesMaster = !snapshot || snapshot.treatment === "DISCOUNT" || category.treatment === "DISCOUNT";
        return {
            label: input.label, charge_type: input.charge_type,
            ...(input.percent_value === undefined ? {} : { percent_value: input.percent_value }),
            ...(input.fixed_amount === undefined ? {} : { fixed_amount: input.fixed_amount }),
            category: { id: category.id, ...(takesMaster ? { treatment: category.treatment, billed_by: category.billed_by } : snapshot) },
        };
    });
    if (issues.length > 0) throw new ValidationError("Jenis biaya tidak valid", issues);
    return resolved.filter((charge): charge is ChargeInput => charge !== null);
}

export type ChargeChoices = { no_additional_charges: boolean; vat_exempt: boolean };

/** An omitted flag keeps its stored value (api.md → Omitted flags). */
export const resolveChargeChoices = (
    stored: ChargeChoices,
    sent: { no_additional_charges?: boolean | undefined; vat_exempt?: boolean | undefined },
): ChargeChoices => ({
    no_additional_charges: sent.no_additional_charges ?? stored.no_additional_charges,
    vat_exempt: sent.vat_exempt ?? stored.vat_exempt,
});

/** BR11 on the resolved result; the deferred trigger is the database backstop (D13). */
export function assertChargeChoices(choices: ChargeChoices, charges: ReadonlyArray<{ category: { treatment: PurchaseChargeTreatment } }>): void {
    const issues: Array<{ path: string[]; message: string }> = [];
    if (choices.no_additional_charges && charges.length > 0) {
        issues.push({ path: ["no_additional_charges"], message: "Tanpa biaya tambahan tidak boleh disertai biaya" });
    }
    if (choices.vat_exempt && charges.some((charge) => charge.category.treatment === "INPUT_VAT")) {
        issues.push({ path: ["vat_exempt"], message: "Non-PPN tidak boleh disertai biaya PPN masukan" });
    }
    if (issues.length > 0) throw new ValidationError("Pilihan biaya bertentangan dengan biaya PO", issues, 422, "PO_CHARGE_CHOICE_CONFLICT");
}

export type ResolvedCharge = {
    label: string;
    chargeType: "PERCENT" | "FIXED";
    percentValue: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    sortOrder: number;
    categoryId: number;
    treatment: PurchaseChargeTreatment;
    billedBy: PurchaseChargeBilledBy;
};

type PurchaseOrderTotals = {
    subtotalAmount: Prisma.Decimal;
    subtotalAmountIdr: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    // Goods + charges billed by the supplier: payment-term basis.
    supplierPayableAmount: Prisma.Decimal;
    supplierPayableAmountIdr: Prisma.Decimal;
    thirdPartyAmount: Prisma.Decimal;
    thirdPartyAmountIdr: Prisma.Decimal;
    resolvedCharges: ResolvedCharge[];
};

export const calculatePurchaseOrderCharges = (
    subtotal: Prisma.Decimal,
    exchangeRate: Prisma.Decimal,
    charges: ChargeInput[],
    subtotalIdr: Prisma.Decimal = round2(subtotal.mul(exchangeRate)),
): {
    charges: ResolvedCharge[]; chargeTotal: Prisma.Decimal; chargeTotalIdr: Prisma.Decimal;
    supplierChargeTotal: Prisma.Decimal; supplierChargeTotalIdr: Prisma.Decimal;
    thirdPartyTotal: Prisma.Decimal; thirdPartyTotalIdr: Prisma.Decimal;
    discountTotal: Prisma.Decimal; discountTotalIdr: Prisma.Decimal;
} => {
    const percentOf = (charge: ChargeInput): Prisma.Decimal | null =>
        charge.charge_type === "PERCENT" && charge.percent_value !== undefined ? new Prisma.Decimal(charge.percent_value) : null;
    const amountOf = (charge: ChargeInput, base: Prisma.Decimal): Prisma.Decimal => {
        const percentValue = percentOf(charge);
        return round2(percentValue === null ? new Prisma.Decimal(charge.fixed_amount ?? 0) : base.mul(percentValue).div(100));
    };
    // BR2, BR6: discounts first, in sort order. A PERCENT discount is a percent of the subtotal. Each IDR
    // amount is capped to the subtotal IDR that the earlier discounts left, so no IDR total goes below 0.
    const discountIdr = new Map<number, Prisma.Decimal>();
    let discountTotal = new Prisma.Decimal(0);
    let idrLeft = subtotalIdr;
    charges.forEach((charge, sortOrder) => {
        if (charge.category.treatment !== "DISCOUNT") return;
        const amount = amountOf(charge, subtotal);
        const amountIdr = Prisma.Decimal.max(0, Prisma.Decimal.min(round2(amount.mul(exchangeRate)), idrLeft));
        discountTotal = discountTotal.add(amount);
        idrLeft = idrLeft.sub(amountIdr);
        discountIdr.set(sortOrder, amountIdr);
    });
    // BR3: the service check runs before the deferred trigger (D13), in the PO currency. The IDR cap holds the IDR side.
    if (discountTotal.greaterThan(subtotal)) {
        throw new ValidationError(
            "Total diskon melebihi subtotal Purchase Order",
            [{ path: ["charges"], message: "Total diskon tidak boleh melebihi subtotal barang" }],
            422, PURCHASE_ORDER_ERROR_CODE.PO_DISCOUNT_EXCEEDS_SUBTOTAL,
        );
    }
    // BR4: every other PERCENT charge is computed from net goods.
    const netGoods = subtotal.sub(discountTotal);
    const resolved = charges.map((charge, sortOrder): ResolvedCharge => {
        const isDiscount = charge.category.treatment === "DISCOUNT";
        const amount = amountOf(charge, isDiscount ? subtotal : netGoods);
        return {
            label: charge.label.trim(), chargeType: charge.charge_type, percentValue: percentOf(charge),
            amount, amountIdr: discountIdr.get(sortOrder) ?? round2(amount.mul(exchangeRate)), sortOrder,
            categoryId: charge.category.id, treatment: charge.category.treatment, billedBy: charge.category.billed_by,
        };
    });
    const sumWhere = (predicate: (charge: ResolvedCharge) => boolean, pick: (charge: ResolvedCharge) => Prisma.Decimal) =>
        round2(resolved.filter(predicate).reduce((sum, charge) => sum.add(pick(charge)), new Prisma.Decimal(0)));
    // The charge sums hold only the charges that add; the discounts have their own sums (BR5).
    const adds = (charge: ResolvedCharge): boolean => charge.treatment !== "DISCOUNT";
    return {
        charges: resolved,
        chargeTotal: sumWhere(adds, (c) => c.amount),
        chargeTotalIdr: sumWhere(adds, (c) => c.amountIdr),
        supplierChargeTotal: sumWhere((c) => adds(c) && c.billedBy === "SUPPLIER", (c) => c.amount),
        supplierChargeTotalIdr: sumWhere((c) => adds(c) && c.billedBy === "SUPPLIER", (c) => c.amountIdr),
        thirdPartyTotal: sumWhere((c) => adds(c) && c.billedBy === "THIRD_PARTY", (c) => c.amount),
        thirdPartyTotalIdr: sumWhere((c) => adds(c) && c.billedBy === "THIRD_PARTY", (c) => c.amountIdr),
        discountTotal: sumWhere((c) => !adds(c), (c) => c.amount),
        discountTotalIdr: sumWhere((c) => !adds(c), (c) => c.amountIdr),
    };
};

export type PaymentTermInput = { percent_of_total: number; due_date: Date };
export type ResolvedPaymentTerm = {
    percentOfTotal: Prisma.Decimal; dueDate: Date; amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal; sortOrder: number;
};

// The IDR basis is passed in (sum of per-part IDR roundings), never recomputed as round(total × rate):
// with a fractional rate the two differ by 0.01 and amend equality checks would fail.
export type PaymentTermBasis = { amount: Prisma.Decimal; amountIdr: Prisma.Decimal };
export const calculatePurchaseOrderPaymentTerms = (
    basis: PaymentTermBasis,
    terms: PaymentTermInput[],
): ResolvedPaymentTerm[] => {
    const totalAmount = basis.amount;
    const totalAmountIdr = basis.amountIdr;
    let allocated = new Prisma.Decimal(0);
    let allocatedIdr = new Prisma.Decimal(0);
    return terms.map((term, sortOrder) => {
        const percentOfTotal = new Prisma.Decimal(term.percent_of_total);
        const last = sortOrder === terms.length - 1;
        const amount = last ? totalAmount.sub(allocated) : Prisma.Decimal.min(
            round2(totalAmount.mul(percentOfTotal).div(100)), totalAmount.sub(allocated),
        );
        const amountIdr = last ? totalAmountIdr.sub(allocatedIdr) : Prisma.Decimal.min(
            round2(totalAmountIdr.mul(percentOfTotal).div(100)), totalAmountIdr.sub(allocatedIdr),
        );
        allocated = allocated.add(amount); allocatedIdr = allocatedIdr.add(amountIdr);
        return { percentOfTotal, dueDate: term.due_date, amount, amountIdr, sortOrder };
    });
};

export const assertPurchaseTotalsWithinBounds = (totals: PurchaseOrderTotals): void => {
    if (
        totals.totalAmount.greaterThan(MAX_DOCUMENT_TOTAL) ||
        totals.totalAmountIdr.greaterThan(MAX_DOCUMENT_TOTAL)
    ) {
        throw new ValidationError(
            "Total Purchase Order melebihi batas yang diizinkan",
        );
    }
};

export const assertPurchaseExchangeRate = (exchangeRate: Prisma.Decimal): void => {
    if (exchangeRate.lessThanOrEqualTo(0) || exchangeRate.greaterThan(1_000_000)) {
        throw new ValidationError("Kurs tidak valid");
    }
};

export type LockedPurchaseOrderRow = {
    id: string;
    slug: string;
    po_number: string | null;
    supplier_id: number;
    source: PurchaseOrderSource;
    status: PurchaseOrderStatus;
    currency: PurchaseOrderCurrency;
    exchange_rate: Prisma.Decimal;
    exchange_rate_date: Date | null;
    exchange_rate_history_id: string | null;
    version: number;
    po_date: Date;
    created_at: Date;
    expected_delivery_date: Date | null;
    notes: string | null;
    total_amount: Prisma.Decimal;
    total_amount_idr: Prisma.Decimal;
    subtotal_amount: Prisma.Decimal;
    subtotal_amount_idr: Prisma.Decimal;
    supplier_payable_amount: Prisma.Decimal;
    supplier_payable_amount_idr: Prisma.Decimal;
    payment_status: "UNPAID" | "PARTIALLY_PAID" | "PAID";
    ordered_by: string | null;
    ordered_at: Date | null;
    cancelled_by: string | null;
    cancelled_at: Date | null;
    created_by: string;
    supplier_source: "LOCAL" | "IMPORT";
    supplier_is_fragrance: boolean;
    destination_warehouse_id: string | null;
};

export type LockedWorkOrderRow = {
    id: number;
    // An old Work Order has `rm_id`; an item Work Order (S3b) has `item_id`.
    rm_id: string | null;
    item_id: string | null;
    month: number;
    year: number;
    quantity: Prisma.Decimal;
    status: "DRAFT" | "APPROVED";
};

export type LockedPurchaseOrderItemRow = {
    id: string;
    slug: string;
    po_id: string;
    // An old row has `rm_id`; an item row has `item_id` and `unit_id` (exactly one owner, S4-1 data.md).
    rm_id: string | null;
    item_id: string | null;
    unit_id: number | null;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    manual_reason: string | null;
    unit_price: Prisma.Decimal;
    // D9 (P1-R1-F4): the frozen line ratio (item unit per line unit); null on an old `rm_id` row.
    item_unit_ratio_n: Prisma.Decimal | null;
    item_unit_ratio_d: Prisma.Decimal | null;
};

const PURCHASE_ORDER_COLUMNS = `
    po.id, po.slug, po.po_number, po.supplier_id, po.source, po.status, po.currency,
    exchange_rate, exchange_rate_date, po.exchange_rate_history_id, version, po_date, po.created_at, expected_delivery_date,
    notes, total_amount, total_amount_idr, ordered_by, ordered_at,
    po.cancelled_by, po.cancelled_at, po.subtotal_amount, po.subtotal_amount_idr,
    po.supplier_payable_amount, po.supplier_payable_amount_idr,
    po.payment_status, po.destination_warehouse_id, po.created_by, supplier.source AS supplier_source,
    supplier.is_fragrance AS supplier_is_fragrance
`;

const SUPPLIER_FIRST_ATTEMPTS = 3;

/**
 * Locks a PO row with the supplier row first (recommendation-approval flow.md → Lock order, item 4; T32, N16, SB1). The supplier
 * row is `FOR UPDATE` in its own statement, then the PO row is `FOR UPDATE`; one `FOR UPDATE OF po, supplier` statement would
 * lock the PO row first and deadlock with the revise, which holds the supplier row (3) before it asks for the PO row (4). `where`
 * names the PO through the alias `po`, `select` lists the columns through the aliases `po` and `supplier` (a constant, never request
 * input). The supplier of a draft can change under the PO row lock, so the PO statement names the locked supplier in its own
 * condition: when the supplier changed while the statement waited for the PO row, it returns no row and the pair is taken
 * again (C3-R1-F8: no marker column, so the result type is the row type and needs no cast). Returns the row as the select
 * reads it, or undefined when no PO matches.
 */
export async function lockPurchaseOrderSupplierFirst<Row extends object>(
    tx: Prisma.TransactionClient,
    where: Prisma.Sql,
    select: Prisma.Sql,
): Promise<Row | undefined> {
    for (let attempt = 0; attempt < SUPPLIER_FIRST_ATTEMPTS; attempt += 1) {
        const [head] = await tx.$queryRaw<Array<{ supplier_id: number }>>(Prisma.sql`SELECT po.supplier_id FROM "purchase_orders" po WHERE ${where}`);
        if (!head) return undefined;
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "suppliers" WHERE id = ${head.supplier_id} FOR UPDATE`);
        const [locked] = await tx.$queryRaw<Row[]>(Prisma.sql`
            SELECT ${select}
            FROM "purchase_orders" po
            JOIN "suppliers" supplier ON supplier.id = po.supplier_id
            WHERE (${where}) AND po.supplier_id = ${head.supplier_id}
            FOR UPDATE OF po
        `);
        if (locked) return locked;
    }
    throw new ConflictError("Supplier PO berubah saat dikunci. Coba lagi.");
}

export async function lockPurchaseOrder(
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<LockedPurchaseOrderRow> {
    const row = await lockPurchaseOrderSupplierFirst<LockedPurchaseOrderRow>(tx, Prisma.sql`po.slug = ${slug}`, Prisma.raw(PURCHASE_ORDER_COLUMNS));
    if (!row) throw new NotFoundError("Purchase Order tidak ditemukan");
    return row;
}

export async function lockWorkOrders(
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
    // "OLD" (default): old RM Work Orders only (BR21, N4). "ANY": an item Work Order (S3b) too; the PO draft
    // and publish paths of S4-1 use it, and the later S4-1 tasks move the other callers.
    scope: "OLD" | "ANY" = "OLD",
): Promise<LockedWorkOrderRow[]> {
    const ids = [...new Set(workOrderIds)].sort((a, b) => a - b);
    if (ids.length === 0) return [];

    const rows = await tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
        SELECT id, rm_id, item_id, month, year, quantity, status
        FROM "rm_work_orders"
        WHERE id IN (${Prisma.join(ids)}) ${scope === "OLD" ? Prisma.sql`AND item_id IS NULL` : Prisma.empty}
        ORDER BY id
        FOR UPDATE
    `);
    if (rows.length !== ids.length)
        throw new NotFoundError("Work Order tidak ditemukan");
    return rows;
}

/**
 * BR12 (D14): lock the WO rows of the PO's current allocations, FOR UPDATE in id order. Call it
 * after the PO, RM, and warehouse locks and before an allocation write, so the gate's reserved
 * map stays stable. `extraIds` (the new allocations of a replace) join the same statement, so
 * every WO row is taken in one id order; missing extra ids are left to the caller's own check. It returns the locked
 * rows: a writer that gates, pairs, and writes uses these rows and reads no WO row again (B1-R2-F1).
 */
export async function lockAllocatedWorkOrders(
    tx: Prisma.TransactionClient,
    poId: string,
    extraIds: readonly number[] = [],
): Promise<LockedWorkOrderRow[]> {
    const extra = extraIds.length > 0 ? Prisma.sql`OR wo.id IN (${Prisma.join([...extraIds])})` : Prisma.empty;
    return tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
        SELECT wo.id, wo.rm_id, wo.item_id, wo.month, wo.year, wo.quantity, wo.status
        FROM "rm_work_orders" wo
        WHERE wo.id IN (
            SELECT allocation.work_order_id
            FROM "po_work_order_allocations" allocation
            JOIN "purchase_order_items" item ON item.id = allocation.po_item_id
            WHERE item.po_id = ${poId}
        ) ${extra}
        ORDER BY wo.id
        FOR UPDATE OF wo
    `);
}

const PURCHASE_ORDER_ITEM_COLUMNS = `
    id, slug, po_id, rm_id, item_id, unit_id, ordered_qty, cancelled_qty, manual_qty, manual_reason, unit_price,
    item_unit_ratio_n, item_unit_ratio_d
`;

export async function lockPurchaseOrderItems(
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<LockedPurchaseOrderItemRow[]> {
    return tx.$queryRaw<LockedPurchaseOrderItemRow[]>(Prisma.sql`
        SELECT ${Prisma.raw(PURCHASE_ORDER_ITEM_COLUMNS)}
        FROM "purchase_order_items"
        WHERE po_id = ${poId}
        ORDER BY id
        FOR UPDATE
    `);
}

/**
 * po-number-format D13, D14 (data.md → Locks): create the sequence row of `seriesKey` (`<prefix>:<period>`)
 * when it is missing, then lock it and return its `last_value`. The one lock of a number series: the
 * automatic allocation (`purchase-order-number.shared.ts`) moves `last_value` after it; a manual value and a
 * fragrance date move take it without moving `last_value` (BR5). Two first writers of a series queue on one
 * row. It is the last row lock of a number write.
 */
export async function lockPurchaseOrderNumberSequence(tx: Prisma.TransactionClient, seriesKey: string): Promise<number> {
    const [prefix = "", periodKey = ""] = seriesKey.split(":");
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO "purchase_order_number_sequences" (prefix, period_key, last_value, updated_at)
        VALUES (${prefix}, ${periodKey}, 0, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (prefix, period_key) DO NOTHING
    `);
    const [locked] = await tx.$queryRaw<Array<{ last_value: number }>>(Prisma.sql`
        SELECT last_value
        FROM "purchase_order_number_sequences"
        WHERE prefix = ${prefix} AND period_key = ${periodKey}
        FOR UPDATE
    `);
    // CODE be r1 BB-2 (D14): a row that a direct delete removed during the wait holds no lock; never read it as 0.
    if (locked === undefined) throw new ConflictError("Urutan nomor PO berubah saat dikunci. Coba simpan lagi.");
    return locked.last_value;
}

/**
 * BR10, BR14: true when another PO holds `sequenceValue` in `seriesKey` (a current or a retired number), or
 * when `poNumber` is already a registry text other than the current number of this PO (for this PO: one of
 * its retired numbers; CODE be r1 BB-1: the own current number is kept, not held). One query; call it
 * after `lockPurchaseOrderNumberSequence`, so it sees every number that a writer of the series committed.
 */
export async function isPurchaseOrderNumberHeld(
    tx: Prisma.TransactionClient,
    held: { seriesKey: string; sequenceValue: number; poNumber: string; poId: string },
): Promise<boolean> {
    const [row] = await tx.$queryRaw<Array<{ held: boolean }>>(Prisma.sql`
        SELECT EXISTS (
            SELECT 1
            FROM "purchase_order_numbers" registry
            WHERE (registry.series_key = ${held.seriesKey} AND registry.series_value = ${held.sequenceValue} AND registry.po_id <> ${held.poId})
               OR (registry.po_number = ${held.poNumber} AND registry.current_po_id IS DISTINCT FROM ${held.poId})
        ) AS held
    `);
    return row?.held ?? false;
}

/** BR14 (api.md → Error cases): the 409 of a manual sequence value, at the sequence field. */
export const manualNumberTakenError = (): ConflictError =>
    new ConflictError("Nomor PO sudah dipakai", PURCHASE_ORDER_ERROR_CODE.PURCHASE_ORDER_NUMBER_TAKEN, [{ path: ["po_number_change", "sequence"], message: "Nomor PO sudah dipakai" }]);

type DriverCause = { originalCode: unknown; originalMessage: unknown };
const asDriverCause = (value: unknown): DriverCause | null => {
    if (typeof value !== "object" || value === null) return null;
    return {
        originalCode: "originalCode" in value ? value.originalCode : null,
        originalMessage: "originalMessage" in value ? value.originalMessage : null,
    };
};

/**
 * BR8, BR10, D13, D14: the registry primary key and the equivalent-number trigger are the last guards.
 * adapter-pg reports a trigger 23505 on an ORM write as P2002 and keeps the SQLSTATE in
 * driverAdapterError.cause, so every shape maps to the same 409. Both writers of a PO number
 * (amend and approval) read this one predicate.
 */
export const isNumberTakenError = (error: unknown): boolean => {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    const adapterError: unknown = error.meta?.["driverAdapterError"];
    const cause = asDriverCause(typeof adapterError === "object" && adapterError !== null && "cause" in adapterError ? adapterError.cause : null);
    if (cause?.originalCode === "23505") {
        return /purchase_order_numbers_pkey|purchase_orders_po_number_key|Nomor PO sudah dipakai/.test(String(cause.originalMessage ?? ""));
    }
    if (error.code !== "P2002") return false;
    return String(error.meta?.target ?? "").includes("po_number") || String(error.meta?.modelName ?? "") === "PurchaseOrderNumber";
};

const PO_MONTH_LABELS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** The `YYYY-MM` month of a WO row, the period form the shared PO date rule reads (BR2, BR4). */
export const workOrderMonthKey = (month: number, year: number): string =>
    `${year}-${String(month).padStart(2, "0")}`;

/**
 * BR2, BR3: the allowed PO date rule of a PO, from the `YYYY-MM` months of its WO lines.
 * `now` fixes the current business month (T11 reads it on the detail path).
 */
export const purchaseOrderDateRule = (woMonths: readonly string[], now: Date = new Date()): PurchaseOrderDateRule =>
    resolvePurchaseOrderDateRule(woMonths, currentPeriodMonth(now));

/**
 * BR2, BR3: a WO-locked PO keeps its WO month; a free PO accepts any month up to the current
 * business month. The error goes on `po_date`, the field the form marks (AC2, AC6, AC29).
 */
export const assertPurchaseOrderDateAllowed = (
    woMonths: readonly string[],
    poDate: Date,
    now: Date = new Date(),
): void => {
    const rule = purchaseOrderDateRule(woMonths, now);
    if (isPurchaseOrderDateAllowed(rule, poDate)) return;
    const message = rule.kind === "WO_MONTH"
        ? `Tanggal PO harus di bulan WO (${PO_MONTH_LABELS[rule.month - 1]} ${rule.year})`
        : "Tanggal PO tidak boleh di bulan setelah bulan berjalan";
    throw new ValidationError(message, [{ path: ["po_date"], message }]);
};

/** BR6, BR12: why the PO date and PO number cannot change now; null means they can. */
export type NumberChangeBlock = "STATUS" | "HAS_RECEIPT" | "HAS_QC_INCOMING";

/** The blocked texts of `ui.md`; the PATCH answers 422 with the same text on the changed field. */
export const NUMBER_CHANGE_BLOCK_MESSAGE: Record<NumberChangeBlock, string> = {
    STATUS: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered.",
    HAS_RECEIPT: "Tanggal dan nomor PO tidak bisa diubah: PO sudah punya penerimaan.",
    HAS_QC_INCOMING: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming.",
};

/**
 * BR6: the change action runs only on an `ORDERED` PO with no purchase receipt and no QC incoming.
 * The detail response and the PATCH share it, so the note and the rule cannot drift (T11).
 */
export async function findNumberChangeBlock(
    db: Pick<Prisma.TransactionClient, "purchaseReceipt" | "qCIncoming">,
    po: { id: string; status: PurchaseOrderStatus },
): Promise<NumberChangeBlock | null> {
    if (po.status !== "ORDERED") return "STATUS";
    const [receipt, incoming] = await Promise.all([
        db.purchaseReceipt.findFirst({ where: { po_id: po.id }, select: { id: true } }),
        // A cancelled arrival no longer holds the PO.
        db.qCIncoming.findFirst({ where: { po_id: po.id, status: { not: "CANCELLED" } }, select: { id: true } }),
    ]);
    if (receipt) return "HAS_RECEIPT";
    if (incoming) return "HAS_QC_INCOMING";
    return null;
}

export const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed());
export const toMoneyNumber = (value: Prisma.Decimal): number => Number(value.toFixed(2));
export const toUnitPriceNumber = (value: Prisma.Decimal): number => Number(value.toFixed(UNIT_PRICE_DECIMALS));
export const toDate = (value: Date | null): Date | null =>
    value ? new Date(value.toISOString()) : null;

// The rate date is a business date: the Asia/Jakarta calendar day of the snapshot (a bootstrap
// fetch before 07:00 WIB would otherwise land on the previous UTC day).
export const isApprovalRateStale = (fetchedAt: Date, now: Date = new Date()): boolean =>
    now.getTime() - fetchedAt.getTime() > RATE_STALE_MS;
type ApprovalSnapshot = { id: string; fetched_at: Date; usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null };
// Validity is per currency: another currency being null/0 does not disqualify a snapshot.
const findLatestSnapshotFor = (
    client: Pick<Prisma.TransactionClient, "exchangeRateHistory">,
    currency: Exclude<PurchaseOrderCurrency, "IDR">,
): Promise<ApprovalSnapshot | null> => {
    const orderBy = { fetched_at: "desc" as const };
    switch (currency) {
        case "USD": return client.exchangeRateHistory.findFirst({ where: { usd_sell: { gt: 0 } }, orderBy });
        case "CNY": return client.exchangeRateHistory.findFirst({ where: { cny_sell: { gt: 0 } }, orderBy });
        case "EUR": return client.exchangeRateHistory.findFirst({ where: { eur_sell: { gt: 0 } }, orderBy });
        case "JPY": return client.exchangeRateHistory.findFirst({ where: { jpy_sell: { gt: 0 } }, orderBy });
    }
};
const snapshotRateFor = (snapshot: ApprovalSnapshot, currency: Exclude<PurchaseOrderCurrency, "IDR">): Prisma.Decimal | null => {
    switch (currency) {
        case "USD": return snapshot.usd_sell;
        case "CNY": return snapshot.cny_sell;
        case "EUR": return snapshot.eur_sell;
        case "JPY": return snapshot.jpy_sell;
    }
};
type MasterRate = { rate: Prisma.Decimal; snapshotId: string | null; fetchedAt: Date | null; stale: boolean };
// Latest master snapshot for the currency; null when master has no positive rate for it.
export async function findMasterRate(
    client: Pick<Prisma.TransactionClient, "exchangeRateHistory">,
    currency: PurchaseOrderCurrency,
): Promise<MasterRate | null> {
    if (currency === "IDR") return { rate: new Prisma.Decimal(1), snapshotId: null, fetchedAt: null, stale: false };
    const snapshot = await findLatestSnapshotFor(client, currency);
    const rate = snapshot ? snapshotRateFor(snapshot, currency) : null;
    if (!snapshot || rate === null) return null;
    return { rate, snapshotId: snapshot.id, fetchedAt: snapshot.fetched_at, stale: isApprovalRateStale(snapshot.fetched_at) };
}
// Master rate that a currency amend takes when no negotiated rate is sent.
export async function resolveApprovalRate(
    client: Pick<Prisma.TransactionClient, "exchangeRateHistory">,
    currency: PurchaseOrderCurrency,
): Promise<MasterRate> {
    const master = await findMasterRate(client, currency);
    if (!master) {
        throw new BadRequestError(`Kurs master ${currency} tidak tersedia, approval tidak bisa dilakukan`, "PURCHASE_EXCHANGE_RATE_UNAVAILABLE");
    }
    return master;
}

export const makeSlug = (prefix: string): string =>
    `${prefix}-${randomUUID().slice(0, 12)}`;
export const createChargesAndPaymentTerms = async (
    tx: Prisma.TransactionClient,
    poId: string,
    charges: ResolvedCharge[],
    terms: ResolvedPaymentTerm[],
): Promise<void> => {
    if (charges.length > 0) {
        await tx.purchaseOrderCharge.createMany({
            data: charges.map((charge) => ({
                slug: makeSlug("poc"), po_id: poId, label: charge.label,
                charge_type: charge.chargeType, percent_value: charge.percentValue,
                amount: charge.amount, amount_idr: charge.amountIdr, sort_order: charge.sortOrder,
                category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy,
            })),
        });
    }
    if (terms.length > 0) {
        await tx.purchaseOrderPaymentTerm.createMany({
            data: terms.map((term) => ({
                slug: makeSlug("pot"), po_id: poId, percent_of_total: term.percentOfTotal,
                due_date: term.dueDate, amount: term.amount, amount_idr: term.amountIdr,
                planned_amount: term.amount, planned_amount_idr: term.amountIdr,
                sort_order: term.sortOrder,
            })),
        });
    }
};
