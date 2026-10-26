import { prisma } from "../../../../config/prisma.js";
import { Prisma, type POWorkOrderAllocation, type PurchaseChargeBilledBy, type PurchaseChargeTreatment, type WarehouseStockRole, type WarehouseType } from "@prisma/client";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import {
    PurchaseOrderChangeType,
    PurchaseOrderSource,
    PurchaseOrderStatus,
    SupplierCurrency,
} from "@erp/shared/enums";
import {
    PurchaseOrderAmendAuditSchema,
    RequestPurchaseOrderSchema,
    ResponsePurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import { zDate } from "@erp/shared/lib/boundary";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type {
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderLineDTO,
    RequestPurchaseOrderDTO,
    RequestPurchaseOrderPaymentTermUnpayDTO,
    QueryPurchaseOrderApprovalDTO,
    ResponsePurchaseOrderDTO,
    ResponsePurchaseOrderLineDTO,
    RequestPurchaseOrderDeleteDTO,
    PurchaseOrderChargeBreakdownDTO,
    PurchaseOrderChargeInputSchema,
} from "@erp/shared/purchase/po/po.schema";
import type {
    RequestPurchaseOrderApproveDTO,
    RequestPurchaseOrderCorrectionDTO,
    ResponsePurchaseApprovalCorrectionDTO,
} from "@erp/shared/purchase/approval/approval.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PurchaseApprovalCorrectionFieldEnumSchema, PurchaseOrderTermDocumentTypeEnumSchema } from "@erp/shared/enums";
import {
    ResponsePurchaseOrderApprovalPreviewSchema,
    type PurchaseOrderCorrectionInputDTO,
    type ResponsePurchaseOrderApprovalPreviewDTO,
} from "@erp/shared/purchase/approval/approval.schema";
import {
    correctionValuesEqual,
    resolveCorrectionOutcome,
    toCorrectionDay,
    type CorrectionRowsSnapshot,
    type CorrectionTarget,
} from "@erp/shared/purchase/approval/correction-outcome";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { randomUUID } from "node:crypto";
import type { PaginatedResponse, RequestUser } from "../../../../types/index.js";
import {
    ConflictError,
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { toTermDocumentDTO, type TermDocumentRow } from "./term-document/term-document.utils.js";
import { derivePurchaseOrderStatusFromCoverage } from "../internal/purchase.coverage.utils.js";
import {
    loadPurchaseOrderCoverageStatus,
    loadSupplierCoverage,
    loadSupplierCoverageForItems,
    summarizeSupplierCoverage,
    type SupplierCoverageRow,
    type SupplierCoverageSummary,
} from "../internal/purchase.coverage.shared.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { canDecide, eligibleSubmitterEmails, lockDecisionParties } from "../../../../lib/rbac/approval-hierarchy.js";
import { DIVISION_TREE, takeSharedLock } from "../../../../lib/rbac/locks.js";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import {
    ResponsePurchaseOrderDeletionAuditSchema,
    type ResponsePurchaseOrderDeletionAuditDTO,
    type QueryPurchaseOrderDeletionAuditDTO,
} from "@erp/shared/purchase/po/po-deletion-audit.schema";
export type PurchaseOrderSource = (typeof PurchaseOrderSource)[number];
export type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[number];
export type PurchaseOrderChangeType =
    (typeof PurchaseOrderChangeType)[number];
export type PurchaseOrderCurrency = (typeof SupplierCurrency)[number];
export type PurchaseOrderAction = "read" | "write" | "delete" | "order" | "approve" | "receive" | "reverse" | "pay" | "document" | "candidate-approve" | "candidate-correction";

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

export function stalePurchaseOrder(): never {
    throw new ConflictError(
        "Versi Purchase Order sudah berubah; muat ulang data",
        "STALE_PURCHASE_ORDER_VERSION",
    );
}

export const recalculatePaymentStatus = (
    paidCount: number,
    totalCount: number,
): "UNPAID" | "PAID" | "PARTIALLY_PAID" =>
    paidCount === 0 ? "UNPAID" : paidCount === totalCount ? "PAID" : "PARTIALLY_PAID";

export const PURCHASE_ORDER_PERMISSIONS: Record<PurchaseOrderCategoryDTO, Record<PurchaseOrderAction, PermissionKey>> = {
    FRAGRANCE: {
        read: PERMISSIONS.purchase.fragranceRead, write: PERMISSIONS.purchase.fragranceWrite,
        delete: PERMISSIONS.purchase.fragranceDelete, order: PERMISSIONS.purchase.fragranceOrder,
        approve: PERMISSIONS.purchase.fragranceApprove,
        receive: PERMISSIONS.purchase.fragranceReceive, reverse: PERMISSIONS.purchase.fragranceReverse,
        pay: PERMISSIONS.purchase.fragrancePay,
        "candidate-approve": PERMISSIONS.purchase.fragranceCandidateApprove,
        document: PERMISSIONS.purchase.fragranceDocument,
        "candidate-correction": PERMISSIONS.purchase.fragranceCandidateCorrection,
    },
    IMPORT: {
        read: PERMISSIONS.purchase.importRead, write: PERMISSIONS.purchase.importWrite,
        delete: PERMISSIONS.purchase.importDelete, order: PERMISSIONS.purchase.importOrder,
        approve: PERMISSIONS.purchase.importApprove,
        receive: PERMISSIONS.purchase.importReceive, reverse: PERMISSIONS.purchase.importReverse,
        pay: PERMISSIONS.purchase.importPay,
        "candidate-approve": PERMISSIONS.purchase.importCandidateApprove,
        document: PERMISSIONS.purchase.importDocument,
        "candidate-correction": PERMISSIONS.purchase.importCandidateCorrection,
    },
    LOCAL: {
        read: PERMISSIONS.purchase.localRead, write: PERMISSIONS.purchase.localWrite,
        delete: PERMISSIONS.purchase.localDelete, order: PERMISSIONS.purchase.localOrder,
        approve: PERMISSIONS.purchase.localApprove,
        receive: PERMISSIONS.purchase.localReceive, reverse: PERMISSIONS.purchase.localReverse,
        pay: PERMISSIONS.purchase.localPay,
        "candidate-approve": PERMISSIONS.purchase.localCandidateApprove,
        document: PERMISSIONS.purchase.localDocument,
        "candidate-correction": PERMISSIONS.purchase.localCandidateCorrection,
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

export const supplierCategoryWhere = (
    categories: readonly PurchaseOrderCategoryDTO[],
): Prisma.SupplierWhereInput => ({
    OR: categories.map((category): Prisma.SupplierWhereInput =>
        category === "FRAGRANCE"
            ? { is_fragrance: true }
            : category === "IMPORT"
              ? { is_fragrance: false, source: "IMPORT" }
              : { is_fragrance: false, source: "LOCAL" }),
});

export type PurchaseOrderStatusActive = Extract<
    PurchaseOrderStatus,
    "ORDERED" | "PARTIALLY_RECEIVED"
>;

export const MAX_DOCUMENT_TOTAL = new Prisma.Decimal("90000000000000.00");

const MS_PER_DAY = 86_400_000;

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

export function assertCancellationDistribution(input: {
    itemCancelQty: Prisma.Decimal;
    allocationCancelQty: Prisma.Decimal;
    manualCancelQty: Prisma.Decimal;
}): void {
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
    const resolvedCharges = calculatePurchaseOrderCharges(subtotalAmount, exchangeRate, charges);
    return {
        subtotalAmount,
        subtotalAmountIdr,
        totalAmount: round2(subtotalAmount.add(resolvedCharges.chargeTotal)),
        totalAmountIdr: round2(subtotalAmountIdr.add(resolvedCharges.chargeTotalIdr)),
        supplierPayableAmount: round2(subtotalAmount.add(resolvedCharges.supplierChargeTotal)),
        supplierPayableAmountIdr: round2(subtotalAmountIdr.add(resolvedCharges.supplierChargeTotalIdr)),
        thirdPartyAmount: resolvedCharges.thirdPartyTotal,
        thirdPartyAmountIdr: resolvedCharges.thirdPartyTotalIdr,
        resolvedCharges: resolvedCharges.charges,
    };
}

export const round2 = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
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
    return {
        third_party: pair((row) => row.billed_by === "THIRD_PARTY"),
        landed_cost: pair((row) => row.treatment === "LANDED_COST", subtotal, subtotalIdr),
        input_vat: pair((row) => row.treatment === "INPUT_VAT"),
        prepaid_tax: pair((row) => row.treatment === "PREPAID_TAX"),
        period_expense: pair((row) => row.treatment === "PERIOD_EXPENSE"),
    };
};

// Line snapshot persisted on every item write and frozen at approval.
export const lineSnapshot = (orderedQty: Prisma.Decimal, unitPrice: Prisma.Decimal, rate: Prisma.Decimal): {
    unit_price_idr: Prisma.Decimal; line_total: Prisma.Decimal; line_total_idr: Prisma.Decimal;
} => {
    const lineTotal = round2(orderedQty.mul(unitPrice));
    return { unit_price_idr: roundUnitPrice(unitPrice.mul(rate)), line_total: lineTotal, line_total_idr: round2(lineTotal.mul(rate)) };
};

// Amounts are estimates until approval locks the rate.
const isRateLocked = (status: PurchaseOrderStatus): boolean => status !== "DRAFT" && status !== "PENDING_APPROVAL";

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
// take the current master values and must be active.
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
        return {
            label: input.label, charge_type: input.charge_type,
            ...(input.percent_value === undefined ? {} : { percent_value: input.percent_value }),
            ...(input.fixed_amount === undefined ? {} : { fixed_amount: input.fixed_amount }),
            category: { id: category.id, ...(snapshot ?? { treatment: category.treatment, billed_by: category.billed_by }) },
        };
    });
    if (issues.length > 0) throw new ValidationError("Jenis biaya tidak valid", issues);
    return resolved.filter((charge): charge is ChargeInput => charge !== null);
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
): {
    charges: ResolvedCharge[]; chargeTotal: Prisma.Decimal; chargeTotalIdr: Prisma.Decimal;
    supplierChargeTotal: Prisma.Decimal; supplierChargeTotalIdr: Prisma.Decimal;
    thirdPartyTotal: Prisma.Decimal; thirdPartyTotalIdr: Prisma.Decimal;
} => {
    const resolved = charges.map((charge, sortOrder): ResolvedCharge => {
        const percentValue = charge.charge_type === "PERCENT" && charge.percent_value !== undefined
            ? new Prisma.Decimal(charge.percent_value) : null;
        const amount = round2(percentValue === null
            ? new Prisma.Decimal(charge.fixed_amount ?? 0)
            : subtotal.mul(percentValue).div(100));
        return {
            label: charge.label.trim(), chargeType: charge.charge_type, percentValue,
            amount, amountIdr: round2(amount.mul(exchangeRate)), sortOrder,
            categoryId: charge.category.id, treatment: charge.category.treatment, billedBy: charge.category.billed_by,
        };
    });
    const sumWhere = (predicate: (charge: ResolvedCharge) => boolean, pick: (charge: ResolvedCharge) => Prisma.Decimal) =>
        round2(resolved.filter(predicate).reduce((sum, charge) => sum.add(pick(charge)), new Prisma.Decimal(0)));
    return {
        charges: resolved,
        chargeTotal: sumWhere(() => true, (c) => c.amount),
        chargeTotalIdr: sumWhere(() => true, (c) => c.amountIdr),
        supplierChargeTotal: sumWhere((c) => c.billedBy === "SUPPLIER", (c) => c.amount),
        supplierChargeTotalIdr: sumWhere((c) => c.billedBy === "SUPPLIER", (c) => c.amountIdr),
        thirdPartyTotal: sumWhere((c) => c.billedBy === "THIRD_PARTY", (c) => c.amount),
        thirdPartyTotalIdr: sumWhere((c) => c.billedBy === "THIRD_PARTY", (c) => c.amountIdr),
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

const assertPurchaseExchangeRate = (exchangeRate: Prisma.Decimal): void => {
    if (exchangeRate.lessThanOrEqualTo(0) || exchangeRate.greaterThan(1_000_000)) {
        throw new ValidationError("Exchange rate tidak valid");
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
    rm_id: string;
    month: number;
    year: number;
    quantity: Prisma.Decimal;
    status: "DRAFT" | "APPROVED";
};

export type LockedPurchaseOrderItemRow = {
    id: string;
    slug: string;
    po_id: string;
    rm_id: string;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    manual_reason: string | null;
    unit_price: Prisma.Decimal;
};

const PURCHASE_ORDER_COLUMNS = `
    po.id, po.slug, po.po_number, po.supplier_id, po.source, po.status, po.currency,
    exchange_rate, exchange_rate_date, po.exchange_rate_history_id, version, po_date, expected_delivery_date,
    notes, total_amount, total_amount_idr, ordered_by, ordered_at,
    po.cancelled_by, po.cancelled_at, po.subtotal_amount, po.subtotal_amount_idr,
    po.supplier_payable_amount, po.supplier_payable_amount_idr,
    po.payment_status, po.destination_warehouse_id, po.created_by, supplier.source AS supplier_source,
    supplier.is_fragrance AS supplier_is_fragrance
`;

type LockedPaymentTerm = {
    id: string; slug: string; po_id: string; percent_of_total: Prisma.Decimal;
    due_date: Date; amount: Prisma.Decimal; amount_idr: Prisma.Decimal;
    status: "UNPAID" | "PAID"; paid_at: Date | null; paid_by: string | null; sort_order: number;
};

const lockPurchaseOrderPaymentTerm = async (
    tx: Prisma.TransactionClient,
    poId: string,
    termSlug: string,
): Promise<LockedPaymentTerm | null> => {
    const rows = await tx.$queryRaw<LockedPaymentTerm[]>(Prisma.sql`
        SELECT id, slug, po_id, percent_of_total, due_date, amount, amount_idr,
               status, paid_at, paid_by, sort_order
        FROM "purchase_order_payment_terms"
        WHERE po_id = ${poId} AND slug = ${termSlug}
        FOR UPDATE
    `);
    return rows[0] ?? null;
};

export async function lockPurchaseOrder(
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<LockedPurchaseOrderRow> {
    const rows = await tx.$queryRaw<LockedPurchaseOrderRow[]>(Prisma.sql`
        SELECT ${Prisma.raw(PURCHASE_ORDER_COLUMNS)}
        FROM "purchase_orders" po
        JOIN "suppliers" supplier ON supplier.id = po.supplier_id
        WHERE po.slug = ${slug}
        FOR UPDATE OF po, supplier
    `);
    const row = rows[0];
    if (!row) throw new NotFoundError("Purchase Order tidak ditemukan");
    return row;
}

export async function lockWorkOrders(
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<LockedWorkOrderRow[]> {
    const ids = [...new Set(workOrderIds)].sort((a, b) => a - b);
    if (ids.length === 0) return [];

    const rows = await tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
        SELECT id, rm_id, month, year, quantity, status
        FROM "rm_work_orders"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id
        FOR UPDATE
    `);
    if (rows.length !== ids.length)
        throw new NotFoundError("Work Order tidak ditemukan");
    return rows;
}

const PURCHASE_ORDER_ITEM_COLUMNS = `
    id, slug, po_id, rm_id, ordered_qty, cancelled_qty, manual_qty, manual_reason, unit_price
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

export type PurchaseDocumentType = "PO" | "RECEIPT";

export async function lockPurchaseDocumentSequence(
    tx: Prisma.TransactionClient,
    documentType: PurchaseDocumentType,
    periodKey: string,
): Promise<number> {
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO "purchase_document_sequences" (document_type, period_key, next_value, updated_at)
        VALUES (${documentType}::"PurchaseDocumentType", ${periodKey}, 1, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (document_type, period_key) DO NOTHING
    `);
    const rows = await tx.$queryRaw<Array<{ next_value: number }>>(Prisma.sql`
        SELECT next_value
        FROM "purchase_document_sequences"
        WHERE document_type = ${documentType}::"PurchaseDocumentType"
          AND period_key = ${periodKey}
        FOR UPDATE
    `);
    const row = rows[0];
    if (!row) {
        throw new ValidationError("Gagal mengalokasikan nomor dokumen");
    }
    if (row.next_value > 9999) {
        throw new ConflictError(
            "Nomor dokumen bulan ini sudah melebihi batas (9999)",
        );
    }
    const value = row.next_value;
    const updated = await tx.$executeRaw(Prisma.sql`
        UPDATE "purchase_document_sequences"
        SET next_value = ${value + 1}, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE document_type = ${documentType}::"PurchaseDocumentType"
          AND period_key = ${periodKey}
          AND next_value = ${value}
    `);
    if (updated !== 1) {
        throw new ConflictError(
            "Terjadi konflik saat mengalokasikan nomor dokumen",
        );
    }
    return value;
}

export function formatPurchaseDocumentNumber(
    documentType: PurchaseDocumentType,
    periodKey: string,
    sequence: number,
): string {
    const prefix = documentType === "PO" ? "PO" : "RCV";
    return `${prefix}-${periodKey}-${String(sequence).padStart(4, "0")}`;
}

export type WorkOrderAllocationPayload = {
    work_order_id: number;
    month: number;
    year: number;
    approved_qty: Prisma.Decimal;
    allocated_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    active_qty: Prisma.Decimal;
};

export type PurchaseOrderItemPayload = {
    slug: string;
    rm_slug: string;
    rm_code: string | null;
    rm_name: string;
    rm_uom: string | null;
    rm_paired_fg: { code: string; name: string } | null;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    unit_price: Prisma.Decimal;
    unit_price_idr: Prisma.Decimal;
    expected_delivery_date: Date | null;
    lead_time: number | null;
    notes: string | null;
    override_reason: string | null;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    line_total: Prisma.Decimal;
    line_total_idr: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    allocations: WorkOrderAllocationPayload[];
    qc?: SupplierCoverageSummary;
};

export type ReceiptItemPayload = {
    slug: string;
    po_item_slug: string;
    rm: { slug: string; code: string | null; name: string; uom: string | null };
    type: "RECEIPT" | "REVERSAL";
    qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    over_receipt_reason: string | null;
    reversal_reason: string | null;
    reversal_of_item_slug: string | null;
    reversed_by_item_slug: string | null;
    is_reversible: boolean;
    created_by: string;
    created_at: Date;
    qc_lot?: { slug: string; lot_code: string } | null;
    count_adjustment_qty?: number;
};

export type ReceiptSummaryPayload = {
    slug: string;
    receipt_number: string;
    type: "RECEIPT" | "REVERSAL";
    warehouse: { slug: string; name: string };
    receipt_date: Date;
    original_receipt_slug: string | null;
    created_by: string;
    created_at: Date;
    qc_incoming?: { slug: string; incoming_number: string } | null;
    items: ReceiptItemPayload[];
};

export type PurchaseOrderDetailPayload = {
    po: Omit<LockedPurchaseOrderRow, "supplier_source" | "supplier_is_fragrance"> & {
        destination_warehouse: { slug: string; name: string } | null;
        created_by: string;
        updated_by: string;
        created_at: Date;
        updated_at: Date;
    };
    supplier: { slug: string; code: string; name: string; currency?: ResponsePurchaseOrderDTO["currency"] } & PurchaseOrderSupplierCategory;
    items: PurchaseOrderItemPayload[];
    receipts: ReceiptSummaryPayload[];
    qc?: SupplierCoverageSummary;
    timeline: ResponsePurchaseOrderDTO["timeline"];
    timeline_legacy_skipped?: boolean;
    charges: Array<{
        slug: string; label: string; charge_type: "PERCENT" | "FIXED";
        percent_value: Prisma.Decimal | null; amount: Prisma.Decimal; amount_idr: Prisma.Decimal;
        treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy;
        category: { slug: string; name: string };
    }>;
    payment_terms: Array<{
        slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal;
        amount_idr: Prisma.Decimal; status: "UNPAID" | "PAID"; paid_at: Date | null;
        documents?: TermDocumentRow[];
    }>;
    approvals: Prisma.PurchaseApprovalGetPayload<{ include: { corrections: { include: { anchor_rm: { select: { slug: true; barcode: true; name: true } } } } } }>[];
};

export type TimelinePayload = Array<{
    type: PurchaseOrderChangeType;
    reason: string | null;
    before: Prisma.JsonValue;
    after: Prisma.JsonValue;
    created_by: string;
    created_at: Date;
}>;
type PurchaseOrderTimelineEntry = NonNullable<ResponsePurchaseOrderDTO["timeline"]>[number];

const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed());
const toMoneyNumber = (value: Prisma.Decimal): number => Number(value.toFixed(2));
const toUnitPriceNumber = (value: Prisma.Decimal): number => Number(value.toFixed(UNIT_PRICE_DECIMALS));
const toDate = (value: Date | null): Date | null =>
    value ? new Date(value.toISOString()) : null;

type CorrectionWithAnchor = PurchaseOrderDetailPayload["approvals"][number]["corrections"][number];
// Prisma's JsonValue and Zod's JSON type differ structurally; validate instead of casting.
const CorrectionJsonSchema = z.json().nullable();

// Legacy rows (free text, orphan target_id, field outside the enum) stay readable but carry no anchor.
const mapApprovalCorrection = (correction: CorrectionWithAnchor): ResponsePurchaseApprovalCorrectionDTO => {
    const parsedField = PurchaseApprovalCorrectionFieldEnumSchema.safeParse(correction.field);
    const field = parsedField.success ? parsedField.data : null;
    const isLegacy = field === null || (correction.anchor_rm_id === null && correction.anchor_sort_order === null);
    const anchorLabel = isLegacy ? null
        : correction.anchor_rm ? [correction.anchor_rm.barcode, correction.anchor_rm.name].filter(Boolean).join(" · ")
        : correction.scope === "PAYMENT_TERM" ? `Termin #${(correction.anchor_sort_order ?? 0) + 1}`
        : `Biaya #${(correction.anchor_sort_order ?? 0) + 1}`;
    return {
        id: correction.id,
        scope: correction.scope,
        field: isLegacy ? null : field,
        anchor_rm_slug: correction.anchor_rm?.slug ?? null,
        anchor_sort_order: correction.anchor_sort_order,
        anchor_label: anchorLabel,
        previous_value: CorrectionJsonSchema.parse(correction.previous_value),
        suggested_value: CorrectionJsonSchema.parse(correction.suggested_value),
        reason: correction.reason,
        status: correction.status,
        outcome: correction.outcome,
        outcome_value: CorrectionJsonSchema.parse(correction.outcome_value),
        is_legacy: isLegacy,
        addressed_at: toDate(correction.addressed_at),
        created_at: correction.created_at,
    };
};

export function mapPurchaseOrderDetail(
    payload: PurchaseOrderDetailPayload,
): ResponsePurchaseOrderDTO {
    const zero = new Prisma.Decimal(0);
    const orderedQty = payload.items.reduce(
        (sum, item) => sum.plus(item.ordered_qty),
        zero,
    );
    const cancelledQty = payload.items.reduce(
        (sum, item) => sum.plus(item.cancelled_qty),
        zero,
    );
    const netReceivedQty = payload.items.reduce(
        (sum, item) => sum.plus(item.net_received_qty),
        zero,
    );
    const missingQty = payload.items.reduce(
        (sum, item) => sum.plus(item.missing_qty),
        zero,
    );
    const openQty = payload.items.reduce(
        (sum, item) => sum.plus(item.open_qty),
        zero,
    );
    const raw = {
        slug: payload.po.slug,
        po_number: payload.po.po_number,
        supplier: payload.supplier,
        category: derivePurchaseOrderCategory(payload.supplier),
        source: payload.po.source,
        status: payload.po.status,
        destination_warehouse: payload.po.destination_warehouse,
        currency: payload.po.currency,
        exchange_rate: toNumber(payload.po.exchange_rate),
        exchange_rate_date: toDate(payload.po.exchange_rate_date),
        exchange_rate_history_id: payload.po.exchange_rate_history_id,
        rate_locked: isRateLocked(payload.po.status),
        version: payload.po.version,
        po_date: payload.po.po_date,
        expected_delivery_date: toDate(payload.po.expected_delivery_date),
        notes: payload.po.notes,
        total_amount: toMoneyNumber(payload.po.total_amount),
        total_amount_idr: toMoneyNumber(payload.po.total_amount_idr),
        subtotal_amount: toMoneyNumber(payload.po.subtotal_amount),
        subtotal_amount_idr: toMoneyNumber(payload.po.subtotal_amount_idr),
        supplier_payable_amount: toMoneyNumber(payload.po.supplier_payable_amount),
        supplier_payable_amount_idr: toMoneyNumber(payload.po.supplier_payable_amount_idr),
        payment_status: payload.po.payment_status,
        ordered_by: payload.po.ordered_by,
        ordered_at: payload.po.ordered_at,
        cancelled_by: payload.po.cancelled_by,
        cancelled_at: payload.po.cancelled_at,
        created_by: payload.po.created_by,
        updated_by: payload.po.updated_by,
        created_at: payload.po.created_at,
        updated_at: payload.po.updated_at,
        items: payload.items.map((item) => ({
            slug: item.slug,
            rm: {
                slug: item.rm_slug,
                code: item.rm_code,
                name: item.rm_name,
                uom: item.rm_uom,
                paired_fg: item.rm_paired_fg,
            },
            ordered_qty: toNumber(item.ordered_qty),
            net_received_qty: toNumber(item.net_received_qty),
            missing_qty: toNumber(item.missing_qty),
            cancelled_qty: toNumber(item.cancelled_qty),
            open_qty: toNumber(item.open_qty),
            manual_qty: toNumber(item.manual_qty),
            unit_price: toNumber(item.unit_price),
            unit_price_idr: toUnitPriceNumber(item.unit_price_idr),
            line_total: toMoneyNumber(item.line_total),
            line_total_idr: toMoneyNumber(item.line_total_idr),
            expected_delivery_date: toDate(item.expected_delivery_date),
            estimated_arrival_date:
                item.lead_time === null
                    ? null
                    : new Date(payload.po.po_date.getTime() + item.lead_time * MS_PER_DAY),
            notes: item.notes,
            override_reason: item.override_reason,
            allocations: item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                month: allocation.month,
                year: allocation.year,
                approved_qty: toNumber(allocation.approved_qty),
                allocated_qty: toNumber(allocation.allocated_qty),
                cancelled_qty: toNumber(allocation.cancelled_qty),
                active_qty: toNumber(allocation.active_qty),
            })),
            qc: item.qc,
        })),
        receipts: payload.receipts.map((receipt) => ({
            slug: receipt.slug,
            receipt_number: receipt.receipt_number,
            type: receipt.type,
            warehouse: receipt.warehouse,
            receipt_date: receipt.receipt_date,
            original_receipt_slug: receipt.original_receipt_slug,
            created_by: receipt.created_by,
            created_at: receipt.created_at,
            qc_incoming: receipt.qc_incoming,
            items: receipt.items.map((item) => ({
                slug: item.slug,
                po_item_slug: item.po_item_slug,
                rm: item.rm,
                type: item.type,
                qty: toNumber(item.qty),
                missing_qty: toNumber(item.missing_qty),
                over_receipt_reason: item.over_receipt_reason,
                reversal_reason: item.reversal_reason,
                reversal_of_item_slug: item.reversal_of_item_slug,
                reversed_by_item_slug: item.reversed_by_item_slug,
                is_reversible: item.is_reversible,
                created_by: item.created_by,
                created_at: item.created_at,
                qc_lot: item.qc_lot,
                count_adjustment_qty: item.count_adjustment_qty,
            })),
        })),
        timeline: payload.timeline,
        timeline_legacy_skipped: payload.timeline_legacy_skipped,
        charges: payload.charges.map((charge) => ({
            slug: charge.slug, label: charge.label, charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toMoneyNumber(charge.percent_value),
            amount: toMoneyNumber(charge.amount), amount_idr: toMoneyNumber(charge.amount_idr),
            category: charge.category, treatment: charge.treatment, billed_by: charge.billed_by,
        })),
        charge_breakdown: chargeBreakdownFromRows(payload.charges, payload.po.subtotal_amount, payload.po.subtotal_amount_idr),
        payment_terms: payload.payment_terms.map((term) => ({
            slug: term.slug, percent_of_total: toMoneyNumber(term.percent_of_total), due_date: term.due_date,
            amount: toMoneyNumber(term.amount), amount_idr: toMoneyNumber(term.amount_idr), status: term.status,
            paid_at: toDate(term.paid_at),
            ...(term.documents ? { documents: term.documents.map(toTermDocumentDTO) } : {}),
        })),
        approvals: payload.approvals.map((approval) => ({
            id: approval.id,
            submission_no: approval.submission_no,
            po_version: approval.po_version,
            submitted_by: approval.submitted_by,
            submitted_at: approval.submitted_at,
            decision: approval.decision,
            decided_by: approval.decided_by,
            decided_at: toDate(approval.decided_at),
            reason: approval.reason,
            created_at: approval.created_at,
            corrections: approval.corrections.map(mapApprovalCorrection),
        })),
        pending_submission: payload.approvals.find((approval) => approval.decision === "PENDING")
            ? (() => {
                  const pending = payload.approvals.find((approval) => approval.decision === "PENDING");
                  if (!pending) return null;
                  return {
                      submitted_by: pending.submitted_by,
                      submitted_at: pending.submitted_at,
                      submission_no: pending.submission_no,
                  };
              })()
            : null,
        item_count: payload.items.length,
        ordered_qty: toNumber(orderedQty),
        net_received_qty: toNumber(netReceivedQty),
        missing_qty: toNumber(missingQty),
        cancelled_qty: toNumber(cancelledQty),
        open_qty: toNumber(openQty),
        qc: payload.qc,
    };
    return ResponsePurchaseOrderSchema.parse(raw);
}

export type PurchaseOrderListRowPayload = {
    slug: string;
    po_number: string | null;
    supplier: { slug: string; code: string; name: string } & PurchaseOrderSupplierCategory;
    source: PurchaseOrderSource;
    status: PurchaseOrderStatus;
    currency: PurchaseOrderCurrency;
    exchange_rate: Prisma.Decimal;
    exchange_rate_date: Date | null;
    exchange_rate_history_id: string | null;
    version: number;
    po_date: Date;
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
    updated_by: string;
    created_at: Date;
    updated_at: Date;
    item_count: number;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    correction_requested?: boolean;
    qc?: SupplierCoverageSummary;
};

export function mapPurchaseOrderListRow(
    row: PurchaseOrderListRowPayload,
): ResponsePurchaseOrderDTO {
    return ResponsePurchaseOrderSchema.parse({
        slug: row.slug,
        po_number: row.po_number,
        supplier: row.supplier,
        category: derivePurchaseOrderCategory(row.supplier),
        source: row.source,
        status: row.status,
        currency: row.currency,
        exchange_rate: toNumber(row.exchange_rate),
        exchange_rate_date: toDate(row.exchange_rate_date),
        exchange_rate_history_id: row.exchange_rate_history_id,
        rate_locked: isRateLocked(row.status),
        version: row.version,
        po_date: row.po_date,
        expected_delivery_date: toDate(row.expected_delivery_date),
        notes: row.notes,
        total_amount: toMoneyNumber(row.total_amount),
        total_amount_idr: toMoneyNumber(row.total_amount_idr),
        subtotal_amount: toMoneyNumber(row.subtotal_amount),
        subtotal_amount_idr: toMoneyNumber(row.subtotal_amount_idr),
        supplier_payable_amount: toMoneyNumber(row.supplier_payable_amount),
        supplier_payable_amount_idr: toMoneyNumber(row.supplier_payable_amount_idr),
        payment_status: row.payment_status,
        ordered_by: row.ordered_by,
        ordered_at: row.ordered_at,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        created_by: row.created_by,
        updated_by: row.updated_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        item_count: row.item_count,
        ordered_qty: toNumber(row.ordered_qty),
        net_received_qty: toNumber(row.net_received_qty),
        missing_qty: toNumber(row.missing_qty),
        cancelled_qty: toNumber(row.cancelled_qty),
        open_qty: toNumber(row.open_qty),
        correction_requested: row.correction_requested,
        qc: row.qc,
    });
}

const OrderedAfterSchema = z.object({ status: z.literal("ORDERED"), version: z.number(), po_number: z.string().min(1) });
const SubmittedAfterSchema = z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number() });
const ApprovedBeforeSchema = z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number() });
const CorrectionAfterSchema = z.object({ status: z.literal("DRAFT"), version: z.number() });
// Migrated audits carry internal metadata that must not enter the public response.
const PersistedAmendPayloadSchema = PurchaseOrderAmendAuditSchema.strip();
const CancelledBodySchema = z.object({ version: z.number(), status: z.enum(PurchaseOrderStatus) });
const SUPPORTED_TIMELINE_TYPES = new Set([
    "SUBMITTED",
    "APPROVED",
    "CORRECTION_REQUESTED",
    "AMENDED",
    "REMAINDER_CANCELLED",
    "PAYMENT_TERMS_AMENDED",
    "PAYMENT_TERM_PAID",
    "PAYMENT_TERM_UNPAID",
    "PAYMENT_TERM_DOCUMENT_ADDED",
    "PAYMENT_TERM_DOCUMENT_REMOVED",
]);

export const hasSkippedPurchaseOrderTimeline = (rows: TimelinePayload): boolean =>
    rows.some((row) => row.type === "ORDERED" || !SUPPORTED_TIMELINE_TYPES.has(row.type));

export function mapPurchaseOrderTimeline(
    rows: TimelinePayload,
): ResponsePurchaseOrderDTO["timeline"] {
    return rows.map((row): PurchaseOrderTimelineEntry | null => {
        switch (row.type) {
            case "SUBMITTED": {
                const before = z.object({ status: z.literal("DRAFT"), version: z.number() }).parse(row.before);
                const after = SubmittedAfterSchema.parse(row.after);
                return { type: "SUBMITTED", reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "APPROVED": {
                const before = ApprovedBeforeSchema.parse(row.before);
                const after = OrderedAfterSchema.parse(row.after);
                return { type: "APPROVED", reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "CORRECTION_REQUESTED": {
                const before = ApprovedBeforeSchema.parse(row.before);
                const after = CorrectionAfterSchema.parse(row.after);
                if (!row.reason?.trim()) throw new ValidationError("Timeline CORRECTION_REQUESTED wajib memiliki alasan");
                return { type: "CORRECTION_REQUESTED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "ORDERED":
                logger.warn("Skipping unsupported historical PurchaseOrderChange timeline type", { type: row.type, created_by: row.created_by, created_at: row.created_at });
                return null;
            case "AMENDED": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline AMENDED wajib memiliki alasan");
                const before = PersistedAmendPayloadSchema.parse(row.before);
                const after = PersistedAmendPayloadSchema.parse(row.after);
                return { type: "AMENDED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERMS_AMENDED": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERMS_AMENDED wajib memiliki alasan");
                const auditTerm = z.object({ slug: z.string().nullable(), percent_of_total: z.number(), due_date: zDate, amount: z.number().nonnegative(), amount_idr: z.number().nonnegative(), status: z.enum(["UNPAID", "PAID"]), paid_at: zDate.nullable(), paid_by: z.string().nullable(), sort_order: z.number().int().nonnegative() });
                const before = z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(auditTerm).optional() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(auditTerm).optional() }).parse(row.after);
                return { type: "PAYMENT_TERMS_AMENDED" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before: { version: before.version, ...(before.term_count === undefined ? {} : { term_count: before.term_count }), ...(before.terms === undefined ? {} : { terms: before.terms }) }, after: { version: after.version, ...(after.term_count === undefined ? {} : { term_count: after.term_count }), ...(after.terms === undefined ? {} : { terms: after.terms }) } };
            }
            case "PAYMENT_TERM_PAID": {
                const before = z.object({ version: z.number().int().positive() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative() }).parse(row.after);
                return { type: "PAYMENT_TERM_PAID" as const, reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERM_UNPAID": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERM_UNPAID wajib memiliki alasan");
                const before = z.object({ version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative(), paid_at: zDate, paid_by: z.string() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive() }).parse(row.after);
                return { type: "PAYMENT_TERM_UNPAID" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERM_DOCUMENT_ADDED":
            case "PAYMENT_TERM_DOCUMENT_REMOVED": {
                const before = z.object({ version: z.number().int().positive() }).parse(row.before);
                const after = z.object({
                    version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(),
                    document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string(),
                }).parse(row.after);
                if (row.type === "PAYMENT_TERM_DOCUMENT_ADDED") {
                    return { type: "PAYMENT_TERM_DOCUMENT_ADDED" as const, reason: null, actor: row.created_by, created_at: row.created_at, before, after };
                }
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERM_DOCUMENT_REMOVED wajib memiliki alasan");
                return { type: "PAYMENT_TERM_DOCUMENT_REMOVED" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "REMAINDER_CANCELLED": {
                const before = CancelledBodySchema.parse(row.before);
                const after = CancelledBodySchema.parse(row.after);
                if (!row.reason?.trim()) throw new ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki alasan");
                return { type: "REMAINDER_CANCELLED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before: { version: before.version, status: before.status }, after: { version: after.version, status: after.status } };
            }
            default: {
                const exhaustive: never = row.type;
                logger.warn("Skipping unknown PurchaseOrderChange timeline type", { type: exhaustive, created_by: row.created_by, created_at: row.created_at });
                return null;
            }
        }
    }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}


type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";

const assertDraftPaymentTermsMutable = async (
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<void> => {
    const paid = await tx.purchaseOrderPaymentTerm.findFirst({
        where: { po_id: poId, status: "PAID" },
        select: { id: true },
    });
    if (paid) {
        throw new ValidationError(
            "Termin PAID pada Purchase Order DRAFT harus diselesaikan sebelum draft diubah",
        );
    }
};

export const updateDraftFinancials = async (
    slug: string,
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "charges" | "payment_terms">,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => prisma.$transaction(async (tx) => {
    const po = await lockPurchaseOrder(tx, slug);
    assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
    if (po.status !== "DRAFT") throw new ValidationError("Hanya draft yang dapat diubah");
    await assertDraftPaymentTermsMutable(tx, po.id);
    if (po.version !== body.expected_version) stalePurchaseOrder();

    const items = await tx.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { ordered_qty: true, unit_price: true } });
    const charges = body.charges === undefined
        ? chargeInputsFromRows(await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } }))
        : await resolveChargeCategories(tx, body.charges, po.id);
    const totals = calculatePurchaseOrderTotals(items.map((item) => ({ orderedQty: item.ordered_qty, unitPrice: item.unit_price })), po.exchange_rate, charges);
    assertPurchaseTotalsWithinBounds(totals);
    const terms = body.payment_terms === undefined
        ? calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } }).then((rows) => rows.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date }))))
        : calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms);

    // Financial totals are coupled: charges change the base used for payment
    // term amounts. Replace both child collections atomically while leaving PO
    // items and allocations untouched.
    await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
    await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id } });
    await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, terms);
    // The PO row is held by lockPurchaseOrder for this transaction, so this
    // single-record update cannot reach P2025 without an invariant violation.
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { total_amount: totals.totalAmount, total_amount_idr: totals.totalAmountIdr, supplier_payable_amount: totals.supplierPayableAmount, supplier_payable_amount_idr: totals.supplierPayableAmountIdr, subtotal_amount: totals.subtotalAmount, subtotal_amount_idr: totals.subtotalAmountIdr, version: { increment: 1 }, updated_by: actorEmail } });
    return po.slug;
}).then((resultSlug) => resolveDetail(resultSlug, actor, false));

export const makeSlug = (prefix: string): string =>
    `${prefix}-${randomUUID().slice(0, 12)}`;

const createChargesAndPaymentTerms = async (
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
                sort_order: term.sortOrder,
            })),
        });
    }
};

/**
 * Server-authoritative exchange rate resolution (spec §9.2): for IDR the
 * server unconditionally fixes exchange_rate=1 / exchange_rate_date=null —
 * any client-supplied value for an IDR currency is ignored, never used as a
 * fallback-when-omitted default. For non-IDR, the client must supply a rate
 * unless `fallback` (e.g. the PO's current committed rate on amend, when the
 * supplier/currency itself is not changing) is provided.
 */
function resolvePurchaseExchangeRate(input: {
    currency: Currency;
    clientExchangeRate?: number;
    clientExchangeRateDate?: Date | null;
    fallback?: { exchangeRate: Prisma.Decimal; exchangeRateDate: Date | null };
}): { exchangeRate: Prisma.Decimal; exchangeRateDate: Date | null } {
    if (input.currency === "IDR") {
        return { exchangeRate: new Prisma.Decimal(1), exchangeRateDate: null };
    }
    if (input.clientExchangeRate !== undefined) {
        return {
            exchangeRate: new Prisma.Decimal(input.clientExchangeRate),
            exchangeRateDate: input.clientExchangeRateDate ?? null,
        };
    }
    if (input.fallback) return input.fallback;
    throw new ValidationError(
        "Exchange rate wajib diisi untuk supplier non-IDR",
    );
}

export async function resolveDetail(
    slug: string,
    actor: RequestUser,
    enforceRead = true,
): Promise<ResponsePurchaseOrderDTO> {
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug },
        include: {
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true, currency: true } },
            destination_warehouse: { select: { slug: true, name: true } },
            items: {
                include: {
                    rm: {
                        select: {
                            slug: true,
                            barcode: true,
                            name: true,
                            unit: { select: { name: true } },
                            paired_fg: { select: { code: true, name: true, deleted_at: true } },
                        },
                    },
                    allocations: {
                        include: {
                            work_order: {
                                select: {
                                    id: true,
                                    month: true,
                                    year: true,
                                    quantity: true,
                                },
                            },
                        },
                    },
                },
            },
            receipts: {
                orderBy: { created_at: "asc" },
                include: {
                    warehouse: { select: { slug: true, name: true } },
                    qc_incomings: { select: { slug: true, incoming_number: true } },
                    items: {
                        include: {
                            qc_lots: { select: { slug: true, lot_code: true } },
                            quantity_corrections: { select: { delta_qty: true } },
                            po_item: {
                                select: {
                                    slug: true,
                                    rm: {
                                        select: {
                                            slug: true,
                                            barcode: true,
                                            name: true,
                                            unit: { select: { name: true } },
                                        },
                                    },
                                },
                            },
                            reversal_of: {
                                include: {
                                    receipt: { select: { slug: true } },
                                },
                            },
                            reversed_by: { select: { slug: true } },
                        },
                    },
                },
            },
            changes: { orderBy: { created_at: "asc" as const } },
            approvals: {
                orderBy: { submission_no: "asc" as const },
                include: { corrections: { orderBy: { created_at: "asc" as const }, include: { anchor_rm: { select: { slug: true, barcode: true, name: true } } } } },
            },
            charges: { orderBy: { sort_order: "asc" as const }, include: { category: { select: { slug: true, name: true } } } },
            payment_terms: { orderBy: { sort_order: "asc" as const } },
        },
    });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    if (enforceRead) assertPurchaseOrderPermission(actor, po.supplier, "read");

    const supplierMaterials = await prisma.supplierMaterial.findMany({
        where: {
            supplier_id: po.supplier_id,
            raw_material_id: { in: po.items.map((item) => item.rm_id) },
        },
        select: { raw_material_id: true, lead_time: true },
    });
    const leadTimeByRmId = new Map(
        supplierMaterials.map((material) => [material.raw_material_id, material.lead_time]),
    );
    const exchangeRate = new Prisma.Decimal(po.exchange_rate);
    const coverageRows = await loadSupplierCoverage(prisma, [po.id]);
    const coverageByItemId = new Map(coverageRows.map((row) => [row.po_item_id, row]));
    const detailItems: PurchaseOrderItemPayload[] = po.items.map((item) => {
        const coverage = coverageByItemId.get(item.id);
        // supplier_received = net receipts + net count corrections; missing keeps the legacy settled meaning.
        const netReceivedQty = coverage?.supplier_received_qty ?? new Prisma.Decimal(0);
        const missingQty = coverage?.legacy_missing_qty ?? new Prisma.Decimal(0);
        const orderedQty = item.ordered_qty;
        // Rows written by the previous API during rollout have null snapshots.
        const fallback = lineSnapshot(orderedQty, item.unit_price, exchangeRate);
        const openQty = coverage?.open_qty ?? orderedQty.minus(item.cancelled_qty);
        return {
            slug: item.slug,
            rm_slug: item.rm.slug,
            rm_code: item.rm.barcode,
            rm_name: item.rm.name,
            rm_uom: item.rm.unit?.name ?? null,
            rm_paired_fg: item.rm.paired_fg && item.rm.paired_fg.deleted_at === null
                ? { code: item.rm.paired_fg.code, name: item.rm.paired_fg.name }
                : null,
            ordered_qty: orderedQty,
            cancelled_qty: item.cancelled_qty,
            manual_qty: item.manual_qty,
            unit_price: item.unit_price,
            unit_price_idr: item.unit_price_idr ?? fallback.unit_price_idr,
            expected_delivery_date: item.expected_delivery_date,
            lead_time: leadTimeByRmId.get(item.rm_id) ?? null,
            notes: item.notes,
            override_reason: item.override_reason,
            net_received_qty: netReceivedQty,
            missing_qty: missingQty,
            line_total: item.line_total ?? fallback.line_total,
            line_total_idr: item.line_total_idr ?? fallback.line_total_idr,
            open_qty: openQty,
            allocations: item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                month: allocation.work_order.month,
                year: allocation.work_order.year,
                approved_qty: allocation.work_order.quantity,
                allocated_qty: allocation.allocated_qty,
                cancelled_qty: allocation.cancelled_qty,
                active_qty: allocation.allocated_qty.minus(
                    allocation.cancelled_qty,
                ),
            })),
            qc: summarizeSupplierCoverage(coverage ? [coverage] : []),
        };
    });

    const receiptSummaries: ReceiptSummaryPayload[] = po.receipts.map(
        (receipt) => {
            const items: ReceiptItemPayload[] = receipt.items.map((item) => ({
                slug: item.slug,
                po_item_slug: item.po_item.slug,
                rm: {
                    slug: item.po_item.rm.slug,
                    code: item.po_item.rm.barcode,
                    name: item.po_item.rm.name,
                    uom: item.po_item.rm.unit?.name ?? null,
                },
                type: item.type,
                qty: item.qty,
                missing_qty: item.missing_qty,
                over_receipt_reason: item.over_receipt_reason,
                reversal_reason: item.reversal_reason,
                reversal_of_item_slug: item.reversal_of?.slug ?? null,
                reversed_by_item_slug: item.reversed_by?.slug ?? null,
                // A receipt item of a QC lot is corrected through QC, never through the legacy reversal.
                is_reversible:
                    item.type === "RECEIPT" && item.qty.gt(0) && item.reversed_by === null && item.qc_lots.length === 0,
                created_by: item.created_by,
                created_at: item.created_at,
                qc_lot: item.qc_lots[0] ?? null,
                count_adjustment_qty: Number(item.quantity_corrections
                    .reduce((sum, correction) => sum.plus(correction.delta_qty), new Prisma.Decimal(0))
                    .toFixed(2)) + 0,
            }));
            return {
                slug: receipt.slug,
                receipt_number: receipt.receipt_number,
                type: receipt.type,
                warehouse: receipt.warehouse,
                receipt_date: receipt.receipt_date,
                original_receipt_slug: items[0]?.reversal_of_item_slug
                    ? (receipt.items.find((item) => item.reversal_of)
                          ?.reversal_of?.receipt.slug ?? null)
                    : null,
                created_by: receipt.created_by,
                created_at: receipt.created_at,
                qc_incoming: receipt.qc_incomings[0] ?? null,
                items,
            };
        },
    );

    const documents = await prisma.purchaseOrderPaymentTermDocument.findMany({
        where: { po_id: po.id, deleted_at: null },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
    const payload: PurchaseOrderDetailPayload = {
        po: po,
        supplier: po.supplier,
        items: detailItems,
        receipts: receiptSummaries,
        qc: summarizeSupplierCoverage(coverageRows),
        timeline: mapPurchaseOrderTimeline(po.changes),
        timeline_legacy_skipped: hasSkippedPurchaseOrderTimeline(po.changes),
        charges: po.charges,
        payment_terms: po.payment_terms.map((term) => ({
            ...term,
            documents: documents.filter((document) => document.term_slug === term.slug),
        })),
        approvals: po.approvals,
    };
    return { ...mapPurchaseOrderDetail(payload), viewer_can_decide: await viewerCanDecide(po, actor) };
}

// #110 AC10 (N9): display flag only, from unlocked reads; the decision endpoints stay the authority.
async function viewerCanDecide(
    po: { status: string; created_by: string; supplier: Parameters<typeof assertPurchaseOrderPermission>[1]; approvals: Array<{ decision: string; submitted_by: string; submission_no: number }> },
    actor: RequestUser,
): Promise<boolean> {
    if (po.status !== "PENDING_APPROVAL") return false;
    try {
        assertPurchaseOrderPermission(actor, po.supplier, "approve");
    } catch {
        return false;
    }
    const pending = po.approvals.filter((row) => row.decision === "PENDING").sort((a, b) => b.submission_no - a.submission_no)[0];
    if (!pending) return false;
    const me = actor.email.trim().toLowerCase();
    if (pending.submitted_by.trim().toLowerCase() === me || po.created_by.trim().toLowerCase() === me) return false;
    // canDecide reads the system bypass from the approver's Position in the database (BR5).
    return canDecide(await lockDecisionParties(prisma, actor.email, pending.submitted_by, { lock: false }));
}

export const detail = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> =>
    resolveDetail(slug, actor);

// Internal use only: fetches PO detail for a write-flow caller that already validated
// a stronger permission (write/order/delete) on this supplier — skips the redundant read check.
export const detailForWrite = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> =>
    resolveDetail(slug, actor, false);

type PurchaseOrderListFilters = Pick<
    QueryPurchaseOrderDTO,
    "status" | "scope" | "supplier_slug" | "rm_slug" | "po_month" | "po_year" | "payment_status"
>;

/** PO-level filters shared by the PO list and the per-item line list. */
function buildPurchaseOrderListWhere(
    query: PurchaseOrderListFilters,
    categories: readonly PurchaseOrderCategoryDTO[],
    options: { includeRmFilter: boolean } = { includeRmFilter: true },
): Prisma.PurchaseOrderWhereInput {
    const poMonth = query.po_month !== undefined ? Number(query.po_month) : undefined;
    const poYear = query.po_year !== undefined ? Number(query.po_year) : undefined;
    const categoryWhere = supplierCategoryWhere(categories);
    const listStatusFilter = query.status !== undefined
        ? query.status
        : query.scope === "draft"
            ? { in: ["DRAFT", "PENDING_APPROVAL"] as PurchaseOrderStatus[] }
            : { notIn: ["DRAFT", "PENDING_APPROVAL"] as PurchaseOrderStatus[] };
    return {
        status: listStatusFilter,
        ...(query.supplier_slug
            ? { supplier: { is: { AND: [{ slug: query.supplier_slug }, categoryWhere] } } }
            : { supplier: { is: categoryWhere } }),
        ...(options.includeRmFilter && query.rm_slug
            ? { items: { some: { rm: { slug: query.rm_slug } } } }
            : {}),
        ...(poMonth !== undefined && poYear !== undefined
            ? {
                  po_date: {
                      gte: new Date(Date.UTC(poYear, poMonth - 1, 1)),
                      lt: new Date(Date.UTC(poYear, poMonth, 1)),
                  },
              }
            : poYear !== undefined
              ? {
                    po_date: {
                        gte: new Date(Date.UTC(poYear, 0, 1)),
                        lt: new Date(Date.UTC(poYear + 1, 0, 1)),
                    },
                }
              : {}),
        ...(query.payment_status === undefined ? {} : { payment_status: query.payment_status }),
    };
}

export const list = async (
    query: QueryPurchaseOrderDTO,
    actor: RequestUser,
): Promise<
    PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>
> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    const { skip, take: limit } = GetPagination(page, take);
    const poMonth =
        query.po_month !== undefined ? Number(query.po_month) : undefined;
    const poYear =
        query.po_year !== undefined ? Number(query.po_year) : undefined;

    const readableCategories = purchaseOrderCategoriesForAction(actor, "read");
    if (readableCategories.length === 0) return { items: [], total: 0, page, take: limit, query };
    if (query.category && !readableCategories.includes(query.category)) {
        return { items: [], total: 0, page, take: limit, query };
    }
    const categories = query.category ? [query.category] : readableCategories;
    const where = buildPurchaseOrderListWhere(query, categories);

    const sortBy = query.sort_by ?? "created_at";
    const sortOrder = query.sort_order ?? "desc";
    const orderBy: Prisma.PurchaseOrderOrderByWithRelationInput[] = [
        sortBy === "po_date"
            ? { po_date: sortOrder }
            : sortBy === "po_number"
              ? { po_number: { sort: sortOrder, nulls: "last" } }
              : sortBy === "total_amount"
                ? { total_amount: sortOrder }
                : { created_at: sortOrder },
        { id: "asc" },
    ];

    // Prisma's cross-relation OR scans all POs. Resolve the UNION and count in
    // SQL; only one bounded page of IDs crosses into JS for existing hydration.
    let searchPage: { id: string | null; total: bigint }[] | undefined;
    if (query.search) {
        // Preserve Prisma contains/ILIKE wildcard behavior (unlike open-lines).
        const pattern = `%${query.search}%`;
        const categorySql = Prisma.join(categories.map((category) => category === "FRAGRANCE"
            ? Prisma.sql`supplier.is_fragrance = TRUE`
            : category === "IMPORT"
              ? Prisma.sql`(supplier.is_fragrance = FALSE AND supplier.source = 'IMPORT')`
              : Prisma.sql`(supplier.is_fragrance = FALSE AND supplier.source = 'LOCAL')`), " OR ");
        const dateFilter = poYear === undefined ? Prisma.empty : Prisma.sql`
            AND po.po_date >= ${new Date(Date.UTC(poYear, (poMonth ?? 1) - 1, 1))}
            AND po.po_date < ${new Date(Date.UTC(poMonth === undefined ? poYear + 1 : poYear, poMonth ?? 0, 1))}`;
        const sortColumn = sortBy === "po_date" ? Prisma.sql`po_date`
            : sortBy === "po_number" ? Prisma.sql`po_number`
            : sortBy === "total_amount" ? Prisma.sql`total_amount` : Prisma.sql`created_at`;
        const direction = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        const nullsLast = sortBy === "po_number" ? Prisma.sql` NULLS LAST` : Prisma.empty;
        const listStatusSql = query.status !== undefined
            ? Prisma.sql`po.status = ${query.status}::"PurchaseOrderStatus"`
            : query.scope === "draft"
                ? Prisma.sql`po.status IN ('DRAFT'::"PurchaseOrderStatus", 'PENDING_APPROVAL'::"PurchaseOrderStatus")`
                : Prisma.sql`po.status NOT IN ('DRAFT'::"PurchaseOrderStatus", 'PENDING_APPROVAL'::"PurchaseOrderStatus")`;
        searchPage = await prisma.$queryRaw<{ id: string | null; total: bigint }[]>(Prisma.sql`
            WITH matched_ids AS (
                SELECT id FROM purchase_orders WHERE po_number ILIKE ${pattern}
                UNION SELECT id FROM purchase_orders WHERE slug ILIKE ${pattern}
                UNION SELECT po_id FROM purchase_order_items WHERE rm_code_snapshot ILIKE ${pattern}
                UNION SELECT po_id FROM purchase_order_items WHERE rm_name_snapshot ILIKE ${pattern}
            ), filtered AS (
                SELECT po.id, po.po_date, po.po_number, po.total_amount, po.created_at
                FROM matched_ids matched
                JOIN purchase_orders po ON po.id = matched.id
                JOIN suppliers supplier ON supplier.id = po.supplier_id
                WHERE (${categorySql})
                  AND ${listStatusSql}
                  ${query.supplier_slug ? Prisma.sql`AND supplier.slug = ${query.supplier_slug}` : Prisma.empty}
                  ${query.rm_slug ? Prisma.sql`AND EXISTS (
                      SELECT 1 FROM purchase_order_items item JOIN raw_materials rm ON rm.id = item.rm_id
                      WHERE item.po_id = po.id AND rm.slug = ${query.rm_slug}
                  )` : Prisma.empty}
                  ${dateFilter}
                  ${query.payment_status === undefined ? Prisma.empty
                    : Prisma.sql`AND po.payment_status = ${query.payment_status}::"PurchaseOrderPaymentStatus"`}
            ), totals AS (SELECT COUNT(*) AS total FROM filtered), page AS (
                SELECT id FROM filtered ORDER BY ${sortColumn} ${direction}${nullsLast}, id ASC LIMIT ${limit} OFFSET ${skip}
            )
            SELECT page.id, totals.total FROM totals LEFT JOIN page ON TRUE
        `);
    }
    const [rows, total] = await Promise.all([
        prisma.purchaseOrder.findMany({
            where: searchPage ? { ...where, id: { in: searchPage.flatMap((row) => row.id === null ? [] : [row.id]) } } : where,
            skip: searchPage ? 0 : skip,
            take: limit,
            orderBy,
            include: {
                supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
                items: {
                    select: { id: true },
                },
                approvals: { orderBy: { submission_no: "desc" }, take: 1, select: { decision: true } },
            },
        }),
        searchPage ? Number(searchPage[0]?.total ?? 0n) : prisma.purchaseOrder.count({ where }),
    ]);

    const coverageRows = await loadSupplierCoverage(prisma, rows.map((row) => row.id));
    const coverageByPoId = new Map<string, SupplierCoverageRow[]>();
    for (const coverage of coverageRows) {
        coverageByPoId.set(coverage.po_id, [...(coverageByPoId.get(coverage.po_id) ?? []), coverage]);
    }
    const sumOf = (list: readonly SupplierCoverageRow[], pick: (row: SupplierCoverageRow) => Prisma.Decimal) =>
        list.reduce((sum, row) => sum.plus(pick(row)), new Prisma.Decimal(0));

    const items = rows.map((row) => {
        const coverage = coverageByPoId.get(row.id) ?? [];
        const orderedQty = sumOf(coverage, (line) => line.ordered_qty);
        const cancelledQty = sumOf(coverage, (line) => line.cancelled_qty);
        const netReceivedQty = sumOf(coverage, (line) => line.supplier_received_qty);
        const missingQty = sumOf(coverage, (line) => line.legacy_missing_qty);
        const openQty = sumOf(coverage, (line) => line.open_qty);
        return mapPurchaseOrderListRow({
            slug: row.slug,
            po_number: row.po_number,
            supplier: row.supplier,
            source: row.source,
            status: row.status,
            currency: row.currency,
            exchange_rate: row.exchange_rate,
            exchange_rate_date: row.exchange_rate_date,
            exchange_rate_history_id: row.exchange_rate_history_id,
            version: row.version,
            po_date: row.po_date,
            expected_delivery_date: row.expected_delivery_date,
            notes: row.notes,
            total_amount: row.total_amount,
            total_amount_idr: row.total_amount_idr,
            subtotal_amount: row.subtotal_amount,
            subtotal_amount_idr: row.subtotal_amount_idr,
            supplier_payable_amount: row.supplier_payable_amount,
            supplier_payable_amount_idr: row.supplier_payable_amount_idr,
            payment_status: row.payment_status,
            ordered_by: row.ordered_by,
            ordered_at: row.ordered_at,
            cancelled_by: row.cancelled_by,
            cancelled_at: row.cancelled_at,
            created_by: row.created_by,
            updated_by: row.updated_by,
            created_at: row.created_at,
            updated_at: row.updated_at,
            item_count: row.items.length,
            ordered_qty: orderedQty,
            net_received_qty: netReceivedQty,
            missing_qty: missingQty,
            cancelled_qty: cancelledQty,
            open_qty: openQty,
            // Latest approval decides it, so reason-only corrections and item-less drafts are flagged too.
            correction_requested: row.status === "DRAFT" && row.approvals[0]?.decision === "CORRECTION_REQUESTED",
            qc: summarizeSupplierCoverage(coverage),
        });
    });

    return { items, total, page, take: limit, query };
};

/**
 * Lifecycle per-item list. PO-level filters come from the shared list builder;
 * rm_slug and search filter individual lines. One extra row on each side of the
 * page tells whether the first/last PO group continues across the page boundary.
 */
export const listLines = async (
    query: QueryPurchaseOrderLineDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    const { skip, take: limit } = GetPagination(page, take);

    const readableCategories = purchaseOrderCategoriesForAction(actor, "read");
    if (readableCategories.length === 0) return { items: [], total: 0, page, take: limit, query };
    if (query.category && !readableCategories.includes(query.category)) {
        return { items: [], total: 0, page, take: limit, query };
    }
    const categories = query.category ? [query.category] : readableCategories;

    const where: Prisma.PurchaseOrderItemWhereInput = {
        po: buildPurchaseOrderListWhere(query, categories, { includeRmFilter: false }),
        ...(query.rm_slug ? { rm: { slug: query.rm_slug } } : {}),
        ...(query.search
            ? {
                  OR: [
                      { po: { po_number: { contains: query.search, mode: "insensitive" } } },
                      { po: { slug: { contains: query.search, mode: "insensitive" } } },
                      { rm_code_snapshot: { contains: query.search, mode: "insensitive" } },
                      { rm_name_snapshot: { contains: query.search, mode: "insensitive" } },
                  ],
              }
            : {}),
    };

    const sortOrder = query.sort_order ?? "desc";
    const sortBy = query.sort_by ?? "created_at";
    const poOrder: Prisma.PurchaseOrderItemOrderByWithRelationInput =
        sortBy === "po_date"
            ? { po: { po_date: sortOrder } }
            : sortBy === "po_number"
              ? { po: { po_number: { sort: sortOrder, nulls: "last" } } }
              : sortBy === "total_amount"
                ? { po: { total_amount: sortOrder } }
                : { po: { created_at: sortOrder } };

    const lookBehind = skip > 0 ? 1 : 0;
    const [windowRows, total] = await Promise.all([
        prisma.purchaseOrderItem.findMany({
            where,
            orderBy: [poOrder, { po_id: "asc" }, { created_at: "asc" }, { id: "asc" }],
            skip: skip - lookBehind,
            take: limit + lookBehind + 1,
            include: {
                po: {
                    select: {
                        slug: true,
                        po_number: true,
                        status: true,
                        currency: true,
                        exchange_rate: true,
                        po_date: true,
                        supplier_id: true,
                        supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
                    },
                },
                rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } } } },
            },
        }),
        prisma.purchaseOrderItem.count({ where }),
    ]);

    const previous = lookBehind === 1 ? windowRows[0] : undefined;
    const rows = windowRows.slice(lookBehind, lookBehind + limit);
    const next = windowRows[lookBehind + limit];
    if (rows.length === 0) return { items: [], total, page, take: limit, query };

    const [coverageRows, supplierMaterials] = await Promise.all([
        loadSupplierCoverageForItems(prisma, rows.map((row) => row.id)),
        prisma.supplierMaterial.findMany({
            where: {
                supplier_id: { in: [...new Set(rows.map((row) => row.po.supplier_id))] },
                raw_material_id: { in: [...new Set(rows.map((row) => row.rm_id))] },
            },
            select: { supplier_id: true, raw_material_id: true, lead_time: true },
        }),
    ]);
    const coverageByItemId = new Map(coverageRows.map((row) => [row.po_item_id, row]));
    const leadTimeByPair = new Map(
        supplierMaterials.map((material) => [`${material.supplier_id}:${material.raw_material_id}`, material.lead_time]),
    );
    const zero = new Prisma.Decimal(0);

    const items = rows.map((row, index): ResponsePurchaseOrderLineDTO => {
        const coverage = coverageByItemId.get(row.id);
        const netReceivedQty = coverage?.supplier_received_qty ?? zero;
        const missingQty = coverage?.legacy_missing_qty ?? zero;
        const openQty = coverage?.open_qty ?? Prisma.Decimal.max(row.ordered_qty.minus(row.cancelled_qty), zero);
        // Rows written by the previous API during rollout have null snapshots.
        const fallback = lineSnapshot(row.ordered_qty, row.unit_price, new Prisma.Decimal(row.po.exchange_rate));
        const leadTime = leadTimeByPair.get(`${row.po.supplier_id}:${row.rm_id}`) ?? null;
        return {
            po: {
                slug: row.po.slug,
                po_number: row.po.po_number,
                category: derivePurchaseOrderCategory(row.po.supplier),
                status: row.po.status,
                currency: row.po.currency,
                po_date: row.po.po_date,
                supplier: { slug: row.po.supplier.slug, code: row.po.supplier.code, name: row.po.supplier.name },
            },
            line: {
                slug: row.slug,
                rm: { slug: row.rm.slug, code: row.rm.barcode, name: row.rm.name, uom: row.rm.unit?.name ?? null },
                ordered_qty: toNumber(row.ordered_qty),
                net_received_qty: toNumber(netReceivedQty),
                missing_qty: toNumber(missingQty),
                cancelled_qty: toNumber(row.cancelled_qty),
                open_qty: toNumber(openQty),
                unit_price: toNumber(row.unit_price),
                unit_price_idr: toUnitPriceNumber(row.unit_price_idr ?? fallback.unit_price_idr),
                line_total: toMoneyNumber(row.line_total ?? fallback.line_total),
                line_total_idr: toMoneyNumber(row.line_total_idr ?? fallback.line_total_idr),
                expected_delivery_date: toDate(row.expected_delivery_date),
                estimated_arrival_date: leadTime === null ? null : new Date(row.po.po_date.getTime() + leadTime * MS_PER_DAY),
                notes: row.notes,
                qc: summarizeSupplierCoverage(coverage ? [coverage] : []),
            },
            continues_from_previous: index === 0 && previous?.po_id === row.po_id,
            continues_on_next: index === rows.length - 1 && next?.po_id === row.po_id,
        };
    });

    return { items, total, page, take: limit, query };
};

/**
 * Lists the approval inbox using the actor's approve categories. `submitted_at`
 * intentionally maps to PurchaseOrder.updated_at because Prisma cannot order
 * by a field on a to-many relation without a separate query.
 */
export const listApprovals = async (
    query: QueryPurchaseOrderApprovalDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    const { skip, take: limit } = GetPagination(page, take);
    const approveCategories = purchaseOrderCategoriesForAction(actor, "approve");

    const empty = (): PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO> => ({
        items: [],
        total: 0,
        page,
        take: limit,
        query,
    });
    if (approveCategories.length === 0) return empty();
    if (query.category && !approveCategories.includes(query.category)) return empty();

    const categories = query.category ? [query.category] : approveCategories;
    const search = query.search?.trim();
    const categoryWhere = supplierCategoryWhere(categories);
    const actorEmail = actor.email;
    // #110 AC9 (N8): only PO whose pending submitter the actor may decide; resolved once per request.
    // The system bypass comes from the Position in the database, not the token claim (BR5).
    const eligible = await eligibleSubmitterEmails(actorEmail);
    if (!eligible.all && eligible.emails.size === 0) return empty();
    const where: Prisma.PurchaseOrderWhereInput = {
        status: "PENDING_APPROVAL",
        supplier: { is: categoryWhere },
        ...(eligible.all ? {} : { approvals: { some: { decision: "PENDING", submitted_by: { in: [...eligible.emails], mode: "insensitive" } } } }),
        NOT: [
            { created_by: { equals: actorEmail, mode: "insensitive" } },
            {
                approvals: {
                    some: {
                        decision: "PENDING",
                        submitted_by: { equals: actorEmail, mode: "insensitive" },
                    },
                },
            },
        ],
        ...(search
            ? {
                  OR: [
                      { slug: { contains: search, mode: "insensitive" } },
                      { po_number: { contains: search, mode: "insensitive" } },
                      {
                          items: {
                              some: {
                                  OR: [
                                      { rm_code_snapshot: { contains: search, mode: "insensitive" } },
                                      { rm_name_snapshot: { contains: search, mode: "insensitive" } },
                                  ],
                              },
                          },
                      },
                  ],
              }
            : {}),
    };
    const sortBy = query.sort_by ?? "submitted_at";
    const sortOrder = query.sort_order ?? "desc";
    const orderBy: Prisma.PurchaseOrderOrderByWithRelationInput[] = [
        sortBy === "po_date"
            ? { po_date: sortOrder }
            : sortBy === "total_amount"
              ? { total_amount: sortOrder }
              : { updated_at: sortOrder },
        { id: "asc" },
    ];

    const [rows, total] = await Promise.all([
        prisma.purchaseOrder.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            include: {
                supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
                items: { select: { id: true } },
                approvals: {
                    where: { decision: "PENDING" },
                    orderBy: { submission_no: "desc" },
                    take: 1,
                    select: { submitted_by: true, submitted_at: true, submission_no: true },
                },
            },
        }),
        prisma.purchaseOrder.count({ where }),
    ]);

    const coverageRows = await loadSupplierCoverage(prisma, rows.map((row) => row.id));
    const items = rows.map((row) => {
        const coverage = coverageRows.filter((line) => line.po_id === row.id);
        const sumOf = (pick: (line: SupplierCoverageRow) => Prisma.Decimal) =>
            coverage.reduce((sum, line) => sum.plus(pick(line)), new Prisma.Decimal(0));
        const orderedQty = sumOf((line) => line.ordered_qty);
        const cancelledQty = sumOf((line) => line.cancelled_qty);
        const netReceivedQty = sumOf((line) => line.supplier_received_qty);
        const missingQty = sumOf((line) => line.legacy_missing_qty);
        const openQty = sumOf((line) => line.open_qty);
        const base = mapPurchaseOrderListRow({
            slug: row.slug,
            po_number: row.po_number,
            supplier: row.supplier,
            source: row.source,
            status: row.status,
            currency: row.currency,
            exchange_rate: row.exchange_rate,
            exchange_rate_date: row.exchange_rate_date,
            exchange_rate_history_id: row.exchange_rate_history_id,
            version: row.version,
            po_date: row.po_date,
            expected_delivery_date: row.expected_delivery_date,
            notes: row.notes,
            total_amount: row.total_amount,
            total_amount_idr: row.total_amount_idr,
            subtotal_amount: row.subtotal_amount,
            subtotal_amount_idr: row.subtotal_amount_idr,
            supplier_payable_amount: row.supplier_payable_amount,
            supplier_payable_amount_idr: row.supplier_payable_amount_idr,
            payment_status: row.payment_status,
            ordered_by: row.ordered_by,
            ordered_at: row.ordered_at,
            cancelled_by: row.cancelled_by,
            cancelled_at: row.cancelled_at,
            created_by: row.created_by,
            updated_by: row.updated_by,
            created_at: row.created_at,
            updated_at: row.updated_at,
            item_count: row.items.length,
            ordered_qty: orderedQty,
            net_received_qty: netReceivedQty,
            missing_qty: missingQty,
            cancelled_qty: cancelledQty,
            open_qty: openQty,
        });
        const pending = row.approvals[0];
        return ResponsePurchaseOrderSchema.parse({
            ...base,
            pending_submission: pending
                ? {
                      submitted_by: pending.submitted_by,
                      submitted_at: pending.submitted_at,
                      submission_no: pending.submission_no,
                  }
                : null,
        });
    });

    return { items, total, page, take: limit, query };
};


type ReservedRow = { work_order_id: number; total: Prisma.Decimal };

type SupplierMaterialPrice = {
    id: number;
    unitPrice: Prisma.Decimal;
};

/** Σ (allocated − cancelled) per Work Order over every PO except CANCELLED; the Work Order cap and the candidate remainder. */
export async function fetchReservedByWorkOrder(
    tx: Pick<Prisma.TransactionClient, "$queryRaw">,
    workOrderIds: readonly number[],
    excludePoId?: string,
): Promise<Map<number, Prisma.Decimal>> {
    if (workOrderIds.length === 0) return new Map();
    const ids = [...new Set(workOrderIds)];
    // A RECEIVED PO already bought its allocation, so every PO except CANCELLED counts against the
    // Work Order (audit review F2: RECEIVED was left out and let the same need be bought twice).
    const rows = await tx.$queryRaw<ReservedRow[]>(Prisma.sql`
        SELECT a.work_order_id, COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0) AS total
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id IN (${Prisma.join(ids)})
          AND po.status <> 'CANCELLED'
          ${excludePoId ? Prisma.sql`AND poi.po_id <> ${excludePoId}` : Prisma.sql``}
        GROUP BY a.work_order_id
    `);
    return new Map(rows.map((row) => [row.work_order_id, row.total]));
}

function validateDraftItems(
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">,
    ctx: {
        rmsBySlug: Map<
            string,
            {
                id: string;
                barcode: string | null;
                name: string;
                uomName: string | null;
            }
        >;
        supplierMaterialsByRmId: Map<string, SupplierMaterialPrice>;
        // PO currency differs from the supplier: master prices are in another currency.
        currencyMismatch: boolean;
    },
    workOrderInfos: Map<number, { rm_id: string; quantity: Prisma.Decimal }>,
): Array<{
        rm: {
            id: string;
            barcode: string | null;
            name: string;
            uomName: string | null;
        };
        orderedQty: Prisma.Decimal;
        manualQty: Prisma.Decimal;
        manualReason: string | null;
        unitPrice: Prisma.Decimal;
        overrideReason: string | null;
        expectedDeliveryDate: Date | null;
        notes: string | null;
        syncMasterPrice: boolean;
        supplierMaterialId?: number;
        allocations: Array<{
            work_order_id: number;
            allocated_qty: Prisma.Decimal;
        }>;
    }
> {
    return body.items.map((item, index) => {
        const allocationWorkOrderIds = new Set<number>();
        for (const allocation of item.allocations ?? []) {
            if (allocationWorkOrderIds.has(allocation.work_order_id)) {
                throw new ValidationError(
                    "Work Order tidak boleh duplikat dalam satu item",
                );
            }
            allocationWorkOrderIds.add(allocation.work_order_id);
        }

        const rm = ctx.rmsBySlug.get(item.rm_slug);
        if (!rm)
            throw new ValidationError(
                `Raw Material tidak ditemukan atau tidak aktif: ${item.rm_slug}`,
            );

        const orderedQty = new Prisma.Decimal(item.ordered_qty);
        const manualQty = new Prisma.Decimal(item.manual_qty ?? 0);
        const allocatedQty = (item.allocations ?? []).reduce(
            (sum, allocation) => sum.plus(allocation.allocated_qty),
            new Prisma.Decimal(0),
        );
        if (!orderedQty.equals(manualQty.plus(allocatedQty))) {
            throw new ValidationError(
                `Quantity item ${item.rm_slug} tidak sama dengan total alokasi + manual`,
            );
        }

        const supplierMaterial = ctx.supplierMaterialsByRmId.get(rm.id);
        if (ctx.currencyMismatch && item.sync_master_price === true) {
            throw new ValidationError(
                "Harga master tidak dapat disimpan karena mata uang PO berbeda dari supplier",
                [{
                    path: ["items", index, "sync_master_price"],
                    message: "Mata uang PO berbeda dari mata uang supplier",
                }],
            );
        }
        if (item.sync_master_price === true && !supplierMaterial) {
            throw new ValidationError(
                `Supplier belum terdaftar untuk RM ${item.rm_slug}`,
                [{
                    path: ["items", index, "sync_master_price"],
                    message: "Supplier belum terdaftar untuk RM ini",
                }],
            );
        }
        const defaultPrice = ctx.currencyMismatch ? undefined : supplierMaterial?.unitPrice;
        const unitPrice = new Prisma.Decimal(item.unit_price);
        if (
            (defaultPrice === undefined || !unitPrice.equals(defaultPrice)) &&
            !item.override_reason
        ) {
            throw new ValidationError(
                `Perubahan harga pada ${item.rm_slug} wajib disertai alasan`,
                [{
                    path: ["items", index, "override_reason"],
                    message: "Alasan override harga wajib diisi",
                }],
            );
        }

        for (const allocation of item.allocations ?? []) {
            const info = workOrderInfos.get(allocation.work_order_id);
            if (!info)
                throw new NotFoundError(
                    `Work Order ${allocation.work_order_id} tidak ditemukan`,
                );
            if (info.rm_id !== rm.id) {
                throw new ValidationError(
                    `Work Order ${allocation.work_order_id} bukan untuk RM ${item.rm_slug}`,
                );
            }
        }

        return {
            rm,
            orderedQty,
            manualQty,
            manualReason: item.manual_reason ?? null,
            unitPrice,
            overrideReason: item.override_reason ?? null,
            syncMasterPrice: item.sync_master_price === true,
            supplierMaterialId: supplierMaterial?.id,
            expectedDeliveryDate: item.expected_delivery_date
                ? new Date(item.expected_delivery_date)
                : null,
            notes: item.notes ?? null,
            allocations: (item.allocations ?? []).map((allocation) => ({
                work_order_id: allocation.work_order_id,
                allocated_qty: new Prisma.Decimal(allocation.allocated_qty),
            })),
        };
    });
}

type LockedDraftResources = {
    rmsBySlug: Map<string, {
        id: string;
        barcode: string | null;
        name: string;
        uomName: string | null;
    }>;
    supplierMaterialsByRmId: Map<string, SupplierMaterialPrice>;
    fragranceByRmId: Map<string, boolean>;
    lockedSupplier: { id: number; slug: string; currency: Currency; source: "LOCAL" | "IMPORT"; is_fragrance: boolean; deleted_at: Date | null };
};

async function lockDraftResources(
    tx: Prisma.TransactionClient,
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">,
    supplier: { slug: string } | { id: number },
    existingRmIds: readonly string[] = [],
): Promise<LockedDraftResources> {
    const rmSlugs = [...new Set(body.items.map((item) => item.rm_slug))].sort();
    const requestedRows = await tx.rawMaterial.findMany({
        where: { slug: { in: rmSlugs }, deleted_at: null },
        select: { id: true },
    });
    if (requestedRows.length !== rmSlugs.length) {
        throw new ValidationError("Raw Material tidak ditemukan atau tidak aktif");
    }
    const rmIds = [...new Set([...existingRmIds, ...requestedRows.map((row) => row.id)])].sort();

    const supplierRef = "id" in supplier
        ? await tx.supplier.findUnique({ where: { id: supplier.id }, select: { id: true } })
        : await tx.supplier.findUnique({ where: { slug: supplier.slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");

    // Supplier rows must be locked before RM rows on every path — matches lockPurchaseOrder's
    // Supplier-first order used by amendPurchaseOrder/cancelPurchaseOrder/
    // replaceDraft. createDraft has no PO row to lock first, so without this the RM-then-Supplier
    // order here would invert against those and deadlock under concurrent access to the same
    // supplier + RM pair.
    const relatedSupplierIdRows = rmIds.length === 0 ? [] : await tx.$queryRaw<Array<{ supplier_id: number }>>(Prisma.sql`
        SELECT DISTINCT supplier_id
        FROM "supplier_materials"
        WHERE raw_material_id IN (${Prisma.join(rmIds)})
    `);
    const supplierIds = [...new Set([supplierRef.id, ...relatedSupplierIdRows.map((row) => row.supplier_id)])].sort((a, b) => a - b);
    const suppliers = await tx.$queryRaw<Array<{ id: number; slug: string; currency: Currency; source: "LOCAL" | "IMPORT"; is_fragrance: boolean; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, slug, currency, source, is_fragrance, deleted_at
        FROM "suppliers"
        WHERE id IN (${Prisma.join(supplierIds)})
        ORDER BY id
        FOR UPDATE
    `);
    const supplierById = new Map(suppliers.map((row) => [row.id, row]));
    const lockedSupplier = supplierById.get(supplierRef.id);
    if (!lockedSupplier) throw new NotFoundError("Supplier tidak ditemukan");

    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM "raw_materials"
        WHERE id IN (${Prisma.join(rmIds)}) AND deleted_at IS NULL
        ORDER BY id
        FOR UPDATE
    `);
    if (lockedRows.length !== rmIds.length) {
        throw new ValidationError("Raw Material tidak ditemukan atau tidak aktif");
    }
    const rms = await tx.rawMaterial.findMany({
        where: { id: { in: rmIds }, deleted_at: null },
        include: { unit: true },
    });
    const rmsBySlug = new Map(
        rms.map((rm) => [
            rm.slug,
            {
                id: rm.id,
                barcode: rm.barcode,
                name: rm.name,
                uomName: rm.unit?.name ?? null,
            },
        ]),
    );
    const rows = await tx.$queryRaw<Array<{
        id: number;
        raw_material_id: string;
        supplier_id: number;
        unit_price: Prisma.Decimal;
        is_preferred: boolean;
    }>>(Prisma.sql`
        SELECT sm.id, sm.raw_material_id, sm.supplier_id, sm.unit_price, sm.is_preferred
        FROM "supplier_materials" sm
        WHERE sm.raw_material_id IN (${Prisma.join(rmIds)})
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);
    const fragranceByRmId = new Map<string, boolean>();
    for (const rmId of rmIds) {
        const preferred = rows.filter((row) => row.raw_material_id === rmId && row.is_preferred);
        const activePreferred = preferred.filter((row) => supplierById.get(row.supplier_id)?.deleted_at === null);
        if (preferred.length === 1 && activePreferred.length === 1) {
            fragranceByRmId.set(rmId, supplierById.get(activePreferred[0]!.supplier_id)!.is_fragrance);
        }
    }
    const supplierMaterialsByRmId = new Map<string, SupplierMaterialPrice>(
        rows.filter((row) => row.supplier_id === lockedSupplier.id).map((row) => [row.raw_material_id, {
            id: row.id,
            unitPrice: row.unit_price,
        }]),
    );
    return { rmsBySlug, supplierMaterialsByRmId, fragranceByRmId, lockedSupplier };
}

async function collectWorkOrders(
    tx: Prisma.TransactionClient,
    items: Array<{ allocations: Array<{ work_order_id: number }> }>,
): Promise<Map<number, { rm_id: string; quantity: Prisma.Decimal }>> {
    const ids = [
        ...new Set(
            items.flatMap((item) =>
                item.allocations.map((a) => a.work_order_id),
            ),
        ),
    ];
    const locked = await lockWorkOrders(tx, ids);
    const unapproved = locked.find((row) => row.status !== "APPROVED");
    if (unapproved) {
        throw new ValidationError(
            `Work Order ${unapproved.id} belum disetujui`,
        );
    }
    return new Map(
        locked.map((row) => [
            row.id,
            { rm_id: row.rm_id, quantity: row.quantity },
        ]),
    );
}

async function assertCommitmentPreconditions(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    items: readonly LockedPurchaseOrderItemRow[],
): Promise<POWorkOrderAllocation[]> {
    const supplierRows = await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
        SELECT id FROM "suppliers"
        WHERE id = ${po.supplier_id} AND deleted_at IS NULL
    `);
    if (supplierRows.length !== 1) {
        throw new ValidationError("Supplier tidak ditemukan atau tidak aktif");
    }

    const rmIds = [...new Set(items.map((item) => item.rm_id))].sort();
    if (rmIds.length > 0) {
        const activeRmRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id FROM "raw_materials"
            WHERE id IN (${Prisma.join(rmIds)}) AND deleted_at IS NULL
            ORDER BY id
            FOR UPDATE
        `);
        if (activeRmRows.length !== rmIds.length) {
            throw new ValidationError("Raw Material tidak ditemukan atau tidak aktif");
        }
    }

    const allocations = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: po.id } },
    });
    const workOrderIds = [...new Set(allocations.map((row) => row.work_order_id))];
    const lockedWorkOrders = await lockWorkOrders(tx, workOrderIds);
    const unapproved = lockedWorkOrders.find((workOrder) => workOrder.status !== "APPROVED");
    if (unapproved) {
        throw new ValidationError(`Work Order ${unapproved.id} belum disetujui`);
    }

    const reserved = await fetchReservedByWorkOrder(tx, workOrderIds, po.id);
    for (const workOrder of lockedWorkOrders) {
        const allocated = allocations
            .filter((row) => row.work_order_id === workOrder.id)
            .reduce(
                (sum, row) => sum.plus(row.allocated_qty).minus(row.cancelled_qty),
                new Prisma.Decimal(0),
            );
        const competing = reserved.get(workOrder.id) ?? new Prisma.Decimal(0);
        if (allocated.plus(competing).greaterThan(workOrder.quantity)) {
            throw new ConflictError(
                "Jumlah alokasi melebihi Work Order yang disetujui",
                "WORK_ORDER_ALLOCATION_OVERFLOW",
            );
        }
    }

    return allocations;
}

type ValidatedDraftItem = ReturnType<typeof validateDraftItems>[number];

/** BR-1 predicate: PO lines of these RM in a reserving PO dated in the calendar month of `poDate`. */
const activePoLineWhere = (
    rmIds: readonly string[],
    poDate: Date,
    excludePoId?: string,
): Prisma.PurchaseOrderItemWhereInput => ({
    rm_id: { in: [...rmIds] },
    po: {
        status: { in: [...RESERVING_PO_STATUSES] },
        po_date: {
            gte: new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth(), 1)),
            lt: new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth() + 1, 1)),
        },
        ...(excludePoId ? { id: { not: excludePoId } } : {}),
    },
});

export type ActivePoForRm = { slug: string; po_number: string | null; status: PurchaseOrderStatus; supplier_slug: string; category: PurchaseOrderCategoryDTO };

/** Read-only BR-1 lookup for display: the active PO that holds each RM this month (one batched query). */
export async function findActivePoByRm(
    db: Pick<Prisma.TransactionClient, "purchaseOrderItem">,
    rmIds: readonly string[],
    poDate: Date,
): Promise<Map<string, ActivePoForRm>> {
    if (rmIds.length === 0) return new Map();
    const lines = await db.purchaseOrderItem.findMany({
        where: activePoLineWhere([...new Set(rmIds)], poDate),
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { rm_id: true, po: { select: { slug: true, po_number: true, status: true, supplier: { select: { slug: true, is_fragrance: true, source: true } } } } },
    });
    const result = new Map<string, ActivePoForRm>();
    for (const line of lines) {
        if (result.has(line.rm_id)) continue;
        const { supplier } = line.po;
        result.set(line.rm_id, {
            slug: line.po.slug, po_number: line.po.po_number, status: line.po.status, supplier_slug: supplier.slug,
            category: derivePurchaseOrderCategory({ is_fragrance: supplier.is_fragrance, source: supplier.source }),
        });
    }
    return result;
}

async function assertNoActivePoLineForRm(
    tx: Prisma.TransactionClient,
    rmIds: readonly string[],
    poDate: Date,
    excludePoId?: string,
): Promise<void> {
    const ids = [...new Set(rmIds)];
    if (ids.length === 0) return;

    await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM "raw_materials"
        WHERE id IN (${Prisma.join(ids)})
        FOR UPDATE
    `);

    const existing = await tx.purchaseOrderItem.findFirst({
        where: activePoLineWhere(ids, poDate, excludePoId),
        select: { rm_name_snapshot: true, po: { select: { slug: true } } },
    });
    if (existing) {
        throw new ValidationError(
            `RM ${existing.rm_name_snapshot} sudah masuk PO aktif ${existing.po.slug}; hapus draft PO tersebut dulu`,
        );
    }
}

function assertPoDateIsNotInClosedMonth(poDate: Date): void {
    const currentMonth = new Date(
        Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1),
    );
    if (poDate < currentMonth) {
        throw new ValidationError(
            "Tanggal PO tidak boleh berada sebelum bulan berjalan",
        );
    }
}

/**
 * Batched item + allocation insert for draft create/replace (Global
 * Constraint: no Prisma await inside item/allocation loops). Item/allocation
 * ids are generated client-side so both tables can be persisted with exactly
 * one `createMany` each, regardless of item count.
 */
async function createItemsAndAllocationsBatch(
    tx: Prisma.TransactionClient,
    poId: string,
    validated: ValidatedDraftItem[],
    actorEmail: string,
    exchangeRate: Prisma.Decimal,
): Promise<void> {
    if (validated.length === 0) return;

    const preparedItems = validated.map((item) => ({
        id: randomUUID(),
        slug: makeSlug("poi"),
        ...item,
    }));

    await tx.purchaseOrderItem.createMany({
        data: preparedItems.map((item) => ({
            id: item.id,
            slug: item.slug,
            po_id: poId,
            rm_id: item.rm.id,
            rm_code_snapshot: item.rm.barcode,
            rm_name_snapshot: item.rm.name,
            rm_uom_snapshot: item.rm.uomName,
            ordered_qty: item.orderedQty,
            cancelled_qty: new Prisma.Decimal(0),
            manual_qty: item.manualQty,
            manual_reason: item.manualReason,
            unit_price: item.unitPrice,
            ...lineSnapshot(item.orderedQty, item.unitPrice, exchangeRate),
            expected_delivery_date: item.expectedDeliveryDate,
            notes: item.notes,
            override_reason: item.overrideReason,
        })),
    });

    const allocationRows = preparedItems.flatMap((item) =>
        item.allocations.map((allocation) => ({
            id: makeSlug("poa"),
            work_order_id: allocation.work_order_id,
            po_item_id: item.id,
            allocated_qty: allocation.allocated_qty,
            created_by: actorEmail,
        })),
    );
    if (allocationRows.length > 0) {
        await tx.pOWorkOrderAllocation.createMany({ data: allocationRows });
    }
}

async function syncMasterPrices(
    tx: Prisma.TransactionClient,
    items: readonly ValidatedDraftItem[],
): Promise<void> {
    const writes = items.filter((item) => item.syncMasterPrice).map((item) => {
        if (!item.supplierMaterialId) {
            throw new ValidationError("Supplier belum terdaftar untuk RM ini");
        }
        return Prisma.sql`(${item.supplierMaterialId}::integer, ${item.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric)`;
    });
    if (writes.length === 0) return;

    // Supplier materials are locked by lockDraftResources before this write;
    // one statement keeps all selected prices in the same locked update set.
    await tx.$executeRaw(Prisma.sql`
        UPDATE supplier_materials AS sm
        SET unit_price = v.unit_price, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(writes)}) AS v(id, unit_price)
        WHERE sm.id = v.id
    `);
}

const resolveDestinationWarehouseId = async (
    tx: Prisma.TransactionClient,
    slug: string | null | undefined,
): Promise<string | null> => {
    if (!slug) return null;
    const rows = await tx.$queryRaw<Array<{ id: string; type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, type, stock_role, deleted_at
        FROM "warehouses"
        WHERE slug = ${slug}
        FOR UPDATE
    `);
    const warehouse = rows[0];
    // A QC_INCOMING warehouse is never a PO destination (contract §3). An FG-only warehouse is a
    // destination for Kertas Tester (README handover-to-fg BR1); assertFgDestinationItems checks the items.
    if (!warehouse || warehouseDestinationKind(warehouse) === null) {
        throw new ValidationError("Gudang tujuan STANDARD (Raw Material atau FG) tidak ditemukan atau tidak aktif");
    }
    return warehouse.id;
};

/**
 * README handover-to-fg BR2: a PO whose destination is an FG warehouse holds only RM with a paired,
 * not deleted FG. Called on create, replace, submit, and candidate add-to-draft.
 */
const assertFgDestinationItems = async (
    tx: Prisma.TransactionClient,
    destinationWarehouseId: string | null,
    rmIds: readonly string[],
): Promise<void> => {
    if (!destinationWarehouseId) return;
    const warehouse = await tx.warehouse.findUnique({
        where: { id: destinationWarehouseId },
        select: { type: true, stock_role: true, deleted_at: true },
    });
    if (!warehouse || warehouseDestinationKind(warehouse) !== "FG") return;
    const ids = [...new Set(rmIds)];
    const paired = await tx.rawMaterial.count({
        where: { id: { in: ids }, paired_fg_id: { not: null }, paired_fg: { deleted_at: null } },
    });
    if (paired !== ids.length) {
        throw new ValidationError(
            "Gudang tujuan FG hanya untuk RM yang punya FG pasangan (Kertas Tester); pisahkan RM lain ke PO bergudang RM",
            [{ path: ["destination_warehouse_slug"], message: "Semua item harus punya FG pasangan" }],
            422,
            "PO_FG_DESTINATION_ITEM",
        );
    }
};

// Candidate Add To PO hooks, run inside the draft write transaction: `assert` before any write, `afterWrite`
// after the PO rows are written (it records the idempotency key with the same commit).
export type CandidateDraftHooks = {
    assert: (tx: Prisma.TransactionClient) => Promise<void>;
    afterWrite: (tx: Prisma.TransactionClient, poId: string) => Promise<void>;
};

export const createDraft = async (
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "destination_warehouse_slug" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">,
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    assertPoDateIsNotInClosedMonth(new Date(body.po_date));
    const poSlug = makeSlug("po");
    await prisma.$transaction(async (tx) => {
        const { rmsBySlug, supplierMaterialsByRmId, lockedSupplier } =
            await lockDraftResources(tx, body, { slug: body.supplier_slug });
        if (lockedSupplier.deleted_at !== null) {
            throw new NotFoundError("Supplier tidak ditemukan");
        }
        await candidateHooks?.assert(tx);
        assertPurchaseOrderPermission(actor, lockedSupplier, "write");
        const destinationWarehouseId = await resolveDestinationWarehouseId(tx, body.destination_warehouse_slug);
        await assertFgDestinationItems(tx, destinationWarehouseId, [...rmsBySlug.values()].map((rm) => rm.id));
        const poCurrency = body.currency ?? lockedSupplier.currency;
        const { exchangeRate, exchangeRateDate } = resolvePurchaseExchangeRate({
            currency: poCurrency,
            clientExchangeRate: body.exchange_rate,
            clientExchangeRateDate: body.exchange_rate_date ?? null,
        });
        assertPurchaseExchangeRate(exchangeRate);
        const workOrderInfos = await collectWorkOrders(tx, body.items);
        const validated = await validateDraftItems(
            body,
            { rmsBySlug, supplierMaterialsByRmId, currencyMismatch: poCurrency !== lockedSupplier.currency },
            workOrderInfos,
        );
        const source = derivePurchaseOrderSource(
            validated.map((item) => ({
                ordered: item.orderedQty.toFixed(),
                allocated: item.allocations
                    .reduce(
                        (sum, allocation) => sum.plus(allocation.allocated_qty),
                        new Prisma.Decimal(0),
                    )
                    .toFixed(),
            })),
        );
        if (source !== "MANUAL") {
            await assertNoActivePoLineForRm(
                tx,
                validated.map((item) => item.rm.id),
                body.po_date,
            );
        }
        const workOrderIds = [...workOrderInfos.keys()];
        const reserved = await fetchReservedByWorkOrder(tx, workOrderIds);
        for (const [workOrderId, info] of workOrderInfos) {
            const newAlloc = validated
                .flatMap((item) => item.allocations)
                .filter((a) => a.work_order_id === workOrderId)
                .reduce(
                    (sum, a) => sum.plus(a.allocated_qty),
                    new Prisma.Decimal(0),
                );
            const reservedSoFar =
                reserved.get(workOrderId) ?? new Prisma.Decimal(0);
            if (newAlloc.plus(reservedSoFar).greaterThan(info.quantity)) {
                throw new ConflictError(
                    `Jumlah alokasi melebihi Work Order yang disetujui`,
                    "WORK_ORDER_ALLOCATION_OVERFLOW",
                );
            }
        }

        const totals = calculatePurchaseOrderTotals(
            validated.map((item) => ({
                orderedQty: item.orderedQty,
                unitPrice: item.unitPrice,
            })),
            exchangeRate,
            await resolveChargeCategories(tx, body.charges ?? []),
        );
        assertPurchaseTotalsWithinBounds(totals);
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms ?? []);
        await syncMasterPrices(tx, validated);
        const po = await tx.purchaseOrder.create({
            data: {
                slug: poSlug,
                supplier_id: lockedSupplier.id,
                source,
                status: "DRAFT",
                currency: poCurrency,
                exchange_rate: exchangeRate,
                exchange_rate_date: exchangeRateDate,
                version: 1,
                po_date: new Date(body.po_date),
                expected_delivery_date: body.expected_delivery_date
                    ? new Date(body.expected_delivery_date)
                    : null,
                notes: body.notes ?? null,
                total_amount: totals.totalAmount,
                total_amount_idr: totals.totalAmountIdr,
                supplier_payable_amount: totals.supplierPayableAmount,
                supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
                subtotal_amount: totals.subtotalAmount,
                subtotal_amount_idr: totals.subtotalAmountIdr,
                created_by: actorEmail,
                updated_by: actorEmail,
                destination_warehouse_id: destinationWarehouseId,
            },
        });

        await createItemsAndAllocationsBatch(tx, po.id, validated, actorEmail, exchangeRate);
        await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, terms);
        await candidateHooks?.afterWrite(tx, po.id);
    });

    return resolveDetail(poSlug, actor, false);
};

const formatPeriodKey = (date: Date): string =>
    `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

const transitionDraftPurchaseOrder = async (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
    actor: RequestUser,
    actorEmail: string,
    targetStatus: "PENDING_APPROVAL",
): Promise<ResponsePurchaseOrderDTO> => {
    const expectedVersion = Number(body.expected_version);
    const resultSlug = await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "order");
        if (po.status !== "DRAFT") {
            throw new ValidationError("Hanya draft yang dapat dipublikasikan");
        }
        if (po.version !== expectedVersion) {
            stalePurchaseOrder();
        }

        assertPoDateIsNotInClosedMonth(po.po_date);

        const items = await lockPurchaseOrderItems(tx, po.id);
        if (!po.destination_warehouse_id) {
            throw new ValidationError("Gudang tujuan wajib dipilih sebelum submit");
        }
        await assertFgDestinationItems(tx, po.destination_warehouse_id, items.map((item) => item.rm_id));
        const allocations = await assertCommitmentPreconditions(tx, po, items);

        const allocatedByItem = new Map<string, Prisma.Decimal>();
        for (const allocation of allocations) {
            allocatedByItem.set(
                allocation.po_item_id,
                (
                    allocatedByItem.get(allocation.po_item_id) ??
                    new Prisma.Decimal(0)
                ).plus(allocation.allocated_qty),
            );
        }
        const source = derivePurchaseOrderSource(
            items.map((item) => ({
                ordered: item.ordered_qty.toFixed(),
                allocated: (
                    allocatedByItem.get(item.id) ?? new Prisma.Decimal(0)
                ).toFixed(),
            })),
        );

        const totals = calculatePurchaseOrderTotals(
            items.map((item) => ({
                orderedQty: item.ordered_qty,
                unitPrice: item.unit_price,
            })),
            po.exchange_rate,
            chargeInputsFromRows(await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } })),
        );
        assertPurchaseExchangeRate(po.exchange_rate);
        assertPurchaseTotalsWithinBounds(totals);
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version, status: "DRAFT" },
            data: {
                status: "PENDING_APPROVAL",
                version: po.version + 1,
                source,
                total_amount: totals.totalAmount,
                total_amount_idr: totals.totalAmountIdr,
                supplier_payable_amount: totals.supplierPayableAmount,
                supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
                subtotal_amount: totals.subtotalAmount,
                subtotal_amount_idr: totals.subtotalAmountIdr,
                updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) {
            stalePurchaseOrder();
        }

        const submissionNo = ((await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id }, orderBy: { submission_no: "desc" }, select: { submission_no: true } }))?.submission_no ?? 0) + 1;
        await freezeCorrectionOutcomes(tx, po.id);
        await tx.purchaseApproval.create({
            data: {
                purchase_order_id: po.id,
                submission_no: submissionNo,
                po_version: po.version + 1,
                submitted_by: actorEmail,
                submitted_at: new Date(),
            },
        });
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "SUBMITTED",
                reason: null,
                before: { status: "DRAFT", version: po.version },
                after: { status: "PENDING_APPROVAL", version: po.version + 1 },
                created_by: actorEmail,
            },
        });

        return po.slug;
    });
    return resolveDetail(resultSlug, actor, false);
};

export const submitPurchaseOrder = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => transitionDraftPurchaseOrder(slug, body, actor, actorEmail, "PENDING_APPROVAL");

const RATE_STALE_MS = 26 * 60 * 60 * 1000; // mirrors exchange-rate.service STALE_THRESHOLD_MS

// The rate date is a business date: the Asia/Jakarta calendar day of the snapshot (a bootstrap
// fetch before 07:00 WIB would otherwise land on the previous UTC day).
const JAKARTA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" });
export const jakartaDay = (moment: Date): Date => new Date(`${JAKARTA_DAY.format(moment)}T00:00:00.000Z`);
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

// Recomputes every amount with the locked rate using the same calculators as draft save.
async function computeLockedAmounts(tx: Prisma.TransactionClient, poId: string, rate: Prisma.Decimal) {
    const [items, chargeRows, termRows] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { id: true, ordered_qty: true, unit_price: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
    ]);
    const totals = calculatePurchaseOrderTotals(items.map((item) => ({ orderedQty: item.ordered_qty, unitPrice: item.unit_price })), rate, chargeInputsFromRows(chargeRows));
    assertPurchaseTotalsWithinBounds(totals);
    const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, termRows.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })));
    return { items, totals, terms };
}

export const previewPurchaseOrderApproval = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { slug }, include: { supplier: { select: { source: true, is_fragrance: true } } } });
        if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
        assertPurchaseOrderPermission(actor, po.supplier, "approve");
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat dipratinjau");
        // Approve locks the negotiated draft rate; the master snapshot is only shown for comparison.
        const master = await findMasterRate(tx, po.currency);
        const { totals } = await computeLockedAmounts(tx, po.id, po.exchange_rate);
        return ResponsePurchaseOrderApprovalPreviewSchema.parse({
            version: po.version,
            currency: po.currency,
            exchange_rate: toNumber(po.exchange_rate),
            exchange_rate_history_id: master?.snapshotId ?? null,
            fetched_at: master?.fetchedAt ?? null,
            stale: master?.stale ?? false,
            subtotal_amount: toMoneyNumber(totals.subtotalAmount),
            subtotal_amount_idr: toMoneyNumber(totals.subtotalAmountIdr),
            total_amount: toMoneyNumber(totals.totalAmount),
            total_amount_idr: toMoneyNumber(totals.totalAmountIdr),
            draft_total_amount_idr: toMoneyNumber(po.total_amount_idr),
            supplier_payable_amount: toMoneyNumber(totals.supplierPayableAmount),
            supplier_payable_amount_idr: toMoneyNumber(totals.supplierPayableAmountIdr),
            third_party_amount: toMoneyNumber(totals.thirdPartyAmount),
            third_party_amount_idr: toMoneyNumber(totals.thirdPartyAmountIdr),
        });
    });

const hierarchyRefused = () =>
    new ForbiddenError("Posisi Anda tidak berwenang memutuskan PO ini", "PURCHASE_APPROVAL_HIERARCHY");

// #110 BR1-BR5: call after the PO row lock and the SoD check. Locks both parties (N7) and refuses
// a decision the Position hierarchy does not allow. A system approver passes BR1 (BR3), not SoD.
async function assertDecisionHierarchy(tx: Prisma.TransactionClient, approverEmail: string, submitterEmail: string): Promise<void> {
    if (!canDecide(await lockDecisionParties(tx, approverEmail, submitterEmail))) throw hierarchyRefused();
}

export const approvePurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderApproveDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    const resultSlug = await prisma.$transaction(async (tx) => {
        // N7: shared DIVISION_TREE first, so a Division move cannot change the tree under the decision.
        await takeSharedLock(tx, DIVISION_TREE);
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "approve");
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat disetujui");
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const approval = await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id, decision: "PENDING" }, orderBy: { submission_no: "desc" } });
        if (!approval) throw new ValidationError("Approval attempt tidak ditemukan");
        const normalizedActorEmail = actorEmail.trim().toLowerCase();
        if (
            approval.submitted_by.trim().toLowerCase() === normalizedActorEmail
            || po.created_by.trim().toLowerCase() === normalizedActorEmail
        ) {
            throw new ForbiddenError("Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama");
        }
        await assertDecisionHierarchy(tx, actorEmail, approval.submitted_by);
        const items = await lockPurchaseOrderItems(tx, po.id);
        await assertCommitmentPreconditions(tx, po, items);
        // Lock currency, price and the negotiated draft rate (2026-10-23). The latest master snapshot is
        // stored for comparison only; body.expected_exchange_rate_history_id from older builds is ignored.
        assertPurchaseExchangeRate(po.exchange_rate);
        const master = await findMasterRate(tx, po.currency);
        const masterSnapshotId = master?.snapshotId ?? null;
        const locked = await computeLockedAmounts(tx, po.id, po.exchange_rate);
        await Promise.all(locked.items.map((item) => tx.purchaseOrderItem.update({
            where: { id: item.id }, data: lineSnapshot(item.ordered_qty, item.unit_price, po.exchange_rate),
        })));
        // Terms are all UNPAID before ORDERED, so replacing them is safe.
        await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
        await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id } });
        await createChargesAndPaymentTerms(tx, po.id, locked.totals.resolvedCharges, locked.terms);
        const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: po.supplier_id }, select: { slug: true } });
        const allocations = await tx.pOWorkOrderAllocation.findMany({
            where: { po_item: { po_id: po.id } },
            include: { work_order: true, po_item: { include: { rm: { select: { slug: true } } } } },
        });
        const periodKey = formatPeriodKey(po.po_date);
        const poNumber = formatPurchaseDocumentNumber(
            "PO",
            periodKey,
            await lockPurchaseDocumentSequence(tx, "PO", periodKey),
        );
        await tx.purchaseApproval.update({ where: { id: approval.id }, data: { decision: "APPROVED", decided_by: actorEmail, decided_at: new Date() } });
        await tx.purchaseOrder.update({ where: { id: po.id }, data: {
            status: "ORDERED", po_number: poNumber, ordered_by: actorEmail, ordered_at: new Date(), version: po.version + 1, updated_by: actorEmail,
            exchange_rate_history_id: masterSnapshotId,
            subtotal_amount: locked.totals.subtotalAmount, subtotal_amount_idr: locked.totals.subtotalAmountIdr,
            total_amount: locked.totals.totalAmount, total_amount_idr: locked.totals.totalAmountIdr,
            supplier_payable_amount: locked.totals.supplierPayableAmount, supplier_payable_amount_idr: locked.totals.supplierPayableAmountIdr,
        } });
        await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "APPROVED", reason: null, before: { status: "PENDING_APPROVAL", version: po.version }, after: { status: "ORDERED", version: po.version + 1, po_number: poNumber, exchange_rate: po.exchange_rate.toNumber(), exchange_rate_history_id: masterSnapshotId }, created_by: actorEmail } });
        if (allocations.length > 0) {
            await tx.rMWorkOrderChange.createMany({
                data: allocations.map((allocation) => ({
                    rm_id: allocation.work_order.rm_id,
                    month: allocation.work_order.month,
                    year: allocation.work_order.year,
                    work_order_id: allocation.work_order_id,
                    type: "PO_ALLOCATED",
                    before: Prisma.DbNull,
                    after: {
                        po_slug: po.slug,
                        supplier_slug: supplier.slug,
                        rm_slug: allocation.po_item.rm.slug,
                        allocated_qty: allocation.allocated_qty.toNumber(),
                    },
                    created_by: actorEmail,
                })),
            });
        }
        return po.slug;
    });
    return resolveDetail(resultSlug, actor, false);
};

export const requestPurchaseOrderCorrection = async (
    slug: string,
    body: RequestPurchaseOrderCorrectionDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    const resultSlug = await prisma.$transaction(async (tx) => {
        await takeSharedLock(tx, DIVISION_TREE);
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "approve");
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat dikoreksi");
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const approval = await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id, decision: "PENDING" }, orderBy: { submission_no: "desc" } });
        if (!approval) throw new ValidationError("Approval attempt tidak ditemukan");
        const normalizedActorEmail = actorEmail.trim().toLowerCase();
        if (
            approval.submitted_by.trim().toLowerCase() === normalizedActorEmail
            || po.created_by.trim().toLowerCase() === normalizedActorEmail
        ) {
            throw new ForbiddenError("Pembuat atau pengaju PO tidak dapat meminta koreksi pada PO yang sama");
        }
        await assertDecisionHierarchy(tx, actorEmail, approval.submitted_by);
        // Resolve anchors and snapshot previous values before any write so a rejected request changes nothing.
        const correctionRows = await buildCorrectionRows(tx, po.id, approval.id, body.corrections ?? []);
        await tx.purchaseApproval.update({ where: { id: approval.id }, data: { decision: "CORRECTION_REQUESTED", decided_by: actorEmail, decided_at: new Date(), reason: body.reason } });
        if (correctionRows.length > 0) await tx.purchaseApprovalCorrection.createMany({ data: correctionRows });
        await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "DRAFT", version: po.version + 1, updated_by: actorEmail } });
        await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "CORRECTION_REQUESTED", reason: body.reason, before: { status: "PENDING_APPROVAL", version: po.version }, after: { status: "DRAFT", version: po.version + 1 }, created_by: actorEmail } });
        return po.slug;
    });
    return resolveDetail(resultSlug, actor, false);
};

// Resubmit freezes what happened to each open correction; it never blocks the resubmit.
async function freezeCorrectionOutcomes(tx: Prisma.TransactionClient, poId: string): Promise<void> {
    const open = await tx.purchaseApprovalCorrection.findMany({
        where: { status: "OPEN", approval: { purchase_order_id: poId } },
        include: { anchor_rm: { select: { slug: true } } },
    });
    if (open.length === 0) return;
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { ordered_qty: true, unit_price: true, rm: { select: { slug: true } } } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { charge_type: true, percent_value: true, amount: true } }),
    ]);
    const rows: CorrectionRowsSnapshot = {
        items: items.map((item) => ({ rm_slug: item.rm.slug, ordered_qty: toMoneyNumber(item.ordered_qty), unit_price: toUnitPriceNumber(item.unit_price) })),
        payment_terms: terms.map((term) => ({ percent_of_total: toMoneyNumber(term.percent_of_total), due_date: toCorrectionDay(term.due_date) })),
        charges: charges.map((charge) => ({
            charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toMoneyNumber(charge.percent_value),
            fixed_amount: charge.charge_type === "FIXED" ? toMoneyNumber(charge.amount) : null,
        })),
    };
    const addressedAt = new Date();
    // Bounded by the 100-correction contract limit; runs inside the caller's transaction.
    await Promise.all(open.map((correction) => {
        const target = toCorrectionTarget(correction);
        const previous = correctionScalar(correction.previous_value);
        const suggested = correctionScalar(correction.suggested_value);
        const resolved = target && previous !== null && suggested !== null
            ? resolveCorrectionOutcome({ target, previous_value: previous, suggested_value: suggested }, rows)
            : null;
        return tx.purchaseApprovalCorrection.update({
            where: { id: correction.id },
            data: {
                status: "ADDRESSED",
                addressed_at: addressedAt,
                outcome: resolved?.outcome ?? null,
                outcome_value: resolved?.outcome_value ?? Prisma.DbNull,
            },
        });
    }));
}

const correctionScalar = (value: Prisma.JsonValue): number | string | null =>
    typeof value === "number" || typeof value === "string" ? value : null;

function toCorrectionTarget(correction: {
    scope: "PO_HEADER" | "PO_ITEM" | "PAYMENT_TERM" | "CHARGE";
    field: string | null;
    anchor_sort_order: number | null;
    anchor_rm: { slug: string } | null;
}): CorrectionTarget | null {
    if (correction.scope === "PO_ITEM" && correction.anchor_rm && (correction.field === "ordered_qty" || correction.field === "unit_price")) {
        return { scope: "PO_ITEM", rm_slug: correction.anchor_rm.slug, field: correction.field };
    }
    if (correction.anchor_sort_order === null) return null;
    if (correction.scope === "PAYMENT_TERM" && (correction.field === "percent_of_total" || correction.field === "due_date")) {
        return { scope: "PAYMENT_TERM", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    if (correction.scope === "CHARGE" && (correction.field === "fixed_amount" || correction.field === "percent_value")) {
        return { scope: "CHARGE", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    return null;
}

async function buildCorrectionRows(
    tx: Prisma.TransactionClient,
    poId: string,
    approvalId: string,
    corrections: readonly PurchaseOrderCorrectionInputDTO[],
): Promise<Prisma.PurchaseApprovalCorrectionCreateManyInput[]> {
    if (corrections.length === 0) return [];
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { rm_id: true, ordered_qty: true, unit_price: true, rm: { select: { slug: true } } } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, select: { sort_order: true, percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, select: { sort_order: true, charge_type: true, percent_value: true, amount: true } }),
    ]);
    const anchorMissing = (): never => {
        throw new BadRequestError("Baris yang dikoreksi tidak ditemukan pada PO", "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND");
    };
    return corrections.map((correction) => {
        let previous: number | string;
        let anchor: { anchor_rm_id: string | null; anchor_sort_order: number | null };
        if (correction.scope === "PO_ITEM") {
            const item = items.find((row) => row.rm.slug === correction.rm_slug) ?? anchorMissing();
            previous = correction.field === "ordered_qty" ? toMoneyNumber(item.ordered_qty) : toUnitPriceNumber(item.unit_price);
            anchor = { anchor_rm_id: item.rm_id, anchor_sort_order: null };
        } else if (correction.scope === "PAYMENT_TERM") {
            const term = terms.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            previous = correction.field === "due_date" ? toCorrectionDay(term.due_date) : toMoneyNumber(term.percent_of_total);
            anchor = { anchor_rm_id: null, anchor_sort_order: term.sort_order };
        } else {
            const charge = charges.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            const fits = correction.field === "fixed_amount" ? charge.charge_type === "FIXED" : charge.charge_type === "PERCENT";
            if (!fits) throw new BadRequestError("Field koreksi tidak sesuai tipe biaya", "PURCHASE_CORRECTION_FIELD_MISMATCH");
            previous = toMoneyNumber(correction.field === "fixed_amount" ? charge.amount : (charge.percent_value ?? new Prisma.Decimal(0)));
            anchor = { anchor_rm_id: null, anchor_sort_order: charge.sort_order };
        }
        if (correctionValuesEqual(correction.field, previous, correction.suggested_value)) {
            throw new BadRequestError("Usulan koreksi sama dengan nilai saat ini", "PURCHASE_CORRECTION_NO_CHANGE");
        }
        return {
            purchase_approval_id: approvalId, scope: correction.scope, field: correction.field,
            ...anchor, previous_value: previous, suggested_value: correction.suggested_value,
            reason: correction.reason ?? null,
        };
    });
}

export const payPurchaseOrderPaymentTerm = async (
    slug: string,
    termSlug: string,
    body: { expected_version: number },
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Termin Purchase Order tidak dapat dibayar pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const term = await lockPurchaseOrderPaymentTerm(tx, po.id, termSlug);
        if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
        if (term.status === "PAID") throw new BadRequestError("Termin pembayaran sudah dibayar", "PAYMENT_TERM_ALREADY_PAID");
        // lockPurchaseOrderPaymentTerm proves the term exists and remains
        // locked, so P2025 is not reachable for this update.
        await tx.purchaseOrderPaymentTerm.update({ where: { id: term.id }, data: { status: "PAID", paid_at: new Date(), paid_by: actorEmail } });
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { status: true } });
        const paidCount = terms.filter((row) => row.status === "PAID").length;
        const paymentStatus = recalculatePaymentStatus(paidCount, terms.length);
        const updated = await tx.purchaseOrder.updateMany({ where: { id: po.id, version: po.version }, data: { payment_status: paymentStatus, version: po.version + 1, updated_by: actorEmail } });
        if (updated.count !== 1) stalePurchaseOrder();
        await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "PAYMENT_TERM_PAID", reason: null, before: { version: po.version }, after: { version: po.version + 1, term_slug: term.slug, amount: Number(term.amount) }, created_by: actorEmail } });
    });
    return resolveDetail(slug, actor, false);
};

export const unpayPurchaseOrderPaymentTerm = async (
    slug: string,
    termSlug: string,
    body: RequestPurchaseOrderPaymentTermUnpayDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError(po.status === "DRAFT"
                ? "Termin Purchase Order DRAFT tidak dapat dibatalkan pembayarannya"
                : "Termin Purchase Order tidak dapat dibatalkan pembayarannya pada status ini");
        }
        if (po.version !== body.expected_version) {
            stalePurchaseOrder();
        }

        const term = await lockPurchaseOrderPaymentTerm(tx, po.id, termSlug);
        if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
        if (term.status !== "PAID") {
            throw new BadRequestError("Termin pembayaran belum dibayar", "PAYMENT_TERM_NOT_PAID");
        }
        if (!term.paid_at || !term.paid_by) {
            throw new ValidationError("Snapshot pembayaran termin tidak lengkap; pembatalan pembayaran ditolak");
        }

        const before = {
            version: po.version,
            term_slug: term.slug,
            amount: Number(term.amount),
            paid_at: term.paid_at.toISOString(),
            paid_by: term.paid_by,
        };
        const cleared = await tx.purchaseOrderPaymentTerm.updateMany({
            where: { id: term.id, status: "PAID" },
            data: { status: "UNPAID", paid_at: null, paid_by: null },
        });
        if (cleared.count !== 1) {
            throw new ConflictError(
                "Termin pembayaran telah berubah; muat ulang data terbaru",
                "STALE_PAYMENT_TERM",
            );
        }
        const terms = await tx.purchaseOrderPaymentTerm.findMany({
            where: { po_id: po.id },
            select: { status: true },
        });
        const paidCount = terms.filter((row) => row.status === "PAID").length;
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: {
                payment_status: recalculatePaymentStatus(paidCount, terms.length),
                version: po.version + 1,
                updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) {
            stalePurchaseOrder();
        }
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "PAYMENT_TERM_UNPAID",
                reason: body.reason,
                before,
                after: { version: po.version + 1 },
                created_by: actorEmail,
            },
        });
    });
    return resolveDetail(slug, actor, false);
};

export const cancelPurchaseOrder = async (
    slug: string,
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version" | "reason" | "cancellations">>,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    if (!body.reason?.trim())
        throw new ValidationError("Alasan pembatalan wajib diisi");

    const resultSlug = await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "order");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError(
                "Purchase Order tidak dapat dibatalkan pada status ini",
            );
        }
        if (po.version !== body.expected_version) {
            stalePurchaseOrder();
        }

        const items = await lockPurchaseOrderItems(tx, po.id);
        const itemsBySlug = new Map(items.map((item) => [item.slug, item]));
        const coverageByItem = new Map((await loadSupplierCoverage(tx, [po.id])).map((row) => [row.po_item_id, row]));
        const allocations = await tx.pOWorkOrderAllocation.findMany({
            where: { po_item: { po_id: po.id } },
        });
        const allocationsByItem = new Map<string, typeof allocations>();
        for (const allocation of allocations) {
            const list = allocationsByItem.get(allocation.po_item_id) ?? [];
            list.push(allocation);
            allocationsByItem.set(allocation.po_item_id, list);
        }

        const newVersion = po.version + 1;

        // Pass 1: validate every cancellation and its allocation deltas
        // in request order (same validation order/error cases as before),
        // computing the new persisted values without touching the DB yet.
        type ItemCancelUpdate = {
            itemId: string;
            newCancelledQty: Prisma.Decimal;
        };
        type AllocationCancelUpdate = {
            allocationId: string;
            newCancelledQty: Prisma.Decimal;
        };
        const itemUpdates: ItemCancelUpdate[] = [];
        const allocationUpdates: AllocationCancelUpdate[] = [];

        for (const cancellation of body.cancellations ?? []) {
            const item = itemsBySlug.get(cancellation.item_slug);
            if (!item)
                throw new NotFoundError(
                    `Item Purchase Order tidak ditemukan: ${cancellation.item_slug}`,
                );

            const itemAllocations = allocationsByItem.get(item.id) ?? [];
            const allocationCancelQty = (
                cancellation.allocation_cancellations ?? []
            ).reduce((sum, a) => sum.plus(a.cancel_qty), new Prisma.Decimal(0));
            assertCancellationDistribution({
                itemCancelQty: new Prisma.Decimal(cancellation.cancel_qty),
                allocationCancelQty,
                manualCancelQty: new Prisma.Decimal(
                    cancellation.manual_cancel_qty ?? 0,
                ),
            });

            // Supplier open quantity minus the quantity that active Incoming documents still reserve.
            const coverage = coverageByItem.get(item.id);
            const outstanding = Prisma.Decimal.max(
                (coverage?.open_qty ?? item.ordered_qty.minus(item.cancelled_qty))
                    .minus(coverage?.active_incoming_qty ?? 0),
                new Prisma.Decimal(0),
            );
            if (
                new Prisma.Decimal(cancellation.cancel_qty).greaterThan(
                    outstanding,
                )
            ) {
                throw new ValidationError(
                    `Qty pembatalan melebihi sisa outstanding untuk item ${cancellation.item_slug}`,
                );
            }

            itemUpdates.push({
                itemId: item.id,
                newCancelledQty: item.cancelled_qty.plus(
                    cancellation.cancel_qty,
                ),
            });

            const allocationById = new Map(
                itemAllocations.map((a) => [`${a.work_order_id}`, a]),
            );
            for (const allocCancel of cancellation.allocation_cancellations ??
                []) {
                const allocation = allocationById.get(
                    String(allocCancel.work_order_id),
                );
                if (!allocation)
                    throw new NotFoundError(
                        `Alokasi Work Order ${allocCancel.work_order_id} tidak ditemukan`,
                    );
                const newAllocCancelled = allocation.cancelled_qty.plus(
                    allocCancel.cancel_qty,
                );
                if (newAllocCancelled.greaterThan(allocation.allocated_qty)) {
                    throw new ValidationError(
                        `Pembatalan alokasi melebihi nilai alokasi Work Order ${allocCancel.work_order_id}`,
                    );
                }
                allocationUpdates.push({
                    allocationId: allocation.id,
                    newCancelledQty: newAllocCancelled,
                });
            }
        }

        // Pass 2: persist all validated deltas in two batched raw UPDATEs
        // (no Prisma await inside the item/allocation loop above).
        if (itemUpdates.length > 0) {
            const itemRows = itemUpdates.map(
                (u) =>
                    Prisma.sql`(${u.itemId}::text, ${u.newCancelledQty.toFixed(2)}::numeric)`,
            );
            await tx.$executeRaw(Prisma.sql`
                UPDATE "purchase_order_items" AS poi
                SET cancelled_qty = v.cancelled_qty, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(itemRows)}) AS v(id, cancelled_qty)
                WHERE poi.id = v.id AND poi.po_id = ${po.id}
            `);
        }
        if (allocationUpdates.length > 0) {
            const allocationRows = allocationUpdates.map(
                (u) =>
                    Prisma.sql`(${u.allocationId}::text, ${u.newCancelledQty.toFixed(2)}::numeric)`,
            );
            await tx.$executeRaw(Prisma.sql`
                UPDATE "po_work_order_allocations" AS a
                SET cancelled_qty = v.cancelled_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(allocationRows)}) AS v(id, cancelled_qty)
                WHERE a.id = v.id
            `);
        }

        const cancelledByItemId = new Map(
            itemUpdates.map((update) => [update.itemId, update.newCancelledQty]),
        );
        const finalItems = items.map((item) => ({
            ordered: item.ordered_qty,
            cancelled:
                cancelledByItemId.get(item.id) ?? item.cancelled_qty,
            netReceived:
                coverageByItem.get(item.id)?.supplier_received_qty ?? new Prisma.Decimal(0),
            missing:
                coverageByItem.get(item.id)?.legacy_missing_qty ?? new Prisma.Decimal(0),
        }));
        const finalStatus = derivePurchaseOrderStatus(
            finalItems.map((item) => ({
                ordered: item.ordered.toFixed(),
                cancelled: item.cancelled.toFixed(),
                netReceived: item.netReceived.toFixed(),
                missing: item.missing.toFixed(),
            })),
        );
        const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const totals = calculatePurchaseOrderTotals(
            items.map((item) => ({
                orderedQty: item.ordered_qty.minus(
                    cancelledByItemId.get(item.id) ?? item.cancelled_qty,
                ),
                unitPrice: item.unit_price,
            })),
            po.exchange_rate,
            chargeInputsFromRows(chargeRows),
        );
        // Keep stored charge rows consistent with the recomputed totals: PERCENT follows the new subtotal, FIXED is unchanged.
        // Payment terms and payment status are deliberately left as they are (spec §4.4).
        await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
        await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, []);

        const cancelled = finalStatus === "CANCELLED";
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: {
                version: newVersion,
                status: finalStatus,
                cancelled_by: cancelled ? actorEmail : null,
                cancelled_at: cancelled ? new Date() : null,
                total_amount: totals.totalAmount,
                total_amount_idr: totals.totalAmountIdr,
                subtotal_amount: totals.subtotalAmount,
                subtotal_amount_idr: totals.subtotalAmountIdr,
                supplier_payable_amount: totals.supplierPayableAmount,
                supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
                updated_by: actorEmail,
            },
        });
        if (updated.count !== 1)
            stalePurchaseOrder();

        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "REMAINDER_CANCELLED",
                reason: body.reason,
                before: { version: po.version, status: po.status },
                after: { version: newVersion, status: finalStatus },
                created_by: actorEmail,
            },
        });

        return po.slug;
    });
    return resolveDetail(resultSlug, actor, false);
};

export const replaceDraft = async (
    slug: string,
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items" | "expected_version">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "destination_warehouse_slug" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">,
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    assertPoDateIsNotInClosedMonth(new Date(body.po_date));
    return prisma
        .$transaction(async (tx) => {
            const po = await lockPurchaseOrder(tx, slug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
            if (po.status !== "DRAFT")
                throw new ValidationError("Hanya draft yang dapat diganti");
            await assertDraftPaymentTermsMutable(tx, po.id);
            if (po.version !== body.expected_version) {
                stalePurchaseOrder();
            }

            const existingItems = await tx.purchaseOrderItem.findMany({
                where: { po_id: po.id },
                select: { rm_id: true },
            });
            const { rmsBySlug, supplierMaterialsByRmId, lockedSupplier } =
                await lockDraftResources(tx, body, { id: po.supplier_id }, existingItems.map((item) => item.rm_id));
            if (lockedSupplier.deleted_at !== null) {
                throw new NotFoundError("Supplier tidak ditemukan");
            }
            assertPurchaseOrderPermission(actor, lockedSupplier, "write");
            const destinationWarehouseId = body.destination_warehouse_slug === undefined
                ? po.destination_warehouse_id
                : await resolveDestinationWarehouseId(tx, body.destination_warehouse_slug);
            await assertFgDestinationItems(
                tx,
                destinationWarehouseId,
                body.items.flatMap((item) => {
                    const rm = rmsBySlug.get(item.rm_slug);
                    return rm ? [rm.id] : [];
                }),
            );
            if (body.supplier_slug !== lockedSupplier.slug) {
                throw new ValidationError(
                    "Supplier pada draft tidak dapat diubah",
                    [{ path: ["supplier_slug"], message: "Supplier pada draft tidak dapat diubah" }],
                );
            }
            await candidateHooks?.assert(tx);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
            const poCurrency = body.currency ?? lockedSupplier.currency;
            const { exchangeRate, exchangeRateDate } = resolvePurchaseExchangeRate({
                currency: poCurrency,
                clientExchangeRate: body.exchange_rate,
                clientExchangeRateDate: body.exchange_rate_date ?? null,
            });
            assertPurchaseExchangeRate(exchangeRate);

            const workOrderInfos = await collectWorkOrders(tx, body.items);
            const validated = await validateDraftItems(
                body,
                { rmsBySlug, supplierMaterialsByRmId, currencyMismatch: poCurrency !== lockedSupplier.currency },
                workOrderInfos,
            );
            const source = derivePurchaseOrderSource(
                validated.map((item) => ({
                    ordered: item.orderedQty.toFixed(),
                    allocated: item.allocations
                        .reduce(
                            (sum, allocation) => sum.plus(allocation.allocated_qty),
                            new Prisma.Decimal(0),
                        )
                        .toFixed(),
                })),
            );
            if (source !== "MANUAL") {
                await assertNoActivePoLineForRm(
                    tx,
                    validated.map((item) => item.rm.id),
                    body.po_date,
                    po.id,
                );
            }
            const workOrderIds = [...workOrderInfos.keys()];
            const reserved = await fetchReservedByWorkOrder(
                tx,
                workOrderIds,
                po.id,
            );
            for (const [workOrderId, info] of workOrderInfos) {
                const newAlloc = validated
                    .flatMap((item) => item.allocations)
                    .filter((a) => a.work_order_id === workOrderId)
                    .reduce(
                        (sum, a) => sum.plus(a.allocated_qty),
                        new Prisma.Decimal(0),
                    );
                const reservedSoFar =
                    reserved.get(workOrderId) ?? new Prisma.Decimal(0);
                if (newAlloc.plus(reservedSoFar).greaterThan(info.quantity)) {
                    throw new ConflictError(
                        `Jumlah alokasi melebihi Work Order yang disetujui`,
                        "WORK_ORDER_ALLOCATION_OVERFLOW",
                    );
                }
            }

            const totals = calculatePurchaseOrderTotals(
                validated.map((item) => ({
                    orderedQty: item.orderedQty,
                    unitPrice: item.unitPrice,
                })),
                exchangeRate,
                await resolveChargeCategories(tx, body.charges ?? [], po.id),
            );
            assertPurchaseTotalsWithinBounds(totals);
            const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms ?? []);
            await syncMasterPrices(tx, validated);

            // Delete child allocations before items: po_work_order_allocations
            // has onDelete: Restrict against purchase_order_items, so deleting
            // an item that still has allocations raises a raw FK violation
            // (500) instead of a business error. Same order as deleteDraft.
            await tx.pOWorkOrderAllocation.deleteMany({
                where: { po_item: { po_id: po.id } },
            });
            await tx.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
            await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
            await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id } });

            const updated = await tx.purchaseOrder.updateMany({
                where: { id: po.id, version: po.version },
                data: {
                    supplier_id: lockedSupplier.id,
                    source,
                    currency: poCurrency,
                    exchange_rate: exchangeRate,
                    exchange_rate_date: exchangeRateDate,
                    po_date: new Date(body.po_date),
                    // Header expected_delivery_date is optional on the wire and
                    // nullable in storage — `undefined` means "keep the existing
                    // value", explicit `null` means "clear it on purpose".
                    // The PO editor renders this as a clearable picker, so a
                    // fresh edit can both set and unset it.
                    expected_delivery_date:
                        body.expected_delivery_date === undefined
                            ? po.expected_delivery_date
                            : body.expected_delivery_date
                              ? new Date(body.expected_delivery_date)
                              : null,
                    notes: body.notes ?? null,
                    total_amount: totals.totalAmount,
                    total_amount_idr: totals.totalAmountIdr,
                    supplier_payable_amount: totals.supplierPayableAmount,
                    supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
                    subtotal_amount: totals.subtotalAmount,
                    subtotal_amount_idr: totals.subtotalAmountIdr,
                    version: po.version + 1,
                    updated_by: actorEmail,
                    destination_warehouse_id: destinationWarehouseId,
                },
            });
            if (updated.count !== 1) {
                stalePurchaseOrder();
            }

            await createItemsAndAllocationsBatch(
                tx,
                po.id,
                validated,
                actorEmail,
                exchangeRate,
            );
            await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, terms);
            await candidateHooks?.afterWrite(tx, po.id);

            return po.slug;
        })
        .then((resultSlug) => resolveDetail(resultSlug, actor, false));
};

const auditMetadataSchema = z.object({
    category: z.enum(PurchaseOrderCategory).optional(),
    supplier_name: z.string().optional(),
});

const publicAuditSnapshot = (value: Prisma.JsonValue): Prisma.JsonValue => {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(publicAuditSnapshot);
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => key !== "id" && !key.endsWith("_id") && key !== "deleted_at")
        .map(([key, entry]) => [key, entry === undefined ? null : publicAuditSnapshot(entry)]));
};

const deletionAuditScope = (actor: RequestUser, category?: PurchaseOrderCategoryDTO): Prisma.PurchaseOrderDeletionAuditWhereInput => {
    const readable = purchaseOrderCategoriesForAction(actor, "read");
    if (category && !readable.includes(category)) throw new ForbiddenError("Tidak memiliki akses kategori PO ini");
    if (actor.is_system && !category) return {};
    return { OR: (category ? [category] : readable).map(value => ({ snapshot: { path: ["category"], equals: value } })) };
};

const mapDeletionAudit = (
    row: Prisma.PurchaseOrderDeletionAuditGetPayload<Record<string, never>>,
    includeSnapshot: boolean,
): ResponsePurchaseOrderDeletionAuditDTO => {
    const metadata = auditMetadataSchema.safeParse(row.snapshot);
    return ResponsePurchaseOrderDeletionAuditSchema.parse({
        id: row.id, po_slug: row.po_slug, po_number: row.po_number, po_version: row.po_version,
        actor_email: row.actor_email, reason: row.reason, created_at: row.created_at,
        category: metadata.success ? metadata.data.category ?? null : null,
        supplier_name: metadata.success ? metadata.data.supplier_name ?? null : null,
        ...(includeSnapshot ? { snapshot: publicAuditSnapshot(row.snapshot) } : {}),
    });
};

export const listDeletedDrafts = async (
    query: QueryPurchaseOrderDeletionAuditDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderDeletionAuditDTO, QueryPurchaseOrderDeletionAuditDTO>> => {
    const where: Prisma.PurchaseOrderDeletionAuditWhereInput = {
        AND: [deletionAuditScope(actor, query.category), ...(query.search ? [{ po_slug: { contains: query.search, mode: "insensitive" as const } }] : [])],
    };
    const [rows, total] = await Promise.all([
        prisma.purchaseOrderDeletionAudit.findMany({ where, ...GetPagination(query.page, query.take), orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
        prisma.purchaseOrderDeletionAudit.count({ where }),
    ]);
    return { items: rows.map(row => mapDeletionAudit(row, false)), total, page: query.page, take: query.take, query };
};

export const deletedDraftDetail = async (id: string, actor: RequestUser): Promise<ResponsePurchaseOrderDeletionAuditDTO> => {
    const row = await prisma.purchaseOrderDeletionAudit.findFirst({ where: { AND: [{ id }, deletionAuditScope(actor)] } });
    if (!row) throw new NotFoundError("Riwayat draft PO tidak ditemukan");
    return mapDeletionAudit(row, true);
};

type DeletedDraftSnapshot = {
    category: PurchaseOrderCategoryDTO;
    supplier_name: string;
    po: Prisma.InputJsonValue;
    items: Prisma.InputJsonValue;
    charges: Prisma.InputJsonValue;
    payment_terms: Prisma.InputJsonValue;
    changes: Prisma.InputJsonValue;
    approvals: Prisma.InputJsonValue;
};

const serializeAuditValue = (value: unknown): Prisma.InputJsonValue | null => {
    if (value === null) return null;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Prisma.Decimal) return value.toFixed();
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
    if (Array.isArray(value)) return value.map((item) => serializeAuditValue(item));
    if (typeof value === "object") {
        return Object.entries(value as Record<string, unknown>).reduce<Prisma.InputJsonObject>(
            (result, [key, item]) => ({ ...result, [key]: serializeAuditValue(item) }),
            {},
        );
    }
    return String(value);
};

const serializeAuditRoot = (value: unknown): Prisma.InputJsonValue => {
    const serialized = serializeAuditValue(value);
    return serialized ?? { value: null };
};

const collectDeletedDraftSnapshot = async (
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<DeletedDraftSnapshot> => {
    const [po, items, charges, paymentTerms, changes, approvals] = await Promise.all([
        tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { supplier: true } }),
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, include: { allocations: true }, orderBy: { created_at: "asc" } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderChange.findMany({ where: { po_id: poId }, orderBy: { created_at: "asc" } }),
        tx.purchaseApproval.findMany({ where: { purchase_order_id: poId }, include: { corrections: true }, orderBy: { submission_no: "asc" } }),
    ]);
    const { supplier, ...header } = po;
    return {
        category: derivePurchaseOrderCategory(supplier),
        supplier_name: supplier.name,
        po: serializeAuditRoot(header),
        items: serializeAuditRoot(items),
        charges: serializeAuditRoot(charges),
        payment_terms: serializeAuditRoot(paymentTerms),
        changes: serializeAuditRoot(changes),
        approvals: serializeAuditRoot(approvals),
    };
};

export const deleteDraft = async (
    slug: string,
    body: RequestPurchaseOrderDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ deleted_slug: string; matched_version: number }> => {
    await prisma.$transaction(async (tx) => {
        // Route through the shared row-level lock helper like every other
        // lifecycle mutation (order/amend/cancel) instead of an unguarded
        // findUnique + delete, so a concurrent mutation on the same PO can't
        // race between the version check and the delete.
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "delete");
        if (po.status !== "DRAFT")
            throw new ValidationError("Hanya draft yang dapat dihapus");
        await assertDraftPaymentTermsMutable(tx, po.id);
        if (po.version !== body.expected_version) {
            stalePurchaseOrder();
        }
        const snapshot = await collectDeletedDraftSnapshot(tx, po.id);
        await tx.purchaseOrderDeletionAudit.create({
            data: {
                purchase_order_id: po.id,
                po_slug: po.slug,
                po_number: po.po_number,
                supplier_id: po.supplier_id,
                po_version: po.version,
                actor_id: actor.id,
                actor_email: actorEmail,
                reason: body.reason ?? null,
                snapshot,
            },
        });
        await tx.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: po.id } } });
        await tx.purchaseApproval.deleteMany({ where: { purchase_order_id: po.id } });
        await tx.purchaseOrderChange.deleteMany({ where: { po_id: po.id } });
        await tx.pOWorkOrderAllocation.deleteMany({
            where: { po_item: { po_id: po.id } },
        });
        await tx.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
        // The locked PO exists for the duration of this transaction; its
        // dependent rows are removed first, so P2025/P2003 are not reachable.
        await tx.purchaseOrder.delete({ where: { id: po.id } });
    });
    return {
        deleted_slug: slug,
        matched_version: Number(body.expected_version),
    };
};
