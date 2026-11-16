import { advisoryLockPrisma, prisma } from "../../../../config/prisma.js";
import { hashRequest } from "../../../../lib/idempotency.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { findDraftRequest, lockDraftRequestKey, mapDraftLockTimeout, storeDraftRequest, type DraftRequestKey } from "../internal/draft-request.shared.js";
import { Prisma, type POWorkOrderAllocation, type WarehouseStockRole, type WarehouseType } from "@prisma/client";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../lib/locks.js";
import type { CompletenessInput } from "./approval/completeness.utils.js";
import { PurchaseOrderStatus } from "@erp/shared/enums";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type RequestPurchaseOrderFinancialsSchema } from "@erp/shared/purchase/po/po.schema";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { z } from "zod";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type { QueryPurchaseOrderDTO, QueryPurchaseOrderLineDTO, QueryPurchaseOrderApprovalDTO, ResponsePurchaseOrderDTO, ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { randomUUID } from "node:crypto";
import type { PaginatedResponse, RequestUser } from "../../../../types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems, summarizeSupplierCoverage, type SupplierCoverageRow } from "../internal/purchase.coverage.shared.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { canDecide, eligibleSubmitterEmails, lockDecisionParties } from "../../../../lib/rbac/approval-hierarchy.js";
import { MUTABLE_ORDERED_PO_STATUSES, RESERVING_PO_STATUSES, stalePurchaseOrder, derivePurchaseOrderCategory, assertPurchaseOrderPermission, purchaseOrderCategoriesForAction, supplierCategoryWhere, MS_PER_DAY, supplierFromLockedPo, derivePurchaseOrderSource, derivePurchaseOrderStatus, assertCancellationDistribution, calculatePurchaseOrderTotals, lineSnapshot, chargeInputsFromRows, resolveChargeCategories, calculatePurchaseOrderPaymentTerms, assertPurchaseTotalsWithinBounds, assertPurchaseExchangeRate, type LockedPurchaseOrderRow, type LockedPurchaseOrderItemRow, type LockedWorkOrderRow, lockPurchaseOrder, lockWorkOrders, lockAllocatedWorkOrders, lockPurchaseOrderItems, toNumber, toMoneyNumber, toUnitPriceNumber, toDate, makeSlug, createChargesAndPaymentTerms, assertChargeChoices, resolveChargeChoices, type ChargeChoices } from "../internal/purchase-order.shared.js";
import { type PurchaseOrderItemPayload, type ReceiptItemPayload, type ReceiptSummaryPayload, type PurchaseOrderDetailPayload, mapPurchaseOrderDetail, mapPurchaseOrderListRow, publishedWithoutApproval, hasSkippedPurchaseOrderTimeline, mapPurchaseOrderTimeline, mapAmendChoiceChanges } from "../internal/purchase-order.mapper.shared.js";
import { findMissingFields } from "./approval/completeness.utils.js";

type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[number];
type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
type LineItemRoleRows = { fg_detail: { removed_at: Date | null } | null; rm_detail: { removed_at: Date | null } | null };
/**
 * IM25: item_kind and fg_role of a PO line item, read from its role rows. GENERAL means no role row ever (same rule
 * as T26 and T27): a removed role row keeps the item ROLE. fg_role is true only while the FG row is active (removed_at IS NULL).
 */
const lineItemKind = (item: LineItemRoleRows): { item_kind: "ROLE" | "GENERAL"; fg_role: boolean } => {
    const fgRole = item.fg_detail !== null && item.fg_detail.removed_at === null;
    return { item_kind: item.fg_detail !== null || item.rm_detail !== null ? "ROLE" : "GENERAL", fg_role: fgRole };
};
const isWhole = (value: Prisma.Decimal): boolean => value.mod(1).isZero();
/** IM9: an item with the FG role takes whole quantities in every PO line write (create, amend, cancel). */
export const assertWholeQuantity = (itemName: string, quantities: ReadonlyArray<Prisma.Decimal.Value>, path: Array<string | number> = []): void => {
    if (quantities.every((quantity) => isWhole(new Prisma.Decimal(quantity)))) return;
    throw new ValidationError(
        `Jumlah item FG harus bilangan bulat: ${itemName}`,
        [{ path, message: "Jumlah item FG harus bilangan bulat" }],
        422,
        ITEM_ERROR_CODE.STOCK_QTY_NOT_WHOLE,
    );
};
export const assertDraftPaymentTermsMutable = async (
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
    body: z.output<typeof RequestPurchaseOrderFinancialsSchema>,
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
    const choices = resolveChargeChoices(await storedChargeChoices(tx, po.id), body);
    assertChargeChoices(choices, charges);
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
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { total_amount: totals.totalAmount, total_amount_idr: totals.totalAmountIdr, supplier_payable_amount: totals.supplierPayableAmount, supplier_payable_amount_idr: totals.supplierPayableAmountIdr, subtotal_amount: totals.subtotalAmount, subtotal_amount_idr: totals.subtotalAmountIdr, ...choices, version: { increment: 1 }, updated_by: actorEmail } });
    return po.slug;
}).then((resultSlug) => resolveDetail(resultSlug, actor, false));
/** The stored explicit charge choices of a PO; the caller holds its row lock. */
export const storedChargeChoices = (tx: Prisma.TransactionClient, poId: string): Promise<ChargeChoices> =>
    tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { no_additional_charges: true, vat_exempt: true } });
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
        "Kurs wajib diisi untuk supplier non-IDR",
    );
}
export async function resolveDetail(
    slug: string,
    actor: RequestUser,
    enforceRead = true,
    // A transaction client reads the uncommitted state (the decision replay stores it, data.md).
    db: Prisma.TransactionClient = prisma,
): Promise<ResponsePurchaseOrderDTO> {
    const po = await db.purchaseOrder.findUnique({
        where: { slug },
        include: {
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true, currency: true } },
            // type, stock_role, and deleted_at feed the read-only completeness gate.
            destination_warehouse: { select: { slug: true, name: true, type: true, stock_role: true, deleted_at: true } },
            items: {
                include: {
                    rm: {
                        select: {
                            slug: true,
                            sku: true,
                            name: true,
                            deleted_at: true,
                            unit: { select: { name: true } },
                            // IM25: the item kind and the FG role come from the role rows (a removed role has removed_at).
                            fg_detail: { select: { removed_at: true } },
                            rm_detail: { select: { removed_at: true } },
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
                                            sku: true,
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
                include: { corrections: { orderBy: { created_at: "asc" as const }, include: { anchor_rm: { select: { item: { select: { slug: true, sku: true, name: true } } } } } } },
            },
            charges: { orderBy: { sort_order: "asc" as const }, include: { category: { select: { slug: true, name: true } } } },
            payment_terms: { orderBy: { sort_order: "asc" as const } },
        },
    });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    if (enforceRead) assertPurchaseOrderPermission(actor, po.supplier, "read");

    const supplierMaterials = await db.supplierMaterial.findMany({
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
    // item_extras.wo_open_qty: one batched reserved query per detail, other POs only (D09, api.md).
    const allocationRows = po.items.flatMap((item) => item.allocations.map((allocation) => ({ po_item_id: item.id, work_order_id: allocation.work_order_id })));
    const workOrderRows = po.items.flatMap((item) => item.allocations.map((allocation) => allocation.work_order));
    const reserved = await fetchReservedByWorkOrder(db, allocationRows.map((row) => row.work_order_id), po.id);
    const woOpenQty = woOpenQtyByItem(allocationRows, workOrderRows, reserved);
    const coverageRows = await loadSupplierCoverage(db, [po.id]);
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
            rm_code: item.rm.sku,
            rm_name: item.rm.name,
            rm_uom: item.rm.unit?.name ?? null,
            ...lineItemKind(item.rm),
            ordered_qty: orderedQty,
            cancelled_qty: item.cancelled_qty,
            manual_qty: item.manual_qty,
            unit_price: item.unit_price,
            unit_price_idr: item.unit_price_idr ?? fallback.unit_price_idr,
            expected_delivery_date: item.expected_delivery_date,
            lead_time: leadTimeByRmId.get(item.rm_id) ?? null,
            notes: item.notes,
            override_reason: item.override_reason,
            manual_reason: item.manual_reason,
            wo_open_qty: woOpenQty.get(item.id) ?? null,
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
                    code: item.po_item.rm.sku,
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

    const documents = await db.purchaseOrderPaymentTermDocument.findMany({
        where: { po_id: po.id, deleted_at: null },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
    // The gate function read-only, without locks, for DRAFT and PENDING_APPROVAL (flow.md); submit decides.
    const completenessMissing = po.status === "DRAFT" || po.status === "PENDING_APPROVAL"
        ? findMissingFields(await readCompletenessInput(db, po, po.items, {
            activeRmIds: new Set(po.items.filter((item) => item.rm.deleted_at === null).map((item) => item.rm_id)),
            destination: po.destination_warehouse === null ? "MISSING" : warehouseDestinationKind(po.destination_warehouse) === null ? "INVALID" : "OK",
            woOpenQty,
        }))
        : null;
    const destinationWarehouse = po.destination_warehouse === null ? null : { slug: po.destination_warehouse.slug, name: po.destination_warehouse.name };
    const payload: PurchaseOrderDetailPayload = {
        po: { ...po, destination_warehouse: destinationWarehouse },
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
        completeness_missing: completenessMissing,
        amend_choice_changes: mapAmendChoiceChanges(po.changes),
    };
    return { ...mapPurchaseOrderDetail(payload), viewer_can_decide: await viewerCanDecide(po, actor, db) };
}
// #110 AC10 (N9): display flag only, from unlocked reads; the decision endpoints stay the authority.
async function viewerCanDecide(
    po: { status: string; created_by: string; supplier: Parameters<typeof assertPurchaseOrderPermission>[1]; approvals: Array<{ decision: string; submitted_by: string; submission_no: number }> },
    actor: RequestUser,
    db: Prisma.TransactionClient,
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
    return canDecide(await lockDecisionParties(db, actor.email, pending.submitted_by, { lock: false }));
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
                      SELECT 1 FROM purchase_order_items item JOIN items rm ON rm.id = item.rm_id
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
                approvals: { orderBy: { submission_no: "desc" }, take: 1, select: { decision: true, auto_published: true } },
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
            no_additional_charges: row.no_additional_charges,
            vat_exempt: row.vat_exempt,
            // The latest approval is the one that ordered the PO when it is APPROVED.
            published_without_approval: publishedWithoutApproval(row.approvals),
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
                rm: { select: { slug: true, sku: true, name: true, unit: { select: { name: true } } } },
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
                rm: { slug: row.rm.slug, code: row.rm.sku, name: row.rm.name, uom: row.rm.unit?.name ?? null },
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
            no_additional_charges: row.no_additional_charges,
            vat_exempt: row.vat_exempt,
            // The inbox lists PENDING_APPROVAL only: no approval row has ordered it yet.
            published_without_approval: false,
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
/** A PO line item (IM15): any item kind. `fgRole` is read under the item lock (IM4). */
type DraftItemRef = { id: string; sku: string; name: string; uomName: string | null; fgRole: boolean };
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
        rmsBySlug: Map<string, DraftItemRef>;
        supplierMaterialsByRmId: Map<string, SupplierMaterialPrice>;
    },
    workOrderInfos: Map<number, { rm_id: string; quantity: Prisma.Decimal }>,
): Array<{
        rm: DraftItemRef;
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
                `Item tidak ditemukan atau tidak aktif: ${item.rm_slug}`,
            );

        const orderedQty = new Prisma.Decimal(item.ordered_qty);
        const manualQty = new Prisma.Decimal(item.manual_qty ?? 0);
        // IM9: whole quantities for an item with the FG role (the role was read under the item lock).
        if (rm.fgRole) {
            assertWholeQuantity(rm.name, [orderedQty, manualQty, ...(item.allocations ?? []).map((allocation) => allocation.allocated_qty)], ["items", index, "ordered_qty"]);
        }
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
        // BR7: a sync writes the PO currency with the price, so a currency mismatch is no refusal.
        if (item.sync_master_price === true && !supplierMaterial) {
            throw new ValidationError(
                `Supplier belum terdaftar untuk RM ${item.rm_slug}`,
                [{
                    path: ["items", index, "sync_master_price"],
                    message: "Supplier belum terdaftar untuk RM ini",
                }],
            );
        }
        const unitPrice = new Prisma.Decimal(item.unit_price);
        // Hotfix 2026-11-04 (user decision): a price that differs from the master price no longer needs
        // `override_reason` at draft save. The submit gate keeps the check behind TEMPORARILY_OPTIONAL_KEYS.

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
    rmsBySlug: Map<string, DraftItemRef>;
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
    // IM15, IM21: the canonical item slug first, then the legacy RM slug (IM18). One batched read each (D09).
    const requestedRows = await tx.item.findMany({
        where: { slug: { in: rmSlugs }, deleted_at: null },
        select: { id: true, slug: true },
    });
    const foundSlugs = new Set(requestedRows.map((row) => row.slug));
    const missingSlugs = rmSlugs.filter((slug) => !foundSlugs.has(slug));
    const legacyRows = missingSlugs.length === 0 ? [] : await tx.itemLegacyRef.findMany({
        where: { source: "RM", source_slug: { in: missingSlugs }, item: { deleted_at: null } },
        select: { item_id: true, source_slug: true },
    });
    if (requestedRows.length + legacyRows.length !== rmSlugs.length) {
        throw new ValidationError("Item tidak ditemukan atau tidak aktif");
    }
    const rmIds = [...new Set([...existingRmIds, ...requestedRows.map((row) => row.id), ...legacyRows.map((row) => row.item_id)])].sort();

    const supplierRef = "id" in supplier
        ? await tx.supplier.findUnique({ where: { id: supplier.id }, select: { id: true } })
        : await tx.supplier.findUnique({ where: { slug: supplier.slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");

    // The draft's own Supplier row is locked before RM rows on every path — matches
    // lockPurchaseOrder's Supplier-first order used by amendPurchaseOrder/cancelPurchaseOrder/
    // replaceDraft. createDraft has no PO row to lock first, so without this the RM-then-Supplier
    // order here would invert against those and deadlock under concurrent access to the same
    // supplier + RM pair.
    const [lockedSupplier] = await tx.$queryRaw<Array<{ id: number; slug: string; currency: Currency; source: "LOCAL" | "IMPORT"; is_fragrance: boolean; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, slug, currency, source, is_fragrance, deleted_at
        FROM "suppliers"
        WHERE id = ${supplierRef.id}
        FOR UPDATE
    `);
    if (!lockedSupplier) throw new NotFoundError("Supplier tidak ditemukan");
    // Other suppliers of these RMs are read, not locked: createDraft and replaceDraft take SUPPLIER_CATEGORY
    // shared as their first statement, and every writer of supplier category, deactivation, or the preferred
    // link takes it exclusive (BR18). A row lock here let a create and a replace of two suppliers that share
    // an RM deadlock (AC43).
    const relatedSuppliers = rmIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: number; is_fragrance: boolean; deleted_at: Date | null }>>(Prisma.sql`
        SELECT DISTINCT s.id, s.is_fragrance, s.deleted_at
        FROM "supplier_materials" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.raw_material_id IN (${Prisma.join(rmIds)})
    `);
    const supplierById = new Map<number, { is_fragrance: boolean; deleted_at: Date | null }>(relatedSuppliers.map((row) => [row.id, row]));
    supplierById.set(lockedSupplier.id, lockedSupplier);

    // N3, IM4: one id-ordered FOR UPDATE of every item of the operation, then the roles are read.
    const lockedItems = await lockItems(tx, rmIds);
    if (rmIds.some((id) => lockedItems.get(id)?.deleted_at !== null)) {
        throw new ValidationError("Item tidak ditemukan atau tidak aktif");
    }
    const rms = await tx.item.findMany({
        where: { id: { in: rmIds }, deleted_at: null },
        include: { unit: true },
    });
    // IM15: a DISCONTINUE item cannot enter a new line; a line that the open draft already holds stays.
    const existingIds = new Set(existingRmIds);
    const discontinued = rms.find((rm) => lockedItems.get(rm.id)?.status === "DISCONTINUE" && !existingIds.has(rm.id));
    if (discontinued) {
        throw new ValidationError(
            `Item berstatus DISCONTINUE tidak dapat masuk PO baru: ${discontinued.name}`,
            [{ path: ["items"], message: "Item berstatus DISCONTINUE tidak dapat masuk PO baru" }],
            422,
            ITEM_ERROR_CODE.ITEM_DISCONTINUED,
        );
    }
    const itemRefById = new Map<string, DraftItemRef>(rms.map((rm) => [rm.id, {
        id: rm.id,
        sku: rm.sku,
        name: rm.name,
        uomName: rm.unit?.name ?? null,
        fgRole: lockedItems.get(rm.id)?.fg_role === true,
    }]));
    const rmsBySlug = new Map<string, DraftItemRef>([
        ...rms.map((rm): [string, DraftItemRef] => [rm.slug, itemRefById.get(rm.id)!]),
        ...legacyRows.flatMap((row): Array<[string, DraftItemRef]> => {
            const ref = itemRefById.get(row.item_id);
            return ref ? [[row.source_slug, ref]] : [];
        }),
    ]);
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
export type PublishLockState = {
    activeRmIds: Set<string>;
    // OK: an active destination; MISSING: not set; INVALID: in trash or without a destination kind.
    destination: "OK" | "MISSING" | "INVALID";
    allocations: POWorkOrderAllocation[];
    lockedWorkOrders: LockedWorkOrderRow[];
    reserved: Map<number, Prisma.Decimal>;
};
/**
 * Lock step of submit and approve (flow.md → Completeness gate, D14): item rows FOR UPDATE (N3), the
 * destination warehouse FOR SHARE, WO rows FOR UPDATE, all in id order,
 * then the reserved quantity of other POs. It throws nothing about completeness.
 */
export async function lockPublishResources(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    items: readonly LockedPurchaseOrderItemRow[],
): Promise<PublishLockState> {
    const rmIds = [...new Set(items.map((item) => item.rm_id))].sort();
    // N3, IM4: the item rows FOR UPDATE in id order (the old paired FG share lock is gone: one item holds both roles).
    const lockedItems = await lockItems(tx, rmIds);
    let destination: PublishLockState["destination"] = "MISSING";
    if (po.destination_warehouse_id) {
        const [warehouse] = await tx.$queryRaw<Array<{ type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null }>>(Prisma.sql`
            SELECT type, stock_role, deleted_at FROM "warehouses" WHERE id = ${po.destination_warehouse_id} FOR SHARE
        `);
        const kind = warehouse ? warehouseDestinationKind(warehouse) : null;
        destination = kind === null ? "INVALID" : "OK";
    }
    const allocations = await tx.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } } });
    const workOrderIds = [...new Set(allocations.map((row) => row.work_order_id))];
    const lockedWorkOrders = await lockWorkOrders(tx, workOrderIds);
    const reserved = await fetchReservedByWorkOrder(tx, workOrderIds, po.id);
    return {
        activeRmIds: new Set([...lockedItems.values()].filter((row) => row.deleted_at === null).map((row) => row.id)),
        destination, allocations, lockedWorkOrders, reserved,
    };
}
/** Open WO quantity per item id: Σ over the line's WOs of (WO quantity − reserved by other POs). */
export function woOpenQtyByItem(
    allocations: ReadonlyArray<{ po_item_id: string; work_order_id: number }>,
    workOrders: ReadonlyArray<{ id: number; quantity: Prisma.Decimal }>,
    reserved: ReadonlyMap<number, Prisma.Decimal>,
): Map<string, Prisma.Decimal> {
    const quantityById = new Map(workOrders.map((row) => [row.id, row.quantity]));
    const woIdsByItem = new Map<string, Set<number>>();
    for (const allocation of allocations) {
        woIdsByItem.set(allocation.po_item_id, (woIdsByItem.get(allocation.po_item_id) ?? new Set()).add(allocation.work_order_id));
    }
    return new Map([...woIdsByItem].map(([itemId, woIds]) => [itemId, [...woIds].reduce((sum, woId) => sum
        .plus(quantityById.get(woId) ?? 0)
        .minus(reserved.get(woId) ?? 0), new Prisma.Decimal(0))]));
}
/** Gate input for a PO from rows read in the caller's transaction; the lock step comes first on publish. */
export async function readCompletenessInput(
    tx: Prisma.TransactionClient,
    po: { id: string; supplier_id: number; currency: string; exchange_rate: Prisma.Decimal; expected_delivery_date: Date | null; supplier_payable_amount: Prisma.Decimal },
    items: ReadonlyArray<{ id: string; slug: string; rm_id: string; ordered_qty: Prisma.Decimal; unit_price: Prisma.Decimal; manual_reason: string | null }>,
    state: { activeRmIds: ReadonlySet<string>; destination: PublishLockState["destination"]; woOpenQty: ReadonlyMap<string, Prisma.Decimal> },
): Promise<CompletenessInput> {
    const [flags, supplier, extras, materials, charges, terms] = await Promise.all([
        tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { no_additional_charges: true, vat_exempt: true } }),
        tx.supplier.findUnique({ where: { id: po.supplier_id }, select: { deleted_at: true } }),
        tx.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, override_reason: true } }),
        tx.supplierMaterial.findMany({ where: { supplier_id: po.supplier_id, raw_material_id: { in: items.map((item) => item.rm_id) } }, select: { raw_material_id: true, unit_price: true, currency: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, select: { treatment: true } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { amount: true } }),
    ]);
    const overrideById = new Map(extras.map((row) => [row.id, row.override_reason]));
    // BR6: a line has a master price only when its link currency equals the PO currency.
    const priceByRm = new Map(materials.filter((row) => row.currency === po.currency).map((row) => [row.raw_material_id, row.unit_price]));
    return {
        supplierActive: supplier !== null && supplier.deleted_at === null,
        destinationWarehouse: state.destination,
        expectedDeliveryDate: po.expected_delivery_date,
        exchangeRate: po.exchange_rate,
        supplierPayable: po.supplier_payable_amount,
        termAmounts: terms.map((term) => term.amount),
        chargeTreatments: charges.map((charge) => charge.treatment),
        noAdditionalCharges: flags.no_additional_charges,
        vatExempt: flags.vat_exempt,
        items: [...items].sort((a, b) => (a.id < b.id ? -1 : 1)).map((item) => ({
            slug: item.slug, rmActive: state.activeRmIds.has(item.rm_id), orderedQty: item.ordered_qty, unitPrice: item.unit_price,
            masterPrice: priceByRm.get(item.rm_id), overrideReason: overrideById.get(item.id) ?? null, manualReason: item.manual_reason,
            woOpenQty: state.woOpenQty.get(item.id) ?? null,
        })),
    };
}
/** Commitment check after the gate (BR1): every WO is APPROVED and no allocation passes it. */
export function assertWorkOrderCommitment(state: Pick<PublishLockState, "allocations" | "lockedWorkOrders" | "reserved">): void {
    const { allocations, lockedWorkOrders, reserved } = state;
    const unapproved = lockedWorkOrders.find((workOrder) => workOrder.status !== "APPROVED");
    if (unapproved) {
        throw new ValidationError(`Work Order ${unapproved.id} belum disetujui`);
    }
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
        FROM "items"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id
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
export function assertPoDateIsNotInClosedMonth(poDate: Date): void {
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
            rm_code_snapshot: item.rm.sku,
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
// BR7: the link takes the line price and the PO currency together.
async function syncMasterPrices(
    tx: Prisma.TransactionClient,
    items: readonly ValidatedDraftItem[],
    poCurrency: Currency,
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
        SET unit_price = v.unit_price, currency = CAST(${poCurrency} AS "SupplierCurrency"), updated_at = NOW() AT TIME ZONE 'UTC'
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
export const assertFgDestinationItems = async (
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
    // Every caller holds the item rows already (lockDraftResources, lockPublishResources), so this reads locked state.
    // IM15: an FG warehouse takes items with an active FG role (FG-only or dual-role); an RM-only or general item stays out.
    const withFgRole = await tx.item.count({
        where: { id: { in: ids }, deleted_at: null, fg_detail: { is: { removed_at: null } } },
    });
    if (withFgRole !== ids.length) {
        throw new ValidationError(
            "Gudang tujuan FG hanya untuk item yang punya peran FG; pisahkan item lain ke PO bergudang RM",
            [{ path: ["destination_warehouse_slug"], message: "Semua item harus punya peran FG" }],
            422,
            "PO_FG_DESTINATION_ITEM",
        );
    }
};
// Draft write hooks of Add To PO and the manual create, run inside the draft write transaction: `assert` before
// any write, `afterWrite` after the PO rows are written (it records the idempotency key with the same commit).
export type CandidateDraftHooks = {
    assert: (tx: Prisma.TransactionClient) => Promise<void>;
    afterWrite: (tx: Prisma.TransactionClient, poId: string) => Promise<void>;
};
export const createDraft = async (
    body: Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "po_date" | "items">>
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "destination_warehouse_slug" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms" | "no_additional_charges" | "vat_exempt">,
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    const poSlug = makeSlug("po");
    // Draft create writes false for an omitted flag (the column default).
    const choices = resolveChargeChoices({ no_additional_charges: false, vat_exempt: false }, body);
    await prisma.$transaction(async (tx) => {
        // First statement (BR18): keeps the supplier category reads of lockDraftResources stable.
        await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
        const { rmsBySlug, supplierMaterialsByRmId, lockedSupplier } =
            await lockDraftResources(tx, body, { slug: body.supplier_slug });
        if (lockedSupplier.deleted_at !== null) {
            throw new NotFoundError("Supplier tidak ditemukan");
        }
        // D14 order: supplier → RM → warehouse → WO. The warehouse lock comes before the WO lock, as in replace
        // (CODE be r2 F1); the WOs come in id order before the candidate hook locks its WO again (CODE be-s2 F1).
        const destinationWarehouseId = await resolveDestinationWarehouseId(tx, body.destination_warehouse_slug);
        await lockWorkOrders(tx, [...new Set(body.items.flatMap((item) => (item.allocations ?? []).map((allocation) => allocation.work_order_id)))]);
        await candidateHooks?.assert(tx);
        assertPurchaseOrderPermission(actor, lockedSupplier, "write");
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
            { rmsBySlug, supplierMaterialsByRmId },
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

        const charges = await resolveChargeCategories(tx, body.charges ?? []);
        assertChargeChoices(choices, charges);
        const totals = calculatePurchaseOrderTotals(
            validated.map((item) => ({
                orderedQty: item.orderedQty,
                unitPrice: item.unitPrice,
            })),
            exchangeRate,
            charges,
        );
        assertPurchaseTotalsWithinBounds(totals);
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms ?? []);
        await syncMasterPrices(tx, validated, poCurrency);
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
                ...choices,
            },
        });

        await createItemsAndAllocationsBatch(tx, po.id, validated, actorEmail, exchangeRate);
        await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, terms);
        await candidateHooks?.afterWrite(tx, po.id);
    });

    return resolveDetail(poSlug, actor, false);
};
/**
 * Manual draft create with an idempotency key (po-draft-idempotency BR1–BR9). Same order as Add To PO:
 * lock the key, look it up, then replay the current draft or create it and store the key in its transaction.
 */
export const createManualDraft = async (
    body: Parameters<typeof createDraft>[0] & { idempotency_key: string },
    actor: RequestUser,
    actorEmail: string,
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean }> => {
    const { idempotency_key: idempotencyKey, ...payload } = body;
    // BR2: the scope is the operation and the actor; BR4: the hash leaves the key out.
    const key: DraftRequestKey = { scope: `po-draft:${actor.id}`, key: idempotencyKey, hash: hashRequest(payload) };
    // The key lock lives in its own pool and wraps the draft transaction, so a parallel request waits and then replays (BR7).
    try {
        return await advisoryLockPrisma.$transaction(async (lockTx) => {
            await lockDraftRequestKey(lockTx, key);
            // Read committed: after the lock, this statement sees the key row of a request that held the lock before.
            const replay = await findDraftRequest(lockTx, key);
            // BR8: a replay reads the PO through the read-permission check.
            if (replay) return { data: await detail(replay.slug, actor), replayed: true };
            const data = await createDraft(payload, actor, {
                assert: async () => undefined,
                afterWrite: (tx, poId) => storeDraftRequest(tx, key, poId),
            }, actorEmail);
            return { data, replayed: false };
        }, { timeout: 30_000 });
    } catch (error) {
        // S22: a lock wait past the timeout is a retryable 409, not a generic 500.
        return mapDraftLockTimeout(error, "Draf PO sedang diproses. Tunggu sebentar, lalu simpan lagi.", "PURCHASE_PO_DRAFT_LOCK_TIMEOUT");
    }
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
        // N3, IM4: the item rows before the roles are read (IM9 below), after the PO row and before the WOs (D14).
        const lockedItems = await lockItems(tx, items.map((item) => item.rm_id));
        // BR12: a cancel releases reservations, so it holds the WO rows like every other writer.
        await lockAllocatedWorkOrders(tx, po.id);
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
            // IM9: an item with the FG role takes whole quantities, cancel included.
            if (lockedItems.get(item.rm_id)?.fg_role === true) {
                assertWholeQuantity(cancellation.item_slug, [
                    cancellation.cancel_qty,
                    cancellation.manual_cancel_qty ?? 0,
                    ...(cancellation.allocation_cancellations ?? []).map((allocation) => allocation.cancel_qty),
                ], ["cancellations", "cancel_qty"]);
            }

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
        & Pick<z.output<typeof RequestPurchaseOrderSchema>, "currency" | "destination_warehouse_slug" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms" | "no_additional_charges" | "vat_exempt">,
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    return prisma
        .$transaction(async (tx) => {
            // First statement (BR18), before the PO and Supplier row lock: the same order as the supplier writers.
            await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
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
            // BR12: old and new allocation WOs in one id-ordered lock, after the RM and warehouse locks and
            // before the candidate hook, which locks its chosen WO again (already held, so no new wait).
            // The hook first made a merge hold a higher WO before the lower ones (CODE be-s2 F1, D14).
            await lockAllocatedWorkOrders(tx, po.id, body.items.flatMap((item) => (item.allocations ?? []).map((allocation) => allocation.work_order_id)));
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
                { rmsBySlug, supplierMaterialsByRmId },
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

            const charges = await resolveChargeCategories(tx, body.charges ?? [], po.id);
            const choices = resolveChargeChoices(await storedChargeChoices(tx, po.id), body);
            assertChargeChoices(choices, charges);
            const totals = calculatePurchaseOrderTotals(
                validated.map((item) => ({
                    orderedQty: item.orderedQty,
                    unitPrice: item.unitPrice,
                })),
                exchangeRate,
                charges,
            );
            assertPurchaseTotalsWithinBounds(totals);
            const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, body.payment_terms ?? []);
            await syncMasterPrices(tx, validated, poCurrency);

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
                    ...choices,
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
