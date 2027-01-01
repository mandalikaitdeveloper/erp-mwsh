import { advisoryLockPrisma, prisma } from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { assertSameRequest, hashRequest } from "../../../../lib/idempotency.js";
import { PurchaseOrderRevisionOutcomeSchema, type PurchaseOrderRevisionOutcomeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { PurchaseOrderApprovalKindDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { lockOrderedPurchaseOrders, type PendingRevisionRow, readPendingRevisions, readSplitFamily, revisionViewerFlags, writePendingRevision } from "../internal/purchase-order-revision.shared.js";
import { PURCHASE_SIGNED_DOCUMENT_MIME_TYPES } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { storeDecisionRequest, type DecisionRequestKey } from "../internal/purchase-request-replay.shared.js";
import { itemUnitQuantity } from "../../../../lib/item-unit-quantity.js";
import type { RatioText } from "@erp/shared/lib/unit-ratio";
import { findDraftRequest, lockDraftRequestKey, mapDraftLockTimeout, storeDraftRequest, type DraftRequestKey } from "../internal/draft-request.shared.js";
import { Prisma, type PurchaseOrderRevisionType, type POWorkOrderAllocation, type RecommendationSignOffScope, type RmPlanningGroup, type RMWorkOrderPriority } from "@prisma/client";
import { loadProdevProjectionLabels } from "../internal/prodev-projection.shared.js";
import { recommendationUnitLabel } from "./recommendation-approval/recommendation-approval.label.shared.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../lib/locks.js";
import type { CompletenessInput, RevisionUnit } from "./approval/completeness.utils.js";
import { PurchaseOrderStatus, SupplierCurrency } from "@erp/shared/enums";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type RequestPurchaseOrderFinancialsSchema } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type { PurchaseOrderArrivalSegmentsDTO, PurchaseOrderListTabDTO, QueryPurchaseOrderDTO,QueryPurchaseOrderLineDTO, QueryPurchaseOrderApprovalDTO, ResponsePurchaseOrderDTO, ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { randomUUID } from "node:crypto";
import { createItemsAndAllocationsBatch, createItemsAndAllocationsForPos, type ValidatedDraftAllocation } from "../internal/purchase-order-lines.shared.js";
import type { PaginatedResponse, RequestUser } from "../../../../types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ALLOCATION_GATE, assertLockedWorkOrderUnits, lockUnitsOfWorkOrderIds, stageMessages, type LockedWorkOrderUnits } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertLegacyUnitsOpen, resolveUnitFlows } from "../../forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { assertUnitStage, findLegacyWorkOrderIds, unitKeyOf, type WorkOrderRef } from "../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { arrivalRoomQty, loadSupplierCoverage, loadSupplierCoverageForItems, summarizeSupplierCoverage, toItemQuantities, type SupplierCoverageRow } from "../../../../lib/purchase-coverage/coverage.js";
import { fetchReservedByWorkOrder } from "../../../../lib/purchase-coverage/work-order-reserved.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import { MUTABLE_ORDERED_PO_STATUSES, RESERVING_PO_STATUSES, stalePurchaseOrder, derivePurchaseOrderCategory, assertPurchaseOrderPermission, purchaseOrderCategoriesForAction, supplierCategoryWhere, MS_PER_DAY, addDays, supplierFromLockedPo, derivePurchaseOrderSource, derivePurchaseOrderStatus, assertCancellationDistribution, calculatePurchaseOrderTotals, lineSnapshot, chargeInputsFromRows, resolveChargeCategories, calculatePurchaseOrderPaymentTerms, assertPurchaseTotalsWithinBounds, assertPurchaseExchangeRate, type LockedPurchaseOrderRow, type LockedPurchaseOrderItemRow, type LockedWorkOrderRow, lockPurchaseOrder, lockWorkOrders, lockAllocatedWorkOrders, lockPurchaseOrderItems, findUnitLockedLineIds, lineItemIdentity, purchasableItemWhere, purchasableItemSelect, toPurchasableItem, resolveLineRatio, orderedEqualsManualPlusAllocated, deriveActiveLineQty, applyPartialAllocationCancel, planCloseAllocationSplit, assertManualCancelWithinCapacity, type PurchasableItem, toNumber, toMoneyNumber, toUnitPriceNumber, toDate, makeSlug, createChargesAndPaymentTerms, assertChargeChoices, resolveChargeChoices, assertPurchaseOrderDateAllowed, workOrderMonthKey, findNumberChangeBlock, purchaseOrderDateRule, type ChargeChoices } from "../internal/purchase-order.shared.js";
import { purchaseOrderNumberSeries } from "../internal/purchase-order-number.shared.js";
import { type PurchaseOrderItemPayload, type ReceiptItemPayload, type ReceiptSummaryPayload, type PurchaseOrderDetailPayload, mapPurchaseOrderDetail, mapPurchaseOrderListRow, publishedWithoutApproval, hasSkippedPurchaseOrderTimeline, mapPurchaseOrderTimeline, mapAmendChoiceChanges } from "../internal/purchase-order.mapper.shared.js";
import { findMissingFields } from "./approval/completeness.utils.js";
import { deriveBlockers } from "./approval/blockers.utils.js";
import { linePriority, prioritySummary } from "../internal/purchase-order-priority.shared.js";
import { decimalString, diffDraftSnapshots, type DraftSnapshot } from "../internal/purchase-order-history.shared.js";
import { PURCHASE_ORDER_DRAFT_ERROR_CODE } from "@erp/shared/purchase/po/po-draft.schema";
import { loadRejectFollowups } from "../internal/reject-followup.shared.js";
import { loadSignedDocumentNames } from "../internal/purchase-order-signed-document-name.shared.js";
import { withSplittableQty } from "./revision/split-ab.movable.shared.js";
import { arrivalSegmentsOf } from "../internal/po-arrival-segments.shared.js";
import { productionHistoryDaysByItem, shippingHistoryDaysBySupplier } from "../internal/tracking-history.shared.js";

type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[number];
type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
/** D9 (BR8): the stable allocation order of the PO detail and the cancel: `created_at`, then `id`. */
const ALLOCATION_STABLE_ORDER: Prisma.POWorkOrderAllocationOrderByWithRelationInput[] = [{ created_at: "asc" }, { id: "asc" }];
/** D9 (BR16): the reload message of a stale-tab cancel body, one form-level detail on the path ["root"]. */
const STALE_CANCEL_TAB_MESSAGE = "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan.";
/**
 * D9 (BR13): the cancel room of one PO line in the line unit. With a coverage row: open − active Incoming − received but
 * not counted (`arrivalRoomQty`). Without one: ordered − cancelled. Never below 0. The detail and the cancel read this one rule.
 */
const lineCancelRoomQty = (coverage: SupplierCoverageRow | undefined, line: { ordered_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal }): Prisma.Decimal =>
    coverage ? arrivalRoomQty(coverage) : Prisma.Decimal.max(line.ordered_qty.minus(line.cancelled_qty), new Prisma.Decimal(0));
/** D9 (BR7): the `open_qty` of one PO line in the line unit; a cancel of exactly this quantity is a close. */
const lineOpenQty = (coverage: SupplierCoverageRow | undefined, line: { ordered_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal }): Prisma.Decimal =>
    coverage ? coverage.open_qty : Prisma.Decimal.max(line.ordered_qty.minus(line.cancelled_qty), new Prisma.Decimal(0));
/** D9 (BR13): the close message when an active Incoming or an uncounted receipt holds part of the open quantity. */
const closeHeldMessage = (itemSlug: string): string =>
    `Sisa item ${itemSlug} masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.`;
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
    // BR13: the state before the write, read under the PO row lock.
    const previous = (await readDraftSnapshots(tx, [po.id])).get(po.id) as DraftSnapshot;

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
    // N7: the financials PATCH writes DRAFT_UPDATED too, without a reason.
    await recordDraftChange(tx, { poId: po.id, createdBy: actorEmail, reason: null, previous, current: (await readDraftSnapshots(tx, [po.id])).get(po.id) as DraftSnapshot, version: po.version + 1 });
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
type RecommendationLines = NonNullable<ResponsePurchaseOrderDTO["recommendation_lines"]>;
type RecommendationLineInput = {
    slug: string;
    item_unit_ratio_n: Prisma.Decimal | null;
    item_unit_ratio_d: Prisma.Decimal | null;
    allocations: ReadonlyArray<{
        work_order_id: number; recommendation_sign_off_id: string | null; work_order_priority: RMWorkOrderPriority | null;
        allocated_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal; cancelled_line_qty: Prisma.Decimal;
    }>;
};

/**
 * The Recommendation fields of the detail (BR18, BR22, api.md): per line slug with a Recommendation allocation, the Priority
 * snapshot of the allocation (BR11, not the WO Priority now) and the source units with their WO ids. The unit of an allocation is the
 * one of its APPROVER row. One read of the APPROVER rows, and one of the Prodev names when a unit is a Prodev unit, for the whole
 * PO (D09). A line without such an allocation is not in the map. The unit label is the one of the approve dialog.
 */
async function recommendationLinesOf(db: Prisma.TransactionClient, lines: readonly RecommendationLineInput[], status: PurchaseOrderStatus): Promise<RecommendationLines> {
    const signOffIds = [...new Set(lines.flatMap((line) => line.allocations.flatMap((allocation) => (allocation.recommendation_sign_off_id ? [allocation.recommendation_sign_off_id] : []))))];
    if (signOffIds.length === 0) return {};
    const signOffs = new Map((await db.recommendationSignOff.findMany({
        where: { id: { in: signOffIds } },
        select: { id: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
    })).map((row) => [row.id, row] as const));
    const prodevNames = await loadProdevProjectionLabels(db, [...signOffs.values()].flatMap((row) => (row.prodev_projection_id ? [row.prodev_projection_id] : [])));
    type Unit = { scope: RecommendationSignOffScope; planning_group: RmPlanningGroup | null; prodev_projection_id: string | null; month: number; year: number };
    const period = (unit: Unit): string => `${unit.year}-${String(unit.month).padStart(2, "0")}`;
    const keyOf = (unit: Unit): string => `${unit.scope}:${unit.planning_group ?? unit.prodev_projection_id ?? ""}:${period(unit)}`;
    const labelOf = (unit: Unit): string => recommendationUnitLabel({
        scope: unit.scope, group: unit.planning_group, projectionName: prodevNames.get(unit.prodev_projection_id ?? "")?.name ?? null, month: unit.month, year: unit.year,
    }, "NAME");
    const result: RecommendationLines = {};
    for (const line of lines) {
        const sources = new Map<string, { unit: Unit; ids: number[]; quantities: Map<number, Prisma.Decimal> }>();
        const ratio = line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? null : { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() };
        let priority: RMWorkOrderPriority | null = null;
        for (const allocation of line.allocations) {
            const unit = allocation.recommendation_sign_off_id ? signOffs.get(allocation.recommendation_sign_off_id) : undefined;
            if (!unit || !allocation.work_order_priority) continue;
            // One line, one Priority (BR11): a line that mixes the two (a manual add) reads as PRIORITY.
            if (priority !== "PRIORITY") priority = allocation.work_order_priority;
            const entry = sources.get(keyOf(unit)) ?? { unit, ids: [], quantities: new Map<number, Prisma.Decimal>() };
            entry.ids.push(allocation.work_order_id);
            // PU3 BR10, DRAFT only: the line-unit quantity of the allocation, from the rows already loaded (D09). A WO holds one allocation per line.
            entry.quantities.set(allocation.work_order_id, (entry.quantities.get(allocation.work_order_id) ?? new Prisma.Decimal(0)).plus(deriveActiveLineQty(allocation, ratio)));
            sources.set(keyOf(unit), entry);
        }
        if (priority === null || sources.size === 0) continue;
        result[line.slug] = {
            priority,
            source_units: [...sources.entries()].sort(([left], [right]) => left.localeCompare(right))
                .map(([, entry]) => {
                    const ids = entry.ids.sort((left, right) => left - right);
                    const base = { label: labelOf(entry.unit), work_order_ids: ids };
                    if (status !== "DRAFT") return base;
                    return { ...base, allocations: [...new Set(ids)].map((id) => ({ work_order_id: id, allocated_qty: decimalString(entry.quantities.get(id) ?? 0, 2) })) };
                }),
        };
    }
    return result;
}

const SupplierRefSchema = z.object({ slug: z.string(), name: z.string() });
// A stored price is a nonnegative decimal string; any other value makes the row fail to parse, so the read skips it.
const StoredPriceSchema = z.string().regex(/^\d+(\.\d+)?$/);
const SupplierChangeSideSchema = z.object({
    // The history row stores the currency only when the change moved it (draft-action history writer).
    header: z.object({ supplier: SupplierRefSchema, currency: z.enum(SupplierCurrency).optional() }),
    lines: z.record(z.string(), z.object({ unit_price: StoredPriceSchema }).nullable()).optional(),
    moved_lines: z.array(z.object({ line_slug: z.string(), item_name: z.string() })).optional(),
    moved_to: z.string().optional(),
    moved_from: z.string().optional(),
});

/**
 * BR21 (api.md → Response fields): the `SUPPLIER_CHANGED` rows of the PO, oldest first, from the rows the detail already loaded.
 * A row that does not parse is skipped, so the read never fails on a broken row. One account read for all actors (D09).
 */
async function readSupplierChanges(
    db: Prisma.TransactionClient,
    changes: ReadonlyArray<{ type: string; before: unknown; after: unknown; reason: string | null; created_by: string; created_at: Date }>,
    itemNameBySlug: ReadonlyMap<string, string>,
    poCurrency: Currency,
): Promise<NonNullable<ResponsePurchaseOrderDTO["supplier_changes"]>> {
    const rows = changes.filter((row) => row.type === "SUPPLIER_CHANGED");
    if (rows.length === 0) return [];
    const accounts = await db.account.findMany({
        where: { email: { in: [...new Set(rows.map((row) => row.created_by))] } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    const nameByEmail = new Map(accounts.map((account) => [account.email, account.user ? `${account.user.first_name} ${account.user.last_name ?? ""}`.trim() : null] as const));
    const result: NonNullable<ResponsePurchaseOrderDTO["supplier_changes"]> = [];
    // The history row stores the currency only when the change moved it. Walk newest to oldest from the current PO currency, so each
    // row gets the currency of its time (BR21, AC31); `unshift` keeps the oldest-first order of the answer.
    let running = poCurrency;
    for (const row of [...rows].reverse()) {
        const before = SupplierChangeSideSchema.safeParse(row.before);
        const after = SupplierChangeSideSchema.safeParse(row.after);
        if (!before.success || !after.success || row.reason === null) continue;
        const currencyAfter = after.data.header.currency ?? running;
        const currencyBefore = before.data.header.currency ?? currencyAfter;
        // A target row (moved_from) describes the moved lines: its before currency is the origin one, not the one of this draft earlier (LQ1).
        running = after.data.moved_from ? currencyAfter : currencyBefore;
        const movedNames = new Map((after.data.moved_lines ?? []).map((line) => [line.line_slug, line.item_name] as const));
        const priceBefore = before.data.lines ?? {};
        const priceAfter = after.data.lines ?? {};
        const lines = Object.keys(priceBefore).flatMap((slug) => {
            const was = priceBefore[slug];
            // A line that came in has no price before: the row has nothing to compare (BR21 shows before and after).
            if (!was) return [];
            const now = Object.hasOwn(priceAfter, slug) ? priceAfter[slug] : null;
            return [{
                line_slug: slug,
                item_name: movedNames.get(slug) ?? itemNameBySlug.get(slug) ?? slug,
                unit_price_before: Number(was.unit_price),
                unit_price_after: now ? Number(now.unit_price) : null,
            }];
        });
        result.unshift({
            created_at: row.created_at,
            actor: row.created_by,
            actor_name: nameByEmail.get(row.created_by) ?? null,
            from_supplier: before.data.header.supplier,
            to_supplier: after.data.header.supplier,
            note: row.reason,
            moved_from: after.data.moved_from ?? null,
            moved_to: after.data.moved_to ?? null,
            currency_before: currencyBefore,
            currency_after: currencyAfter,
            lines,
        });
    }
    return result;
}

/**
 * po-eta-lead-time (BR3–BR8, D09): the segment chain of each line of one PO, keyed by line id. Four grouped reads for all
 * lines: the production rows, the shipment items with their shipments, and the two supplier histories.
 */
async function arrivalSegmentsByLine(
    db: Prisma.TransactionClient,
    po: {
        id: string;
        supplier_id: number;
        created_at: Date;
        ordered_at: Date | null;
        items: ReadonlyArray<{ id: string; item_id: string | null }>;
        payment_terms: ReadonlyArray<{ due_date: Date }>;
    },
): Promise<Map<string, PurchaseOrderArrivalSegmentsDTO>> {
    const [productions, shipmentItems, productionHistory, shippingHistory] = await Promise.all([
        db.purchaseTrackingProduction.findMany({
            where: { po_id: po.id },
            select: { po_item_id: true, actual_start_date: true, actual_finish_date: true, production_days: true },
        }),
        db.purchaseTrackingShipmentItem.findMany({
            where: { po_id: po.id },
            select: { po_item_id: true, shipment: { select: { shipped_on: true, eta_date: true, arrived_on: true } } },
        }),
        productionHistoryDaysByItem(db, po.supplier_id, [...new Set(po.items.flatMap((item) => (item.item_id === null ? [] : [item.item_id])))]),
        shippingHistoryDaysBySupplier(db, po.supplier_id),
    ]);
    const productionByLineId = new Map(productions.map((row) => [row.po_item_id, row]));
    const shipmentsByLineId = new Map<string, Array<(typeof shipmentItems)[number]["shipment"]>>();
    for (const row of shipmentItems) {
        const shipments = shipmentsByLineId.get(row.po_item_id);
        if (shipments) shipments.push(row.shipment);
        else shipmentsByLineId.set(row.po_item_id, [row.shipment]);
    }
    // `payment_terms` is in `sort_order`: the first one is the first term (BR4).
    const firstDueDate = po.payment_terms[0]?.due_date ?? null;
    return new Map(po.items.map((item) => [item.id, arrivalSegmentsOf({
        created_at: po.created_at,
        ordered_at: po.ordered_at,
        first_due_date: firstDueDate,
        production: productionByLineId.get(item.id) ?? null,
        shipments: shipmentsByLineId.get(item.id) ?? [],
        production_history_days: item.item_id === null ? null : productionHistory.get(item.item_id) ?? null,
        shipping_history_days: shippingHistory,
    })]));
}

export async function resolveDetail(
    slug: string,
    actor: RequestUser,
    enforceRead = true,
    // A transaction client reads the uncommitted state (the decision replay stores it, data.md).
    db: Prisma.TransactionClient = prisma,
    // po-eta-lead-time (api.md): only `GET /:slug` adds the lead time segments; action responses and replay snapshots do not.
    withArrivalSegments = false,
): Promise<ResponsePurchaseOrderDTO> {
    const po = await db.purchaseOrder.findUnique({
        where: { slug },
        include: {
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true, currency: true } },
            // type, stock_role, and deleted_at feed the read-only completeness gate.
            destination_warehouse: { select: { slug: true, name: true } },
            items: {
                include: {
                    // S4-1 (BR18): the item and the line unit of an item line; null on an old row (BR3 refuses it below).
                    item: { select: { id: true, sku: true, name: true, type: true, deleted_at: true, unit: { select: { id: true, name: true } } } },
                    unit: { select: { id: true, name: true } },
                    allocations: {
                        orderBy: ALLOCATION_STABLE_ORDER,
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
                            // Count adjustments only: a REJECT_REPLACE correction is not a count (receipt flow BR6).
                            quantity_corrections: { where: { source_kind: "COUNT" }, select: { delta_qty: true } },
                            // BR3 above leaves only item lines here; the item identity comes from the line snapshot (BR29, AC35).
                            po_item: {
                                select: {
                                    slug: true,
                                    item: { select: { id: true, sku: true, name: true, type: true, unit: { select: { id: true, name: true } } } },
                                    unit: { select: { id: true, name: true } },
                                    item_unit_ratio_n: true,
                                    item_unit_ratio_d: true,
                                    rm_code_snapshot: true,
                                    rm_name_snapshot: true,
                                    rm_uom_snapshot: true,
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
                include: { corrections: { orderBy: { created_at: "asc" as const } } },
            },
            charges: { orderBy: { sort_order: "asc" as const }, include: { category: { select: { slug: true, name: true } } } },
            payment_terms: { orderBy: { sort_order: "asc" as const } },
            // The ledger rides with the PO in one query: the pinned term of a LEGACY row is a relation, not a lookup per row (D09).
            payments: { orderBy: [{ paid_on: "desc" as const }, { created_at: "desc" as const }], include: { legacy_term: { select: { sort_order: true } } } },
        },
    });
    // BR3 (AC4): an old PO with an `rm_id` line is not found, like a PO that does not exist.
    if (!po || po.items.some((item) => item.item_id === null)) throw new NotFoundError("Purchase Order tidak ditemukan");
    if (enforceRead) assertPurchaseOrderPermission(actor, po.supplier, "read");

    const itemSuppliers = await db.itemSupplier.findMany({
        where: {
            supplier_id: po.supplier_id,
            item_id: { in: po.items.flatMap((item) => (item.item_id === null ? [] : [item.item_id])) },
        },
        select: { item_id: true, lead_time: true },
    });
    const leadTimeByItemId = new Map<string, number | null>(itemSuppliers.map((row) => [row.item_id, row.lead_time] as const));
    const exchangeRate = new Prisma.Decimal(po.exchange_rate);
    // BR24: the item lines with a shipment or a receipt (the amend cannot change their unit).
    const unitLockedLineIds = await findUnitLockedLineIds(db, po.items.map((item) => item.id));
    // item_extras.wo_open_qty: one batched reserved query per detail, other POs only (D09, api.md).
    const allocationRows = po.items.flatMap((item) => item.allocations.map((allocation) => ({ po_item_id: item.id, work_order_id: allocation.work_order_id })));
    const workOrderRows = po.items.flatMap((item) => item.allocations.map((allocation) => allocation.work_order));
    const reserved = await fetchReservedByWorkOrder(db, allocationRows.map((row) => row.work_order_id), po.id);
    const woOpenQty = woOpenQtyByItem(allocationRows, workOrderRows, reserved);
    const coverageRows = await loadSupplierCoverage(db, [po.id]);
    const coverageByItemId = new Map(coverageRows.map((row) => [row.po_item_id, row]));
    const segmentsByLineId = withArrivalSegments ? await arrivalSegmentsByLine(db, po) : null;
    const detailItems: PurchaseOrderItemPayload[] = po.items.map((item) => {
        const coverage = coverageByItemId.get(item.id);
        // supplier_received = net receipts + net count corrections; missing keeps the legacy settled meaning.
        const netReceivedQty = coverage?.supplier_received_qty ?? new Prisma.Decimal(0);
        const missingQty = coverage?.legacy_missing_qty ?? new Prisma.Decimal(0);
        const orderedQty = item.ordered_qty;
        // Rows written by the previous API during rollout have null snapshots.
        const fallback = lineSnapshot(orderedQty, item.unit_price, exchangeRate);
        const openQty = coverage?.open_qty ?? orderedQty.minus(item.cancelled_qty);
        // An item line sends the item fields and no RM field (BR18, N8). BR3 above leaves no old row (N11 (3)).
        if (item.item === null || item.unit === null || item.item_unit_ratio_n === null || item.item_unit_ratio_d === null) {
            throw new Error("PO line has no item identity");
        }
        // The SKU and the name come from the line snapshot, so a later rename shows the old name (AC24).
        const identity = lineItemIdentity(
            { ...item.item, sku: item.rm_code_snapshot ?? item.item.sku, name: item.rm_name_snapshot },
            { id: item.unit.id, name: item.rm_uom_snapshot ?? item.unit.name },
            { n: item.item_unit_ratio_n.toFixed(), d: item.item_unit_ratio_d.toFixed() },
            orderedQty,
        );
        return {
            slug: item.slug,
            ...identity,
            unit_locked: unitLockedLineIds.has(item.id),
            ordered_qty: orderedQty,
            cancelled_qty: item.cancelled_qty,
            manual_qty: item.manual_qty,
            unit_price: item.unit_price,
            unit_price_idr: item.unit_price_idr ?? fallback.unit_price_idr,
            expected_delivery_date: item.expected_delivery_date,
            lead_time: leadTimeByItemId.get(item.item.id) ?? null,
            ...(segmentsByLineId === null ? {} : {
                lead_time_days: leadTimeByItemId.get(item.item.id) ?? null,
                arrival_segments: segmentsByLineId.get(item.id),
            }),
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
            const items: ReceiptItemPayload[] = receipt.items.map((item) => {
                const line = item.po_item;
                if (line.item === null || line.unit === null || line.item_unit_ratio_n === null || line.item_unit_ratio_d === null) {
                    throw new Error("Receipt line has no item identity");
                }
                // The same snapshot rule as the PO line (AC24): a later rename keeps the receipt row on the old SKU and name.
                const identity = lineItemIdentity(
                    { ...line.item, sku: line.rm_code_snapshot ?? line.item.sku, name: line.rm_name_snapshot },
                    { id: line.unit.id, name: line.rm_uom_snapshot ?? line.unit.name },
                    { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() },
                    item.qty,
                );
                return {
                    slug: item.slug,
                    po_item_slug: line.slug,
                    ...identity,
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
                };
            });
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
    // BR6, BR11 (T11): one read each, never per row (D09). The block reuses the PATCH rule, so the
    // detail note and the amend answer cannot drift. Retired numbers keep their retirement order.
    const [numberChangeBlock, retiredNumbers] = await Promise.all([
        findNumberChangeBlock(db, po),
        db.purchaseOrderNumber.findMany({
            where: { po_id: po.id, current_po_id: null },
            orderBy: [{ retired_at: "asc" }, { po_number: "asc" }],
            select: { po_number: true },
        }),
    ]);
    // The gate function read-only, without locks, for DRAFT and PENDING_APPROVAL (flow.md); submit decides.
    const completenessInput = po.status === "DRAFT" || po.status === "PENDING_APPROVAL"
        ? await readCompletenessInput(db, po, po.items, {
            activeRmIds: new Set(po.items.flatMap((item) => (item.item !== null && item.item.deleted_at === null ? [item.item.id] : []))),
            woOpenQty,
        })
        : null;
    const completenessMissing = completenessInput === null ? null : findMissingFields(completenessInput);
    const destinationWarehouse = po.destination_warehouse === null ? null : { slug: po.destination_warehouse.slug, name: po.destination_warehouse.name };
    // BR3, BR4, BR6, BR19: from the lines already loaded, no extra query (D09). The stored allocation never changes.
    const lineDetails = Object.fromEntries(po.items.map((item) => {
        const hasAllocation = item.allocations.length > 0;
        const allocated = item.allocations.reduce((sum, allocation) => sum.plus(allocation.allocated_qty).minus(allocation.cancelled_qty), new Prisma.Decimal(0));
        return [item.slug, {
            priority: linePriority({ manual_priority: item.manual_priority, allocations: item.allocations }),
            priority_origin: hasAllocation ? "WORK_ORDER" as const : "MANUAL" as const,
            allocated_qty: hasAllocation ? toNumber(allocated) : null,
            above_allocation: hasAllocation && item.manual_qty.gt(0),
        }];
    }));
    const transactionControl = await readTransactionControl(db, po, actor);
    const payload: PurchaseOrderDetailPayload = {
        ...transactionControl,
        po: { ...po, destination_warehouse: destinationWarehouse },
        supplier: po.supplier,
        items: detailItems,
        receipts: receiptSummaries,
        qc: summarizeSupplierCoverage(coverageRows),
        item_quantities: Object.fromEntries(po.items.map((item) => [item.slug, toItemQuantities(coverageByItemId.get(item.id))])),
        // D9 (BR5, BR13, BR14): from the rows already loaded, no extra query (D04). BR3 above leaves item lines only.
        cancel_capacity: Object.fromEntries(po.items.map((item) => {
            const ratio = item.item_unit_ratio_n === null || item.item_unit_ratio_d === null ? null : { n: item.item_unit_ratio_n.toFixed(), d: item.item_unit_ratio_d.toFixed() };
            return [item.slug, {
                room_qty: toNumber(lineCancelRoomQty(coverageByItemId.get(item.id), item)),
                allocations: Object.fromEntries(item.allocations.map((allocation) => [String(allocation.work_order_id), toNumber(deriveActiveLineQty(allocation, ratio))])),
            }];
        })),
        reject_followups: await loadRejectFollowups(db, po, actor),
        // S12e BR22: an old AMENDED entry reads the SKU and unit snapshots of this PO's own lines (AB7).
        timeline: mapPurchaseOrderTimeline(
            po.changes,
            new Map(detailItems.map((line) => [line.slug, { sku: line.item.sku, unit_name: line.unit.name }])),
            await loadSignedDocumentNames(db, po.id),
        ),
        timeline_legacy_skipped: hasSkippedPurchaseOrderTimeline(po.changes),
        charges: po.charges,
        payment_terms: po.payment_terms.map((term) => ({
            ...term,
            documents: documents.filter((document) => document.term_slug === term.slug),
        })),
        payments: po.payments,
        approvals: po.approvals,
        completeness_missing: completenessMissing,
        priority_summary: prioritySummary(Object.values(lineDetails).map((line) => line.priority)),
        // BR10, BR11: a DRAFT has its submit causes, a PENDING_APPROVAL only IN_APPROVAL, every other status none.
        blockers: deriveBlockers(po.status, completenessMissing ?? [], completenessInput?.revisionUnits),
        line_details: lineDetails,
        amend_choice_changes: mapAmendChoiceChanges(po.changes),
        recommendation_lines: await recommendationLinesOf(db, po.items, po.status),
        supplier_changes: await readSupplierChanges(db, po.changes, new Map(detailItems.map((line) => [line.slug, line.item.name] as const)), po.currency),
        number_change_block: numberChangeBlock,
        po_date_rule: purchaseOrderDateRule(po.items.flatMap((item) => item.allocations.map((allocation) => workOrderMonthKey(allocation.work_order.month, allocation.work_order.year)))),
        retired_po_numbers: retiredNumbers.map((row) => row.po_number),
        // po-number-format (flow.md → Detail read): from the supplier already loaded, no extra query (D09).
        number_series: purchaseOrderNumberSeries(po.supplier),
    };
    return withSplittableQty(db, po, po.items, coverageRows, { ...mapPurchaseOrderDetail(payload), viewer_can_decide: viewerCanDecide(po, actor) });
}
const accountName = (user: { first_name: string; last_name: string | null } | null): string | null =>
    user === null ? null : `${user.first_name} ${user.last_name ?? ""}`.trim();

/** The `pending_revision` object of the detail and of an approval row (api.md → Response fields). */
const pendingRevisionSummary = (
    pending: Pick<PendingRevisionRow, "slug" | "type" | "reason" | "requested_by" | "requested_at" | "viewer_can_decide" | "viewer_can_withdraw">,
    nameByEmail: ReadonlyMap<string, string | null>,
) => ({
    slug: pending.slug,
    type: pending.type,
    reason: pending.reason,
    requested_by: pending.requested_by,
    requested_by_name: nameByEmail.get(pending.requested_by) ?? null,
    requested_at: pending.requested_at,
    viewer_can_decide: pending.viewer_can_decide,
    viewer_can_withdraw: pending.viewer_can_withdraw,
});
/**
 * transaction-control BR4, BR19, BR21, BR26 (api.md → Response fields): the revision number, the active signed document, the
 * waiting revision with its viewer flags, and the split family. A fixed number of reads, whatever the row counts (D09):
 * the active document, the waiting row (one query), the family (two), and one account read for both names. The file key
 * and the hash never leave (H04).
 */
async function readTransactionControl(
    db: Prisma.TransactionClient,
    po: { id: string; revision_no: number; created_by: string; supplier: Parameters<typeof assertPurchaseOrderPermission>[1] },
    actor: RequestUser,
): Promise<Pick<PurchaseOrderDetailPayload, "revision_no" | "signed_document" | "pending_revision" | "split">> {
    const [documentRow, pendingRow, family] = await Promise.all([
        db.purchaseOrderSignedDocument.findFirst({
            where: { po_id: po.id, is_active: true },
            select: { slug: true, revision_no: true, original_name: true, mime_type: true, size_bytes: true, uploaded_by: true, uploaded_at: true },
        }),
        // The supplier is already loaded, so the flags need no join (T11 revisionViewerFlags).
        db.purchaseOrderRevision.findFirst({
            where: { po_id: po.id, status: "PENDING" },
            select: { slug: true, type: true, reason: true, requested_by: true, requested_at: true },
        }),
        readSplitFamily(db, po.id),
    ]);
    const pending = pendingRow === null ? null : {
        ...pendingRow,
        ...revisionViewerFlags(actor, {
            type: pendingRow.type,
            requested_by: pendingRow.requested_by,
            po_created_by: po.created_by,
            supplier_source: po.supplier.source,
            supplier_is_fragrance: po.supplier.is_fragrance,
        }),
    };
    const emails = [...new Set([documentRow?.uploaded_by, pending?.requested_by].flatMap((email) => (email === undefined ? [] : [email])))];
    const accounts = emails.length === 0
        ? []
        : await db.account.findMany({ where: { email: { in: emails } }, select: { email: true, user: { select: { first_name: true, last_name: true } } } });
    const nameByEmail = new Map(accounts.map((account) => [account.email, accountName(account.user)] as const));
    const mimeType = documentRow === null ? undefined : PURCHASE_SIGNED_DOCUMENT_MIME_TYPES.find((known) => known === documentRow.mime_type);
    return {
        revision_no: po.revision_no,
        signed_document: documentRow === null || mimeType === undefined ? null : {
            slug: documentRow.slug,
            revision_no: documentRow.revision_no,
            original_name: documentRow.original_name,
            mime_type: mimeType,
            size_bytes: documentRow.size_bytes,
            uploaded_by: documentRow.uploaded_by,
            uploaded_by_name: nameByEmail.get(documentRow.uploaded_by) ?? null,
            uploaded_at: documentRow.uploaded_at,
        },
        pending_revision: pending === null ? null : pendingRevisionSummary(pending, nameByEmail),
        split: family === null ? null : { base_number: family.base_number, suffix: family.suffix, family: family.family.flatMap((member) => {
            const status = PurchaseOrderStatus.find((known) => known === member.status);
            return status === undefined ? [] : [{ slug: member.slug, po_number: member.po_number, status }];
        }) },
    };
}
// F1 (BR11) display flag only, from unlocked reads; the decision endpoints stay the authority.
function viewerCanDecide(
    po: { status: string; created_by: string; supplier: Parameters<typeof assertPurchaseOrderPermission>[1]; approvals: Array<{ decision: string; submitted_by: string; submission_no: number }> },
    actor: RequestUser,
): boolean {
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
    return true;
}
export const detail = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> =>
    resolveDetail(slug, actor, true, prisma, true);
// The answer of an action that reads with the permission check: no lead time segments (po-eta-lead-time, api.md).
const detailOfAction = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> =>
    resolveDetail(slug, actor);
// Internal use only: fetches PO detail for a write-flow caller that already validated
// a stronger permission (write/order/delete) on this supplier — skips the redundant read check.
export const detailForWrite = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> =>
    resolveDetail(slug, actor, false);
type PurchaseOrderListFilters = Pick<
    QueryPurchaseOrderDTO,
    "status" | "scope" | "tab" | "supplier_slug" | "item_id" | "po_month" | "po_year" | "payment_status"
>;
/** BR3: a PO with an old `rm_id` line never shows, counts, or changes on `staging` until S12. */
const noOldLines: Prisma.PurchaseOrderWhereInput = { items: { none: { item_id: null } } };
const DRAFT_LIST_STATUSES: PurchaseOrderStatus[] = ["DRAFT", "PENDING_APPROVAL"];
const OPEN_LIST_STATUSES: PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];
/**
 * One status rule for the Prisma and the SQL list paths (N3). An exact status wins. The scopes
 * `open` and `all` are opt-in; an omitted or `lifecycle` scope keeps the legacy result.
 */
const TAB_STATUSES: Record<PurchaseOrderListTabDTO, PurchaseOrderStatus[]> = {
    draft: ["DRAFT"],
    revision: ["DRAFT"],
    waiting_approval: ["PENDING_APPROVAL"],
    ordered: ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"],
    cancelled: ["CANCELLED"],
};
type ListStatusQuery = Pick<PurchaseOrderListFilters, "status" | "scope" | "tab">;
const listStatusFilter = (query: ListStatusQuery): Prisma.PurchaseOrderWhereInput["status"] => {
    // BR2: a tab decides the statuses; the schema allows `status` only inside the ordered tab, so it narrows that tab.
    if (query.tab !== undefined) return query.status ?? { in: TAB_STATUSES[query.tab] };
    if (query.status !== undefined) return query.status;
    switch (query.scope) {
        case "draft": return { in: DRAFT_LIST_STATUSES };
        case "open": return { in: OPEN_LIST_STATUSES };
        case "all": return undefined;
        default: return { notIn: DRAFT_LIST_STATUSES };
    }
};
/** The decision of the latest approval row of the PO `po` (the SQL form of BR2: a draft is in "Revision" while it is CORRECTION_REQUESTED). */
const LATEST_DECISION_SQL = Prisma.sql`(SELECT approval.decision::text FROM purchase_approvals approval WHERE approval.purchase_order_id = po.id ORDER BY approval.submission_no DESC LIMIT 1)`;
const listStatusSql = (query: ListStatusQuery): Prisma.Sql => {
    const statusList = (statuses: readonly PurchaseOrderStatus[]) => Prisma.join(statuses.map((status) => Prisma.sql`${status}::"PurchaseOrderStatus"`));
    if (query.tab !== undefined) {
        const status = query.status === undefined ? Prisma.sql`po.status IN (${statusList(TAB_STATUSES[query.tab])})` : Prisma.sql`po.status = ${query.status}::"PurchaseOrderStatus"`;
        if (query.tab === "revision") return Prisma.sql`(${status} AND ${LATEST_DECISION_SQL} = 'CORRECTION_REQUESTED')`;
        if (query.tab === "draft") return Prisma.sql`(${status} AND COALESCE(${LATEST_DECISION_SQL}, '') <> 'CORRECTION_REQUESTED')`;
        return status;
    }
    if (query.status !== undefined) return Prisma.sql`po.status = ${query.status}::"PurchaseOrderStatus"`;
    switch (query.scope) {
        case "draft": return Prisma.sql`po.status IN (${statusList(DRAFT_LIST_STATUSES)})`;
        case "open": return Prisma.sql`po.status IN (${statusList(OPEN_LIST_STATUSES)})`;
        case "all": return Prisma.sql`TRUE`;
        default: return Prisma.sql`po.status NOT IN (${statusList(DRAFT_LIST_STATUSES)})`;
    }
};
/** PO-level filters shared by the PO list and the per-item line list. */
function buildPurchaseOrderListWhere(
    query: PurchaseOrderListFilters,
    categories: readonly PurchaseOrderCategoryDTO[],
    options: { includeItemFilter: boolean; revisionDraftIds?: readonly string[] } = { includeItemFilter: true },
): Prisma.PurchaseOrderWhereInput {
    const poMonth = query.po_month !== undefined ? Number(query.po_month) : undefined;
    const poYear = query.po_year !== undefined ? Number(query.po_year) : undefined;
    const categoryWhere = supplierCategoryWhere(categories);
    const statusFilter = listStatusFilter(query);
    return {
        ...(statusFilter === undefined ? {} : { status: statusFilter }),
        ...(query.supplier_slug
            ? { supplier: { is: { AND: [{ slug: query.supplier_slug }, categoryWhere] } } }
            : { supplier: { is: categoryWhere } }),
        AND: [
            noOldLines,
            ...(options.includeItemFilter && query.item_id ? [{ items: { some: { item_id: query.item_id } } }] : []),
            // BR2: the tab "Revision" is the drafts whose latest decision is CORRECTION_REQUESTED; the tab "Draft" is the others.
            ...(options.revisionDraftIds === undefined ? [] : [{ id: query.tab === "revision" ? { in: [...options.revisionDraftIds] } : { notIn: [...options.revisionDraftIds] } }]),
        ],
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
/**
 * BR14: the smallest `SupplierMaterial.lead_time` per PO of the page. One grouped query over the page PO ids, joined on the
 * PO supplier and the item RM; a lead time below 1 day is ignored (D09, N4).
 */
const loadSmallestLeadTimeByPo = async (poIds: readonly string[]): Promise<Map<string, number>> => {
    if (poIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<Array<{ po_id: string; lead_time: number }>>(Prisma.sql`
        SELECT item.po_id AS po_id, MIN(material.lead_time)::int AS lead_time
        FROM purchase_order_items item
        JOIN purchase_orders po ON po.id = item.po_id
        JOIN item_suppliers material ON material.supplier_id = po.supplier_id AND material.item_id = item.item_id
        WHERE item.po_id IN (${Prisma.join(poIds)}) AND material.lead_time >= 1
        GROUP BY item.po_id
    `);
    return new Map(rows.map((row) => [row.po_id, row.lead_time]));
};
/** The ids of the drafts whose latest approval decision is CORRECTION_REQUESTED: one query, bounded by the draft count (BR2, D09). */
const loadRevisionDraftIds = async (): Promise<string[]> => {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT po.id FROM purchase_orders po WHERE po.status = 'DRAFT' AND ${LATEST_DECISION_SQL} = 'CORRECTION_REQUESTED'
    `);
    return rows.map((row) => row.id);
};
/**
 * BR10: the count of submit blockers of each DRAFT row of a list page. The gate input of every PO is read with `in` lists, five
 * queries and one raw reserved read for the whole page, never per row (D09, N6). It reads what `readCompletenessInput` reads.
 */
export const loadDraftBlockerCounts = async (db: Prisma.TransactionClient, draftIds: readonly string[]): Promise<Map<string, number>> => {
    if (draftIds.length === 0) return new Map();
    const pos = await db.purchaseOrder.findMany({
        where: { id: { in: [...draftIds] } },
        select: {
            id: true, supplier_id: true, currency: true, exchange_rate: true, expected_delivery_date: true, supplier_payable_amount: true,
            no_additional_charges: true, vat_exempt: true,
            supplier: { select: { deleted_at: true } },
            charges: { select: { treatment: true } },
            payment_terms: { select: { amount: true } },
            items: {
                select: {
                    id: true, slug: true, item_id: true, unit_id: true, ordered_qty: true, unit_price: true, manual_qty: true, manual_reason: true, override_reason: true,
                    item: { select: { unit_id: true, deleted_at: true } },
                    allocations: { select: { work_order_id: true, allocated_qty: true, cancelled_qty: true, work_order: { select: { id: true, quantity: true } } } },
                },
            },
        },
    });
    const lines = pos.flatMap((po) => po.items);
    const supplierIds = [...new Set(pos.map((po) => po.supplier_id))];
    const itemIds = [...new Set(lines.flatMap((line) => (line.item_id === null ? [] : [line.item_id])))];
    const [itemSuppliers, reservedAll] = await Promise.all([
        itemIds.length === 0 ? [] : db.itemSupplier.findMany({
            where: { supplier_id: { in: supplierIds }, item_id: { in: itemIds } },
            select: { supplier_id: true, item_id: true, unit_price: true, currency: true },
        }),
        fetchReservedByWorkOrder(db,lines.flatMap((line) => line.allocations.map((allocation) => allocation.work_order_id))),
    ]);
    const priceBySupplierItem = new Map(itemSuppliers.map((row) => [`${row.supplier_id}:${row.item_id}`, row] as const));
    return new Map(pos.map((po) => {
        // The reserved total counts this PO too; the open WO quantity takes other POs only (woOpenQtyByItem).
        const ownByWo = new Map<number, Prisma.Decimal>();
        for (const allocation of po.items.flatMap((line) => line.allocations)) {
            ownByWo.set(allocation.work_order_id, (ownByWo.get(allocation.work_order_id) ?? new Prisma.Decimal(0)).plus(allocation.allocated_qty).minus(allocation.cancelled_qty));
        }
        const reservedByOthers = new Map([...ownByWo].map(([woId, own]) => [woId, (reservedAll.get(woId) ?? new Prisma.Decimal(0)).minus(own)] as const));
        const woOpenQty = woOpenQtyByItem(
            po.items.flatMap((line) => line.allocations.map((allocation) => ({ po_item_id: line.id, work_order_id: allocation.work_order_id }))),
            po.items.flatMap((line) => line.allocations.map((allocation) => allocation.work_order)),
            reservedByOthers,
        );
        const input: CompletenessInput = {
            supplierActive: po.supplier.deleted_at === null,
            expectedDeliveryDate: po.expected_delivery_date,
            exchangeRate: po.exchange_rate,
            supplierPayable: po.supplier_payable_amount,
            termAmounts: po.payment_terms.map((term) => term.amount),
            chargeTreatments: po.charges.map((charge) => charge.treatment),
            noAdditionalCharges: po.no_additional_charges,
            vatExempt: po.vat_exempt,
            items: [...po.items].sort((a, b) => (a.id < b.id ? -1 : 1)).map((line) => {
                const price = line.item_id === null ? undefined : priceBySupplierItem.get(`${po.supplier_id}:${line.item_id}`);
                return {
                    slug: line.slug, rmActive: line.item !== null && line.item.deleted_at === null, orderedQty: line.ordered_qty, unitPrice: line.unit_price,
                    // BR12: a master price counts only in the item unit and in the PO currency.
                    masterPrice: price !== undefined && price.currency === po.currency && line.unit_id === line.item?.unit_id ? price.unit_price : undefined,
                    overrideReason: line.override_reason, manualReason: line.manual_reason, manualQty: line.manual_qty, woOpenQty: woOpenQty.get(line.id) ?? null,
                };
            }),
        };
        return [po.id, deriveBlockers("DRAFT", findMissingFields(input)).length] as const;
    }));
};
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
    const revisionDraftIds = query.tab === "draft" || query.tab === "revision" ? await loadRevisionDraftIds() : undefined;
    const where = buildPurchaseOrderListWhere(query, categories, { includeItemFilter: true, revisionDraftIds });

    const sortBy = query.sort_by ?? "created_at";
    const sortOrder = query.sort_order ?? "desc";
    const orderBy: Prisma.PurchaseOrderOrderByWithRelationInput[] = [
        sortBy === "po_date"
            ? { po_date: sortOrder }
            : sortBy === "po_number"
              ? { po_number_sort: { sort: sortOrder, nulls: "last" } }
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
            : sortBy === "po_number" ? Prisma.sql`po_number_sort`
            : sortBy === "total_amount" ? Prisma.sql`total_amount` : Prisma.sql`created_at`;
        const direction = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        const nullsLast = sortBy === "po_number" ? Prisma.sql` NULLS LAST` : Prisma.empty;
        const statusSql = listStatusSql(query);
        // matched_suppliers holds the name match inside the category scope. The LATERAL probe (OFFSET 0 keeps it from
        // being pulled up) reads purchase_orders through the supplier_id index once per matched supplier. A plain IN or
        // join, or a supplier branch inside the id union, made the planner seq scan purchase_orders (T1 Record).
        searchPage = await prisma.$queryRaw<{ id: string | null; total: bigint }[]>(Prisma.sql`
            WITH matched_suppliers AS MATERIALIZED (
                SELECT supplier.id FROM suppliers supplier
                WHERE supplier.name ILIKE ${pattern} AND (${categorySql})
            ), matched_ids AS (
                SELECT id FROM purchase_orders WHERE po_number ILIKE ${pattern}
                UNION SELECT id FROM purchase_orders WHERE slug ILIKE ${pattern}
                UNION SELECT po_id FROM purchase_order_items WHERE rm_code_snapshot ILIKE ${pattern}
                UNION SELECT po_id FROM purchase_order_items WHERE rm_name_snapshot ILIKE ${pattern}
            ), text_po AS (
                SELECT po.* FROM matched_ids matched JOIN purchase_orders po ON po.id = matched.id
            ), supplier_po AS (
                SELECT po.* FROM matched_suppliers ms
                CROSS JOIN LATERAL (SELECT * FROM purchase_orders WHERE supplier_id = ms.id OFFSET 0) po
                WHERE NOT EXISTS (SELECT 1 FROM text_po WHERE text_po.id = po.id)
            ), filtered AS (
                SELECT po.id, po.po_date, po.po_number, po.po_number_sort, po.total_amount, po.created_at
                FROM (SELECT * FROM text_po UNION ALL SELECT * FROM supplier_po) po
                JOIN suppliers supplier ON supplier.id = po.supplier_id
                WHERE (${categorySql})
                  AND ${statusSql}
                  ${query.supplier_slug ? Prisma.sql`AND supplier.slug = ${query.supplier_slug}` : Prisma.empty}
                  AND NOT EXISTS (SELECT 1 FROM purchase_order_items old_line WHERE old_line.po_id = po.id AND old_line.item_id IS NULL)
                  ${query.item_id ? Prisma.sql`AND EXISTS (
                      SELECT 1 FROM purchase_order_items item WHERE item.po_id = po.id AND item.item_id = ${query.item_id}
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
                    // BR4: the Priority of each line is a read of these two columns (linePriority).
                    select: { id: true, rm_name_snapshot: true, manual_priority: true, allocations: { select: { work_order_priority: true } } },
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
    const leadTimeByPoId = await loadSmallestLeadTimeByPo(rows.map((row) => row.id));
    const blockerCounts = await loadDraftBlockerCounts(prisma, rows.flatMap((row) => (row.status === "DRAFT" ? [row.id] : [])));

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
            // BR14: PO date + the smallest supplier lead time of the items; null without a lead time of 1 day or more.
            estimated_completion_date: leadTimeByPoId.has(row.id) ? addDays(row.po_date, leadTimeByPoId.get(row.id)!) : null,
            priority_summary: prioritySummary(row.items.map((line) => linePriority({ manual_priority: line.manual_priority, allocations: line.allocations }))),
            // BR10: an integer on a DRAFT row, null for every other status.
            blocker_count: row.status === "DRAFT" ? (blockerCounts.get(row.id) ?? 0) : null,
            single_item_name: row.items.length === 1 ? row.items[0]?.rm_name_snapshot : undefined,
        });
    });

    return { items, total, page, take: limit, query };
};
/**
 * Lifecycle per-item list. PO-level filters come from the shared list builder;
 * item_id and search filter individual lines. One extra row on each side of the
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
        po: buildPurchaseOrderListWhere(query, categories, { includeItemFilter: false }),
        // BR3: an item line only; the item filter narrows the lines, not only the POs.
        item_id: query.item_id ?? { not: null },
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
              ? { po: { po_number_sort: { sort: sortOrder, nulls: "last" } } }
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
                item: { select: { id: true, sku: true, type: true, unit: { select: { id: true, name: true } } } },
                unit: { select: { id: true, name: true } },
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
        prisma.itemSupplier.findMany({
            where: {
                supplier_id: { in: [...new Set(rows.map((row) => row.po.supplier_id))] },
                item_id: { in: [...new Set(rows.flatMap((row) => (row.item_id === null ? [] : [row.item_id])))] },
            },
            select: { supplier_id: true, item_id: true, lead_time: true },
        }),
    ]);
    const coverageByItemId = new Map(coverageRows.map((row) => [row.po_item_id, row]));
    const leadTimeByPair = new Map(
        supplierMaterials.map((material) => [`${material.supplier_id}:${material.item_id}`, material.lead_time]),
    );
    const zero = new Prisma.Decimal(0);

    const items = rows.map((row, index): ResponsePurchaseOrderLineDTO => {
        const coverage = coverageByItemId.get(row.id);
        const netReceivedQty = coverage?.supplier_received_qty ?? zero;
        const missingQty = coverage?.legacy_missing_qty ?? zero;
        const openQty = coverage?.open_qty ?? Prisma.Decimal.max(row.ordered_qty.minus(row.cancelled_qty), zero);
        // Rows written by the previous API during rollout have null snapshots.
        const fallback = lineSnapshot(row.ordered_qty, row.unit_price, new Prisma.Decimal(row.po.exchange_rate));
        const leadTime = leadTimeByPair.get(`${row.po.supplier_id}:${row.item_id}`) ?? null;
        // BR3 keeps the where on `item_id`; the ratio columns and the unit are set together with it (BR6, BR8).
        if (row.item === null || row.unit === null || row.item_unit_ratio_n === null || row.item_unit_ratio_d === null) {
            throw new Error(`PO line ${row.slug} has no item identity`);
        }
        const identity = lineItemIdentity(
            // The SKU and the name come from the line snapshot (AC24).
            { id: row.item.id, type: row.item.type, unit: row.item.unit, sku: row.rm_code_snapshot ?? row.item.sku, name: row.rm_name_snapshot },
            { id: row.unit.id, name: row.rm_uom_snapshot ?? row.unit.name },
            { n: row.item_unit_ratio_n.toFixed(), d: row.item_unit_ratio_d.toFixed() },
            row.ordered_qty,
        );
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
                ...identity,
                item_unit_qty: toNumber(identity.item_unit_qty),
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
/** Code constants only: the category filters of the worklist read (`Prisma.raw` never takes client text). */
const APPROVAL_CATEGORY_SQL: Record<PurchaseOrderCategoryDTO, Prisma.Sql> = {
    FRAGRANCE: Prisma.sql`s.is_fragrance = true`,
    IMPORT: Prisma.sql`(s.is_fragrance = false AND s.source = 'IMPORT')`,
    LOCAL: Prisma.sql`(s.is_fragrance = false AND s.source = 'LOCAL')`,
};
const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * S22, D10: one set-based read of the worklist. It unions the two sources (a new PO waits since its update, a revision since its
 * request) under the same filters, orders by the chosen key then id, and cuts the page with LIMIT and OFFSET in the database.
 * `total` counts the same set; a page beyond the end still returns it (one row with a null id).
 */
async function readApprovalPageIds(
    query: QueryPurchaseOrderApprovalDTO,
    actor: RequestUser,
    categories: readonly PurchaseOrderCategoryDTO[],
    skip: number,
    limit: number,
): Promise<{ ids: string[]; total: number }> {
    const search = query.search?.trim();
    const actorEmail = actor.email;
    // F1 (BR11): a new PO of the approvable categories, except the viewer's own (SoD).
    const newPo = Prisma.sql`(po.status = 'PENDING_APPROVAL'
        AND LOWER(po.created_by) IS DISTINCT FROM LOWER(${actorEmail})
        AND NOT EXISTS (SELECT 1 FROM "purchase_approvals" a WHERE a.purchase_order_id = po.id AND a.decision = 'PENDING' AND LOWER(a.submitted_by) = LOWER(${actorEmail})))`;
    // BR21, BR23, BR25: an Ordered or partly received PO with a waiting revision. A SoD row stays; its flag is false.
    const revisionType = query.kind === undefined || query.kind === "NEW_PO" ? undefined : REVISION_TYPE_BY_KIND[query.kind];
    const revision = Prisma.sql`(po.status IN ('ORDERED', 'PARTIALLY_RECEIVED') AND r.id IS NOT NULL
        ${revisionType === undefined ? Prisma.empty : Prisma.sql`AND r.type = ${revisionType}::"PurchaseOrderRevisionType"`})`;
    const kindFilter = query.kind === undefined ? Prisma.sql`(${newPo} OR ${revision})` : query.kind === "NEW_PO" ? newPo : revision;
    const searchFilter = search === undefined || search === ""
        ? Prisma.empty
        : Prisma.sql`AND (po.slug ILIKE ${likePattern(search)} OR po.po_number ILIKE ${likePattern(search)} OR EXISTS (
              SELECT 1 FROM "purchase_order_items" i WHERE i.po_id = po.id AND (i.rm_code_snapshot ILIKE ${likePattern(search)} OR i.rm_name_snapshot ILIKE ${likePattern(search)})))`;
    const sortBy = query.sort_by ?? "submitted_at";
    const sortKey = sortBy === "po_date" ? Prisma.sql`po.po_date` : sortBy === "total_amount" ? Prisma.sql`po.total_amount` : Prisma.sql`COALESCE(r.requested_at, po.updated_at)`;
    const direction = (query.sort_order ?? "desc") === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await prisma.$queryRaw<Array<{ total: bigint; id: string | null }>>(Prisma.sql`
        WITH matched AS (
            SELECT po.id, ${sortKey} AS sort_key
            FROM "purchase_orders" po
            JOIN "suppliers" s ON s.id = po.supplier_id
            LEFT JOIN "purchase_order_revisions" r ON r.po_id = po.id AND r.status = 'PENDING'
            WHERE (${Prisma.join(categories.map((category) => APPROVAL_CATEGORY_SQL[category]), " OR ")})
              AND NOT EXISTS (SELECT 1 FROM "purchase_order_items" old_line WHERE old_line.po_id = po.id AND old_line.item_id IS NULL)
              AND ${kindFilter}
              ${searchFilter}
        )
        SELECT t.total, p.id
        FROM (SELECT COUNT(*) AS total FROM matched) t
        LEFT JOIN (SELECT id, sort_key FROM matched ORDER BY sort_key ${direction}, id ASC LIMIT ${limit} OFFSET ${skip}) p ON TRUE
        ORDER BY p.sort_key ${direction}, p.id ASC
    `);
    return { ids: rows.flatMap((row) => (row.id === null ? [] : [row.id])), total: Number(rows[0]?.total ?? 0) };
}
const REVISION_KIND_BY_TYPE: Record<PurchaseOrderRevisionType, PurchaseOrderApprovalKindDTO> = {
    AMEND: "REVISION",
    SPLIT: "SPLIT",
    CANCEL_REMAINDER: "CANCEL_REMAINDER",
};
const REVISION_TYPE_BY_KIND: Record<Exclude<PurchaseOrderApprovalKindDTO, "NEW_PO">, PurchaseOrderRevisionType> = {
    REVISION: "AMEND",
    SPLIT: "SPLIT",
    CANCEL_REMAINDER: "CANCEL_REMAINDER",
};
/**
 * Lists the approval inbox using the actor's approve categories (BR21, BR23, BR25): new POs that wait for approval, and
 * Ordered or partly received POs with a waiting revision. `submitted_at` is the waiting-since time: the update time of a
 * new PO, the request time of a revision.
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
    const { ids: pageIds, total } = await readApprovalPageIds(query, actor, categories, skip, limit);
    const loaded = await prisma.purchaseOrder.findMany({
        where: { id: { in: pageIds } },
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
    });
    const loadedById = new Map(loaded.map((row) => [row.id, row]));
    const rows = pageIds.flatMap((id) => loadedById.get(id) ?? []);
    // BR21: one query for the waiting rows of the page, one account read for the requester names (D09).
    const pendingByPo = await readPendingRevisions(prisma, pageIds, actor);
    const requesterEmails = [...new Set([...pendingByPo.values()].map((pending) => pending.requested_by))];
    const requesters = requesterEmails.length === 0
        ? []
        : await prisma.account.findMany({ where: { email: { in: requesterEmails } }, select: { email: true, user: { select: { first_name: true, last_name: true } } } });
    const nameByEmail = new Map(requesters.map((account) => [account.email, accountName(account.user)] as const));

    const coverageRows = await loadSupplierCoverage(prisma, rows.map((row) => row.id));
    // BR21: one query for the page (D09). `groupBy` returns one row per PO, so the read is bounded by the page size (S22).
    const changedPoIds = new Set((await prisma.purchaseOrderChange.groupBy({
        by: ["po_id"],
        where: { po_id: { in: rows.map((row) => row.id) }, type: "SUPPLIER_CHANGED" },
    })).map((change) => change.po_id));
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
        const waiting = pendingByPo.get(row.id);
        return ResponsePurchaseOrderSchema.parse({
            ...base,
            revision_no: row.revision_no,
            approval_kind: waiting === undefined ? "NEW_PO" : REVISION_KIND_BY_TYPE[waiting.type],
            pending_revision: waiting === undefined ? null : pendingRevisionSummary(waiting, nameByEmail),
            supplier_changed: changedPoIds.has(row.id),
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
export type SupplierMaterialPrice = {
    id: number;
    unitPrice: Prisma.Decimal;
};
// The reader moved to `lib/purchase-coverage` so the Recommendation read shares it (B1-R1-F2); the callers keep this path.
export { fetchReservedByWorkOrder };
/** BR1: the refusal of a line whose item is missing, in Trash, or not purchasable. The allocation gate and the line validation share it. */
const itemNotPurchasable = (index: number): ValidationError => {
    const message = "Item tidak ditemukan atau tidak dapat dibeli";
    return new ValidationError(message, [{ path: ["items", index, "item_id"], message }]);
};
/**
 * BR8: a line needs its item and unit to be stored (`purchase_order_items_owner_check`). A row without them answers 400 on that
 * row, before any lock or read. The route schema refuses it too; the service does not rely on the wire (S10).
 */
const assertDraftLineIdentity = (items: ReadonlyArray<{ item_id?: string | null; unit_id?: number | null }>): void => {
    items.forEach((item, index) => {
        const missing = typeof item.item_id !== "string" || item.item_id === "" ? "item_id" : typeof item.unit_id !== "number" ? "unit_id" : null;
        if (missing === null) return;
        const message = missing === "item_id" ? "Item wajib diisi" : "Satuan wajib diisi";
        throw new ValidationError(message, [{ path: ["items", index, missing], message }], 400);
    });
};

/**
 * BR5, BR19, AC34, AB1: a line with an allocation never takes a manual Priority. A Priority on such a line passes only when it
 * equals the read Priority (the allocation snapshot, or NON_PRIORITY without one); any other value answers 409 and the
 * transaction writes nothing. A line without an allocation takes any value.
 */
const assertWorkOrderLinePriority = (lines: ReadonlyArray<Pick<ValidatedDraftItem, "requestedPriority" | "allocations">>): void => {
    for (const line of lines) {
        if (line.allocations.length === 0 || line.requestedPriority === null) continue;
        const read = linePriority({ manual_priority: null, allocations: line.allocations.map((allocation) => ({ work_order_priority: allocation.work_order_priority ?? null })) });
        if (read !== line.requestedPriority) {
            throw new ConflictError("Prioritas baris Work Order tidak dapat diubah", PURCHASE_ORDER_DRAFT_ERROR_CODE.PO_LINE_PRIORITY_LOCKED);
        }
    }
};

/**
 * BR19: writes `manual_priority` of the lines of one draft: one `updateMany` per value, keyed by the line identity (item and
 * unit are unique in a PO, BR7). A line with an allocation has `manualPriority` null and is not touched.
 */
const writeManualPriorities = async (tx: Prisma.TransactionClient, poId: string, lines: readonly Pick<ValidatedDraftItem, "item" | "unit" | "manualPriority">[]): Promise<void> => {
    for (const priority of ["PRIORITY", "NON_PRIORITY"] as const) {
        const identities = lines.filter((line) => line.manualPriority === priority).map((line) => ({ item_id: line.item.id, unit_id: line.unit.id }));
        if (identities.length === 0) continue;
        await tx.purchaseOrderItem.updateMany({ where: { po_id: poId, OR: identities }, data: { manual_priority: priority } });
    }
};
const isoDate = (value: Date | null): string | null => (value === null ? null : value.toISOString().slice(0, 10));

/**
 * BR13: the draft states of POs for the history diff, in the closed lists of `purchase-order-history.shared.ts`: header values and
 * line values by slug, decimals as strings with the column scale (D07). One query for all POs (D09). The caller holds the PO row
 * lock, so no other draft write changes the rows between the two reads of one save.
 */
export const readDraftSnapshots = async (tx: Prisma.TransactionClient, poIds: readonly string[]): Promise<Map<string, DraftSnapshot>> => {
    const snapshots = new Map<string, DraftSnapshot>();
    for (const part of chunk([...poIds], DRAFT_LOCK_CHUNK)) {
        const pos = await tx.purchaseOrder.findMany({
            where: { id: { in: part } },
            select: {
                id: true, po_date: true, currency: true, exchange_rate: true, exchange_rate_date: true, expected_delivery_date: true, notes: true,
                no_additional_charges: true, vat_exempt: true,
                supplier: { select: { slug: true } },
                charges: { orderBy: { sort_order: "asc" }, select: { label: true, charge_type: true, percent_value: true, amount: true } },
                payment_terms: { orderBy: { sort_order: "asc" }, select: { percent_of_total: true, due_date: true } },
                items: {
                    select: {
                        slug: true, item_id: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true, ordered_qty: true, unit_price: true,
                        manual_priority: true, manual_reason: true, override_reason: true, notes: true, expected_delivery_date: true,
                        allocations: { select: { id: true }, take: 1 },
                    },
                },
            },
        });
        for (const po of pos) {
            const lines: DraftSnapshot["lines"] = {};
            for (const line of po.items) {
                Object.defineProperty(lines, line.slug, {
                    enumerable: true, configurable: true, writable: true,
                    value: {
                        item: { id: line.item_id, sku: line.rm_code_snapshot, name: line.rm_name_snapshot },
                        unit: line.rm_uom_snapshot,
                        ordered_qty: decimalString(line.ordered_qty, 2),
                        unit_price: decimalString(line.unit_price, UNIT_PRICE_DECIMALS),
                        // The read Priority of a manual line: an old line without a value reads NON_PRIORITY, so its first save writes no change row for it.
                        manual_priority: line.allocations.length > 0 ? null : (line.manual_priority ?? "NON_PRIORITY"),
                        manual_reason: line.manual_reason,
                        override_reason: line.override_reason,
                        notes: line.notes,
                        expected_delivery_date: isoDate(line.expected_delivery_date),
                    },
                });
            }
            snapshots.set(po.id, {
                header: {
                    supplier: po.supplier.slug,
                    po_date: isoDate(po.po_date),
                    currency: po.currency,
                    exchange_rate: decimalString(po.exchange_rate, 6),
                    exchange_rate_date: isoDate(po.exchange_rate_date),
                    expected_delivery_date: isoDate(po.expected_delivery_date),
                    notes: po.notes,
                    no_additional_charges: po.no_additional_charges,
                    vat_exempt: po.vat_exempt,
                    charges: po.charges.map((charge) => ({
                        label: charge.label, charge_type: charge.charge_type,
                        percent_value: charge.percent_value === null ? null : decimalString(charge.percent_value, 2), amount: decimalString(charge.amount, 2),
                    })),
                    payment_terms: po.payment_terms.map((term) => ({ percent_of_total: decimalString(term.percent_of_total, 2), due_date: isoDate(term.due_date) })),
                },
                lines,
            });
        }
    }
    return snapshots;
};

const EMPTY_DRAFT_SNAPSHOT: DraftSnapshot = { header: {}, lines: {} };

/**
 * BR13, S02, D03: one history row of a draft save, in the transaction of the PO change. A create (`previous` null) writes
 * DRAFT_CREATED with every non-empty value. An update writes DRAFT_UPDATED only when a closed-list value changed. The row has
 * no `po_item_id` (the replace deletes its lines, data.md → History row shape).
 */
const recordDraftChange = async (tx: Prisma.TransactionClient, input: {
    poId: string; createdBy: string; reason: string | null; previous: DraftSnapshot | null; current: DraftSnapshot; version: number;
}): Promise<void> => {
    const diff = diffDraftSnapshots(input.previous ?? EMPTY_DRAFT_SNAPSHOT, input.current);
    if (diff === null) return;
    const created = input.previous === null;
    await tx.purchaseOrderChange.create({
        data: {
            po_id: input.poId,
            type: created ? "DRAFT_CREATED" : "DRAFT_UPDATED",
            reason: input.reason,
            before: (created ? { version: 0 } : { version: input.version - 1, ...diff.before }) as Prisma.InputJsonObject,
            after: { version: input.version, ...diff.after } as Prisma.InputJsonObject,
            created_by: input.createdBy,
        },
    });
};

/** BR20: where a Draft PO of the Recommendation approve came from. */
export type DraftGeneratedOrigin = {
    poId: string;
    createdBy: string;
    unitLabel: string;
    recommendationSignOffId: string;
    approver: { email: string; name: string };
};

/** BR20, AC35: the first history row of each Draft PO that the Recommendation approve created: DRAFT_GENERATED with the system actor. */
export const writeDraftGeneratedHistory = async (tx: Prisma.TransactionClient, origins: readonly DraftGeneratedOrigin[]): Promise<void> => {
    if (origins.length === 0) return;
    const snapshots = await readDraftSnapshots(tx, origins.map((origin) => origin.poId));
    const rows = origins.map((origin) => {
        const diff = diffDraftSnapshots(EMPTY_DRAFT_SNAPSHOT, snapshots.get(origin.poId) as DraftSnapshot);
        return {
            po_id: origin.poId,
            type: "DRAFT_GENERATED" as const,
            reason: null,
            before: { version: 0 } as Prisma.InputJsonObject,
            after: {
                version: 1, ...diff?.after,
                unit_label: origin.unitLabel, recommendation_sign_off_id: origin.recommendationSignOffId, approver: origin.approver,
            } as Prisma.InputJsonObject,
            created_by: origin.createdBy,
        };
    });
    for (const part of chunk(rows, DRAFT_LOCK_CHUNK)) await tx.purchaseOrderChange.createMany({ data: part });
};

function validateDraftItems(
    body: Pick<DraftCoreBody, "items">,
    ctx: {
        itemsById: ReadonlyMap<string, PurchasableItem>;
        itemSuppliersByItemId: ReadonlyMap<string, SupplierMaterialPrice>;
        unitNamesById: ReadonlyMap<number, string>;
        // The stored ratio of each line the draft already holds, key `<item_id>:<unit_id>` (BR8, replace only).
        keptRatios?: ReadonlyMap<string, RatioText>;
    },
    workOrderInfos: Map<number, { rm_id: string | null; item_id: string | null; quantity: Prisma.Decimal }>,
): Array<{
        item: PurchasableItem;
        unit: { id: number; name: string };
        // BR8: the exact item-unit quantity of 1 line unit, frozen at insert.
        ratio: RatioText;
        // BR15: orderedQty in the item unit.
        itemUnitQty: Prisma.Decimal;
        orderedQty: Prisma.Decimal;
        manualQty: Prisma.Decimal;
        manualReason: string | null;
        unitPrice: Prisma.Decimal;
        overrideReason: string | null;
        expectedDeliveryDate: Date | null;
        notes: string | null;
        syncMasterPrice: boolean;
        itemSupplierId?: number;
        // BR19: the Priority that the request names (null when it names none). The WO line check reads it.
        requestedPriority: RMWorkOrderPriority | null;
        // BR19: the stored `manual_priority`. NON_PRIORITY by default on a line without an allocation; null with an allocation.
        manualPriority: RMWorkOrderPriority | null;
        allocations: ValidatedDraftAllocation[];
    }
> {
    // BR7: one line per item and unit, refused with 422 before any insert (the body schema checks it too).
    const lineKeys = new Set<string>();
    return body.items.map((item, index) => {
        const lineKey = `${item.item_id}:${item.unit_id}`;
        if (lineKeys.has(lineKey)) {
            const message = "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO";
            throw new ValidationError(message, [{ path: ["items", index, "unit_id"], message }]);
        }
        lineKeys.add(lineKey);
        const allocationWorkOrderIds = new Set<number>();
        for (const allocation of item.allocations ?? []) {
            if (allocationWorkOrderIds.has(allocation.work_order_id)) {
                throw new ValidationError(
                    "Work Order tidak boleh duplikat dalam satu item",
                );
            }
            allocationWorkOrderIds.add(allocation.work_order_id);
        }

        // BR1: an RM item, or an FG item with the flag, not in Trash. An old RM and any other item are refused.
        const purchasable = ctx.itemsById.get(item.item_id);
        if (!purchasable) throw itemNotPurchasable(index);
        // BR6, BR8: the item unit, or a unit of the conversion; a kept line keeps its stored ratio.
        const unitName = ctx.unitNamesById.get(item.unit_id);
        const ratio = unitName === undefined
            ? null
            : resolveLineRatio(purchasable, item.unit_id, ctx.keptRatios?.get(`${item.item_id}:${item.unit_id}`));
        if (unitName === undefined || ratio === null) {
            const message = `Satuan bukan satuan item ${purchasable.sku} atau satuan konversinya`;
            throw new ValidationError(message, [{ path: ["items", index, "unit_id"], message }]);
        }

        // BR8: an empty quantity or price is stored as 0; the submit gate reports it (AC25).
        const orderedInput = item.ordered_qty ?? 0;
        const priceInput = item.unit_price ?? 0;
        const orderedQty = new Prisma.Decimal(orderedInput);
        const manualQty = new Prisma.Decimal(item.manual_qty ?? 0);
        const allocatedQty = (item.allocations ?? []).reduce(
            (sum, allocation) => sum.plus(allocation.allocated_qty),
            new Prisma.Decimal(0),
        );
        // BR15: whole for FG, 2 decimals for RM, in the item unit; nothing is rounded.
        const itemUnitQty = itemUnitQuantity(purchasable, orderedInput, ratio, unitName, ["items", index, "ordered_qty"]);
        // The manual quantity is in the line unit and the allocation in the item unit (BR6, BR8).
        if (!orderedEqualsManualPlusAllocated(ratio, orderedInput, item.manual_qty ?? 0, allocatedQty)) {
            throw new ValidationError(
                `Quantity item ${purchasable.sku} tidak sama dengan total alokasi + manual`,
            );
        }

        // AB9, S10: an empty or 0 price never reaches the supplier master. The route schema refuses it too (the wire is not the authority).
        if (item.sync_master_price === true && Number(priceInput) === 0) {
            const message = "Harga wajib diisi untuk memperbarui harga master";
            throw new ValidationError(message, [{ path: ["items", index, "unit_price"], message }], 400);
        }
        const itemSupplier = ctx.itemSuppliersByItemId.get(item.item_id);
        // BR12: only a line in the item unit has a master price. A sync writes the PO currency with the price,
        // so a currency mismatch is no refusal.
        if (item.sync_master_price === true && item.unit_id !== purchasable.unit.id) {
            const message = `Harga master hanya dapat disinkronkan untuk satuan item ${purchasable.unit.name}`;
            throw new ValidationError(message, [{ path: ["items", index, "sync_master_price"], message }]);
        }
        if (item.sync_master_price === true && !itemSupplier) {
            throw new ValidationError(
                `Supplier belum terdaftar untuk item ${purchasable.sku}`,
                [{
                    path: ["items", index, "sync_master_price"],
                    message: "Supplier belum terdaftar untuk item ini",
                }],
            );
        }
        const unitPrice = new Prisma.Decimal(priceInput);
        // Hotfix 2026-11-04 (user decision): a price that differs from the master price no longer needs
        // `override_reason` at draft save. The submit gate keeps the check behind TEMPORARILY_OPTIONAL_KEYS.

        for (const allocation of item.allocations ?? []) {
            const info = workOrderInfos.get(allocation.work_order_id);
            if (!info)
                throw new NotFoundError(
                    `Work Order ${allocation.work_order_id} tidak ditemukan`,
                );
            // The item to WO pairing is checked on the locked rows by `assertWorkOrderItemPairs`, before the unit gate (S05).
        }

        return {
            item: purchasable,
            unit: { id: item.unit_id, name: unitName },
            ratio,
            itemUnitQty,
            orderedQty,
            manualQty,
            manualReason: item.manual_reason ?? null,
            unitPrice,
            overrideReason: item.override_reason ?? null,
            syncMasterPrice: item.sync_master_price === true,
            itemSupplierId: itemSupplier?.id,
            requestedPriority: item.priority ?? null,
            manualPriority: (item.allocations ?? []).length > 0 ? null : (item.priority ?? "NON_PRIORITY"),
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
    // The requested items that pass BR1 (eligible and not in Trash), by id; the others are missing.
    itemsById: Map<string, PurchasableItem>;
    // The `item_suppliers` row of the locked supplier per item (BR12).
    itemSuppliersByItemId: Map<string, SupplierMaterialPrice>;
    unitNamesById: Map<number, string>;
    lockedSupplier: { id: number; slug: string; currency: Currency; source: "LOCAL" | "IMPORT"; is_fragrance: boolean; deleted_at: Date | null };
};
async function lockDraftResources(
    tx: Prisma.TransactionClient,
    body: Pick<DraftCoreBody, "items">,
    supplier: { slug: string } | { id: number },
    existingItemIds: readonly string[] = [],
): Promise<LockedDraftResources> {
    const requestedItemIds = [...new Set(body.items.map((item) => item.item_id))];
    const unitIds = [...new Set(body.items.map((item) => item.unit_id))];

    const supplierRef = "id" in supplier
        ? await tx.supplier.findUnique({ where: { id: supplier.id }, select: { id: true } })
        : await tx.supplier.findUnique({ where: { slug: supplier.slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");

    const locked = await lockDraftResourceSet(tx, { supplierIds: [supplierRef.id], requestedItemIds, existingItemIds, unitIds });
    const lockedSupplier = locked.suppliersById.get(supplierRef.id);
    if (!lockedSupplier) throw new NotFoundError("Supplier tidak ditemukan");
    return {
        itemsById: locked.itemsById,
        itemSuppliersByItemId: itemSuppliersOf(locked.itemSupplierRows, lockedSupplier.id),
        unitNamesById: locked.unitNamesById,
        lockedSupplier,
    };
}
export type LockedDraftSupplier = LockedDraftResources["lockedSupplier"];
export type ItemSupplierRow = { id: number; item_id: string; supplier_id: number; unit_price: Prisma.Decimal };
/** The price rows of one supplier by item, from the locked `item_suppliers` rows (BR12). */
const itemSuppliersOf = (rows: readonly ItemSupplierRow[], supplierId: number): Map<string, SupplierMaterialPrice> =>
    new Map(rows.filter((row) => row.supplier_id === supplierId).map((row) => [row.item_id, { id: row.id, unitPrice: row.unit_price }]));
/** The resources of a set of Draft POs after the locks: one query per table and chunk of 1000 ids, never one per draft (D09). */
export type LockedDraftSet = {
    suppliersById: Map<number, LockedDraftSupplier>;
    itemsById: Map<string, PurchasableItem>;
    unitNamesById: Map<number, string>;
    /** Every `item_suppliers` row of the requested items (all suppliers), locked in item and row order. */
    itemSupplierRows: ItemSupplierRow[];
};
const DRAFT_LOCK_CHUNK = 1000;
/**
 * The locks of the draft core in the global order (flow.md → Lock order): the Supplier rows `FOR UPDATE` in id order, then
 * the `items` rows `FOR UPDATE` in id order, then the `item_suppliers` rows. Every list runs in chunks of 1000 ids in
 * ascending order, so a chunk boundary never changes the order of the locks. `createDraft` calls it with one supplier; the
 * approve calls it once for all suppliers and items of its slots (the draft core split, P3-R6-F4).
 */
export async function lockDraftResourceSet(
    tx: Prisma.TransactionClient,
    input: { supplierIds: readonly number[]; requestedItemIds: readonly string[]; existingItemIds?: readonly string[]; unitIds: readonly number[] },
): Promise<LockedDraftSet> {
    const requestedItemIds = [...new Set(input.requestedItemIds)].sort();
    // BR11 lock set: the items of the new lines and of the lines being replaced, in id order (D14).
    const itemIds = [...new Set([...(input.existingItemIds ?? []), ...requestedItemIds])].sort();
    const supplierIds = [...new Set(input.supplierIds)].sort((left, right) => left - right);
    // The draft's own Supplier row is locked before item rows on every path — matches
    // lockPurchaseOrder's Supplier-first order used by amendPurchaseOrder/cancelPurchaseOrder/
    // replaceDraft. createDraft has no PO row to lock first, so without this the item-then-Supplier
    // order here would invert against those and deadlock under concurrent access to the same
    // supplier + item pair.
    const suppliers: LockedDraftSupplier[] = [];
    for (const part of chunk(supplierIds, DRAFT_LOCK_CHUNK)) {
        suppliers.push(...await tx.$queryRaw<LockedDraftSupplier[]>(Prisma.sql`
            SELECT id, slug, currency, source, is_fragrance, deleted_at
            FROM "suppliers"
            WHERE id IN (${Prisma.join(part)})
            ORDER BY id
            FOR UPDATE
        `));
    }
    // The `items` rows are locked FOR UPDATE in id order (D14), the lock of BR11: two buyers who save drafts of
    // two suppliers with the same item queue here, and the second finds the first line (AC30). A row that
    // does not exist or fails BR1 is locked or skipped here; the line check refuses it with 422.
    for (const part of chunk(itemIds, DRAFT_LOCK_CHUNK)) {
        await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id
            FROM "items"
            WHERE id IN (${Prisma.join(part)})
            ORDER BY id
            FOR UPDATE
        `);
    }
    const itemRows: Array<Prisma.ItemGetPayload<{ select: typeof purchasableItemSelect }>> = [];
    for (const part of chunk(requestedItemIds, DRAFT_LOCK_CHUNK)) {
        itemRows.push(...await tx.item.findMany({ where: { id: { in: part }, ...purchasableItemWhere }, select: purchasableItemSelect }));
    }
    const units = await tx.unit.findMany({ where: { id: { in: [...input.unitIds] } }, select: { id: true, name: true } });
    // The `item_suppliers` rows of these items (all suppliers) are locked in item and row order, as the
    // `supplier_materials` rows were: a master price sync and a preferred-link change do not interleave.
    const itemSupplierRows: ItemSupplierRow[] = [];
    for (const part of chunk(requestedItemIds, DRAFT_LOCK_CHUNK)) {
        itemSupplierRows.push(...await tx.$queryRaw<ItemSupplierRow[]>(Prisma.sql`
            SELECT s.id, s.item_id, s.supplier_id, s.unit_price
            FROM "item_suppliers" s
            WHERE s.item_id IN (${Prisma.join(part)})
            ORDER BY s.item_id, s.id
            FOR UPDATE OF s
        `));
    }
    return {
        suppliersById: new Map(suppliers.map((supplier) => [supplier.id, supplier])),
        itemsById: new Map(itemRows.map((row) => [row.id, toPurchasableItem(row)])),
        unitNamesById: new Map(units.map((unit) => [unit.id, unit.name] as const)),
        itemSupplierRows,
    };
}
/** The distinct WO ids of the request lines, in id order: the one source of the lock path, the completeness check, and the write validation. */
const requestWorkOrderIds = (items: ReadonlyArray<{ allocations?: ReadonlyArray<{ work_order_id: number }> }>): number[] =>
    [...new Set(items.flatMap((item) => (item.allocations ?? []).map((allocation) => allocation.work_order_id)))].sort((a, b) => a - b);

/**
 * Every WO of the request must be in the rows that the writer locked (B1-R2-F1, B3-R3-F1). A request WO that is not in them is
 * 409 STALE_RM_WORK_ORDER when it exists now (it became visible after the lock), else 404. The allocation gate runs this right
 * after the item checks, before the stage gate and the closed-unit check, so a late WO is never hidden behind a unit code.
 */
const assertRequestWorkOrdersLocked = async (
    tx: Prisma.TransactionClient,
    lockedRows: readonly LockedWorkOrderRow[],
    ids: readonly number[],
): Promise<void> => {
    const lockedIds = new Set(lockedRows.map((row) => row.id));
    const missing = ids.filter((id) => !lockedIds.has(id));
    if (missing.length === 0) return;
    const nowVisible = await tx.rMWorkOrder.count({ where: { id: { in: missing } } });
    if (nowVisible > 0) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
    throw new NotFoundError("Work Order tidak ditemukan");
};

/**
 * The WO rows of the request, taken from the rows that the writer locked and that the gate checked (B1-R2-F1): no WO row is
 * read or locked again, so a WO that became visible after the lock cannot reach the write.
 */
async function collectWorkOrders(
    tx: Prisma.TransactionClient,
    lockedRows: readonly LockedWorkOrderRow[],
    items: ReadonlyArray<{ allocations?: ReadonlyArray<{ work_order_id: number }> }>,
    // BR15 (T44): the WOs whose status the check reads. The replace passes the target set of the allocation gate (a new or changed
    // allocation), so a kept allocation of a WO that a revise set back to DRAFT passes. Absent: every WO of the request.
    statusChecked?: ReadonlySet<number>,
): Promise<Map<number, { rm_id: string | null; item_id: string | null; quantity: Prisma.Decimal; month: number; year: number }>> {
    const ids = requestWorkOrderIds(items);
    await assertRequestWorkOrdersLocked(tx, lockedRows, ids);
    const lockedById = new Map(lockedRows.map((row) => [row.id, row]));
    const locked = ids.map((id) => lockedById.get(id) as LockedWorkOrderRow);
    const unapproved = locked.find((row) => row.status !== "APPROVED" && (statusChecked === undefined || statusChecked.has(row.id)));
    if (unapproved) {
        throw new ValidationError(
            `Work Order ${unapproved.id} belum disetujui`,
        );
    }
    return new Map(
        locked.map((row) => [
            row.id,
            { rm_id: row.rm_id, item_id: row.item_id, quantity: row.quantity, month: row.month, year: row.year },
        ]),
    );
}
export type PublishLockState = {
    activeRmIds: Set<string>;
    allocations: POWorkOrderAllocation[];
    lockedWorkOrders: LockedWorkOrderRow[];
    reserved: Map<number, Prisma.Decimal>;
};
/**
 * Lock step of submit and approve (flow.md → Completeness gate, D14): RM rows FOR UPDATE, WO rows
 * FOR UPDATE, all in id order, then the reserved quantity of other POs. It throws nothing about completeness.
 */
export async function lockPublishResources(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    items: readonly LockedPurchaseOrderItemRow[],
): Promise<PublishLockState> {
    const itemIds = [...new Set(items.flatMap((item) => (item.item_id === null ? [] : [item.item_id])))].sort();
    // S12b: every line has an item (Q22); the `items` rows lock in id order (D14).
    const itemRows = itemIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, deleted_at FROM "items"
        WHERE id IN (${Prisma.join(itemIds)})
        ORDER BY id
        FOR UPDATE
    `);
    const allocations = await tx.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } } });
    const workOrderIds = [...new Set(allocations.map((row) => row.work_order_id))];
    const lockedWorkOrders = await lockWorkOrders(tx, workOrderIds, "ANY");
    const reserved = await fetchReservedByWorkOrder(tx, workOrderIds, po.id);
    return {
        activeRmIds: new Set(itemRows.filter((row) => row.deleted_at === null).map((row) => row.id)),
        allocations, lockedWorkOrders, reserved,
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
type RevisionSignOffRef = { scope: RecommendationSignOffScope; planning_group: RmPlanningGroup | null; prodev_projection_id: string | null; month: number; year: number };
const revisionUnitKeyOf = (unit: RevisionSignOffRef): string => `${unit.scope}:${unit.planning_group ?? unit.prodev_projection_id ?? ""}:${unit.year}-${String(unit.month).padStart(2, "0")}`;

/**
 * BR15 (ASSUMPTION-A1): the source units of a Draft PO that are in revision. A unit is in revision when the APPROVER row of an allocation
 * of the draft has ended and the unit has no active APPROVER row. Each unit lists the WOs of those allocations (ascending) and every
 * line that holds one. Two queries for the whole PO and one for the active rows of the ended units, never per line (D09). The caller
 * holds the PO row, so a revise that committed first is visible here (AB6).
 */
async function readRevisionUnits(
    tx: Prisma.TransactionClient,
    items: ReadonlyArray<{ id: string; slug: string }>,
): Promise<RevisionUnit[]> {
    if (items.length === 0) return [];
    const slugById = new Map(items.map((item) => [item.id, item.slug]));
    const allocations = (await tx.pOWorkOrderAllocation.findMany({
        where: { po_item_id: { in: [...slugById.keys()] }, recommendation_sign_off_id: { not: null } },
        select: {
            po_item_id: true, work_order_id: true, allocated_qty: true, cancelled_qty: true,
            recommendation_sign_off: { select: { scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true, ended_at: true } },
        },
    })).filter((row) => row.recommendation_sign_off !== null && row.recommendation_sign_off.ended_at !== null && row.allocated_qty.gt(row.cancelled_qty));
    if (allocations.length === 0) return [];
    const ended = new Map(allocations.map((row) => [revisionUnitKeyOf(row.recommendation_sign_off!), row.recommendation_sign_off!] as const));
    const active = await tx.recommendationSignOff.findMany({
        where: {
            role: "APPROVER", ended_at: null,
            OR: [...ended.values()].map((unit) => ({ scope: unit.scope, planning_group: unit.planning_group, prodev_projection_id: unit.prodev_projection_id, month: unit.month, year: unit.year })),
        },
        select: { scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
    });
    const activeKeys = new Set(active.map(revisionUnitKeyOf));
    const inRevision = [...ended].filter(([key]) => !activeKeys.has(key));
    if (inRevision.length === 0) return [];
    const prodevNames = await loadProdevProjectionLabels(tx, inRevision.flatMap(([, unit]) => (unit.prodev_projection_id ? [unit.prodev_projection_id] : [])));
    return inRevision.sort(([left], [right]) => left.localeCompare(right)).map(([key, unit]) => {
        const rows = allocations.filter((row) => revisionUnitKeyOf(row.recommendation_sign_off!) === key);
        return {
            unitLabel: recommendationUnitLabel({
                scope: unit.scope, group: unit.planning_group, projectionName: prodevNames.get(unit.prodev_projection_id ?? "")?.name ?? null, month: unit.month, year: unit.year,
            }, "NAME"),
            workOrderIds: [...new Set(rows.map((row) => row.work_order_id))].sort((left, right) => left - right),
            itemSlugs: [...new Set(rows.map((row) => slugById.get(row.po_item_id) as string))].sort(),
        };
    });
}

/** Gate input for a PO from rows read in the caller's transaction; the lock step comes first on publish. */
export async function readCompletenessInput(
    tx: Prisma.TransactionClient,
    // `status`: only a DRAFT reads the units in revision (BR15); a submitted PO is never stopped by that blocker.
    po: { id: string; status?: string; supplier_id: number; currency: string; exchange_rate: Prisma.Decimal; expected_delivery_date: Date | null; supplier_payable_amount: Prisma.Decimal },
    items: ReadonlyArray<{ id: string; slug: string; item_id: string | null; unit_id: number | null; ordered_qty: Prisma.Decimal; unit_price: Prisma.Decimal; manual_qty: Prisma.Decimal; manual_reason: string | null }>,
    // `activeRmIds` holds the ids of the active RM rows and of the active items of the lines.
    state: { activeRmIds: ReadonlySet<string>; woOpenQty: ReadonlyMap<string, Prisma.Decimal> },
): Promise<CompletenessInput> {
    const itemIds = items.flatMap((item) => (item.item_id === null ? [] : [item.item_id]));
    const [flags, supplier, extras, itemSuppliers, lineItems, charges, terms] = await Promise.all([
        tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { no_additional_charges: true, vat_exempt: true } }),
        tx.supplier.findUnique({ where: { id: po.supplier_id }, select: { deleted_at: true } }),
        tx.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, override_reason: true } }),
        tx.itemSupplier.findMany({ where: { supplier_id: po.supplier_id, item_id: { in: itemIds } }, select: { item_id: true, unit_price: true, currency: true } }),
        tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, unit_id: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, select: { treatment: true } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { amount: true } }),
    ]);
    const overrideById = new Map(extras.map((row) => [row.id, row.override_reason]));
    const revisionUnits = po.status === "DRAFT" ? await readRevisionUnits(tx, items) : [];
    const revisionSlugs = new Set(revisionUnits.flatMap((unit) => unit.itemSlugs));
    // BR12: an item line has a master price only in the item unit, and only when the currency matches.
    const priceByItem = new Map(itemSuppliers.filter((row) => row.currency === po.currency).map((row) => [row.item_id, row.unit_price]));
    const itemUnitById = new Map(lineItems.map((row) => [row.id, row.unit_id]));
    return {
        supplierActive: supplier !== null && supplier.deleted_at === null,
        expectedDeliveryDate: po.expected_delivery_date,
        exchangeRate: po.exchange_rate,
        supplierPayable: po.supplier_payable_amount,
        termAmounts: terms.map((term) => term.amount),
        chargeTreatments: charges.map((charge) => charge.treatment),
        noAdditionalCharges: flags.no_additional_charges,
        vatExempt: flags.vat_exempt,
        items: [...items].sort((a, b) => (a.id < b.id ? -1 : 1)).map((item) => ({
            slug: item.slug, rmActive: state.activeRmIds.has(item.item_id ?? ""), orderedQty: item.ordered_qty, unitPrice: item.unit_price,
            masterPrice: item.item_id !== null && item.unit_id === itemUnitById.get(item.item_id) ? priceByItem.get(item.item_id) : undefined,
            overrideReason: overrideById.get(item.id) ?? null, manualReason: item.manual_reason, manualQty: item.manual_qty,
            woOpenQty: state.woOpenQty.get(item.id) ?? null,
            inRevision: revisionSlugs.has(item.slug),
        })),
        revisionUnits,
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
export type ValidatedDraftItem = ReturnType<typeof validateDraftItems>[number];
export type ActivePoForRm = { slug: string; po_number: string | null; status: PurchaseOrderStatus; supplier_slug: string; category: PurchaseOrderCategoryDTO };
/**
 * BR11 (S4-1): one active PO per item per month. The caller holds the `items` rows FOR UPDATE in id order
 * (`lockDraftResources`), so two buyers of the same item queue and the second sees the first line (AC30).
 * The lock is taken again here for the amend caller; a row lock held by the same transaction is free.
 * Lines of one item in two units of one PO are allowed (BR7); the PO being saved is excluded by `excludePoId`.
 * BR26 (Recommendation approval): the caller passes only the items of lines with no Recommendation allocation, and the search
 * ignores PO lines that hold one.
 */
/**
 * The category permission of the PO before any read of its allocations and any unit lock (S05, A3-R1-F4). The caller holds the
 * shared SUPPLIER_CATEGORY lock, so the category of the supplier cannot change before the commit. A token of another category gets
 * 403 here and never holds or waits for a unit lock of a PO that it may not touch. The check after the PO row lock stays. A slug
 * that no PO has is left to the PO lock, which answers 404.
 */
export const assertCategoryPermissionBeforeLocks = async (
    tx: Prisma.TransactionClient,
    slug: string,
    actor: RequestUser,
    action: "write" | "delete",
): Promise<void> => {
    const row = await tx.purchaseOrder.findUnique({ where: { slug }, select: { supplier: { select: { source: true, is_fragrance: true } } } });
    if (row) assertPurchaseOrderPermission(actor, row.supplier, action);
};

/** The `items` rows `FOR UPDATE` in id order: the item lock of BR11 (lock 5 of the global order, before the WO rows). */
export async function lockItemRowsInOrder(tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<void> {
    const ids = [...new Set(itemIds)].sort();
    if (ids.length === 0) return;
    await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM "items"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id
        FOR UPDATE
    `);
}

export async function assertNoActivePoLineForItem(
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    poDate: Date,
    excludePoId?: string,
): Promise<void> {
    const ids = [...new Set(itemIds)].sort();
    if (ids.length === 0) return;

    await lockItemRowsInOrder(tx, ids);

    const monthStart = new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth(), 1));
    const nextMonthStart = new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth() + 1, 1));
    const existing = await tx.purchaseOrderItem.findFirst({
        where: {
            item_id: { in: ids },
            // BR26: a line that holds a Recommendation allocation is outside this rule, also as the other PO of the search.
            allocations: { none: { recommendation_sign_off_id: { not: null } } },
            po: {
                status: { in: [...RESERVING_PO_STATUSES] },
                source: { not: "MANUAL" },
                po_date: { gte: monthStart, lt: nextMonthStart },
                ...(excludePoId ? { id: { not: excludePoId } } : {}),
            },
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { rm_name_snapshot: true, po: { select: { slug: true, po_number: true } } },
    });
    if (existing) {
        throw new ValidationError(
            `Item ${existing.rm_name_snapshot} sudah masuk PO aktif ${existing.po.po_number ?? existing.po.slug}; hapus draft PO tersebut dulu`,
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
// BR12: the link takes the line price and the PO currency together. The validation allows a sync on a line in the item unit only.
async function syncMasterPrices(
    tx: Prisma.TransactionClient,
    items: readonly ValidatedDraftItem[],
    poCurrency: Currency,
): Promise<void> {
    const writes = items.filter((item) => item.syncMasterPrice).map((item) => {
        if (!item.itemSupplierId) {
            throw new ValidationError("Supplier belum terdaftar untuk item ini");
        }
        return Prisma.sql`(${item.itemSupplierId}::integer, ${item.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric)`;
    });
    if (writes.length === 0) return;

    // The `item_suppliers` rows are locked by lockDraftResources before this write;
    // one statement keeps all selected prices in the same locked update set.
    await tx.$executeRaw(Prisma.sql`
        UPDATE item_suppliers AS s
        SET unit_price = v.unit_price, currency = CAST(${poCurrency} AS "SupplierCurrency"), updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(writes)}) AS v(id, unit_price)
        WHERE s.id = v.id
    `);
}
type DraftBody = {
    items: ReadonlyArray<{ item_id: string; unit_id: number; allocations?: ReadonlyArray<{ work_order_id: number; allocated_qty: number | string }> }>;
};

/** One allocation of the gate input: the line identity (item and unit), the WO, and the quantity in the item unit (A24). */
type GateAllocation = { item_id: string | null; unit_id: number | null; work_order_id: number; allocated_qty: Prisma.Decimal };
/** The request allocations and the stored allocations of the draft (none for a create). */
type AllocationGateInput = { request: GateAllocation[]; stored: GateAllocation[] };

const requestAllocations = (body: DraftBody): GateAllocation[] => body.items.flatMap((item) => (item.allocations ?? []).map((allocation) => ({
    item_id: item.item_id, unit_id: item.unit_id, work_order_id: allocation.work_order_id, allocated_qty: new Prisma.Decimal(allocation.allocated_qty),
})));

/** A stored allocation with its two Recommendation columns (both null for an ordinary allocation, data.md → Data rules). */
type StoredAllocation = GateAllocation & { recommendation_sign_off_id: string | null; work_order_priority: RMWorkOrderPriority | null };

/** The stored allocations of a draft. Read after the PO row lock, so no other draft write changes them. */
const readStoredAllocations = async (tx: Prisma.TransactionClient, poId: string): Promise<StoredAllocation[]> =>
    (await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: poId } },
        select: { work_order_id: true, allocated_qty: true, recommendation_sign_off_id: true, work_order_priority: true, po_item: { select: { item_id: true, unit_id: true } } },
    })).map((row) => ({
        item_id: row.po_item.item_id, unit_id: row.po_item.unit_id, work_order_id: row.work_order_id, allocated_qty: row.allocated_qty,
        recommendation_sign_off_id: row.recommendation_sign_off_id, work_order_priority: row.work_order_priority,
    }));

const allocationLineKey = (row: { item_id: string | null; unit_id: number | null; work_order_id: number }): string => `${row.item_id}:${row.unit_id}:${row.work_order_id}`;

/**
 * BR28, A16, A18: a Draft PO that holds a Recommendation allocation changes its allocations only by keeping them. Purchase drops
 * or lowers none of them (the delete with a reason releases them, BR17). A Recommendation line holds one allocation, and no
 * line of the draft, new or old, gets a new or a raised allocation of another WO, also a legacy WO. A line with a manual
 * quantity and no allocation stays allowed. It runs after the allocation gate, so a new or raised allocation of a new-flow WO
 * answers 409 RECOMMENDATION_FLOW_UNIT first. A draft with no Recommendation allocation is not touched.
 */
const assertRecommendationAllocationsKept = (stored: readonly StoredAllocation[], requested: readonly GateAllocation[]): void => {
    if (!stored.some((row) => row.recommendation_sign_off_id !== null)) return;
    const locked = (): ConflictError => new ConflictError("Alokasi Rekomendasi pada draft PO tidak dapat diubah. Hapus draft dengan catatan untuk melepasnya", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_ALLOCATION_LOCKED);
    const storedByKey = new Map(stored.map((row) => [allocationLineKey(row), row.allocated_qty]));
    const requestedByKey = new Map<string, Prisma.Decimal>();
    for (const row of requested) requestedByKey.set(allocationLineKey(row), (requestedByKey.get(allocationLineKey(row)) ?? new Prisma.Decimal(0)).plus(row.allocated_qty));
    for (const row of stored) {
        if (row.recommendation_sign_off_id === null) continue;
        const next = requestedByKey.get(allocationLineKey(row));
        if (next === undefined || next.lessThan(row.allocated_qty)) throw locked();
    }
    for (const [key, quantity] of requestedByKey) {
        const kept = storedByKey.get(key);
        if (kept === undefined || quantity.greaterThan(kept)) throw locked();
    }
};

/**
 * BR12, BR28: a kept Recommendation allocation keeps its APPROVER row and its Priority snapshot through the replace. The replace
 * writes every allocation again, so each validated allocation of a kept line and WO takes both columns of the stored one.
 */
const withRecommendationColumns = <Line extends { item: { id: string }; unit: { id: number }; allocations: ValidatedDraftAllocation[] }>(
    lines: readonly Line[],
    stored: readonly StoredAllocation[],
): Line[] => {
    const columnsByKey = new Map(stored.flatMap((row) => (row.recommendation_sign_off_id !== null && row.work_order_priority !== null
        ? [[allocationLineKey(row), { recommendation_sign_off_id: row.recommendation_sign_off_id, work_order_priority: row.work_order_priority }] as const]
        : [])));
    return lines.map((line) => ({
        ...line,
        allocations: line.allocations.map((allocation) => {
            const columns = columnsByKey.get(allocationLineKey({ item_id: line.item.id, unit_id: line.unit.id, work_order_id: allocation.work_order_id }));
            return columns ? { ...allocation, ...columns } : allocation;
        }),
    }));
};

/** The lines of the request that hold no Recommendation allocation: the only lines that BR11 checks (BR26). */
const linesOutsideRecommendation = <Line extends { allocations: ReadonlyArray<{ recommendation_sign_off_id?: string | undefined }> }>(lines: readonly Line[]): Line[] =>
    lines.filter((line) => line.allocations.every((allocation) => allocation.recommendation_sign_off_id === undefined));

const sumByWorkOrder = (rows: readonly GateAllocation[]): Map<number, Prisma.Decimal> => {
    const totals = new Map<number, Prisma.Decimal>();
    for (const row of rows) totals.set(row.work_order_id, (totals.get(row.work_order_id) ?? new Prisma.Decimal(0)).plus(row.allocated_qty));
    return totals;
};

/**
 * The WOs of the target set of the gate (recommendation approval PI1). The key of a kept allocation is the line (item and
 * unit) and the WO: one WO can sit on two lines of other units. A request allocation is a target when no stored allocation
 * has its line and WO, or when its quantity is above the stored one. Every allocation of a WO is a target when the request
 * total of the WO is above its stored total. So a second line for a WO, or a move of quantity between lines, is new.
 */
const allocationGateTargets = ({ request, stored }: AllocationGateInput): Set<number> => {
    const lineKey = (row: GateAllocation): string => `${row.item_id}:${row.unit_id}:${row.work_order_id}`;
    const storedByLine = new Map(stored.map((row) => [lineKey(row), row.allocated_qty]));
    const storedTotals = sumByWorkOrder(stored);
    const requestTotals = sumByWorkOrder(request);
    const targets = new Set<number>();
    for (const row of request) {
        const kept = storedByLine.get(lineKey(row));
        const raisedTotal = (requestTotals.get(row.work_order_id) as Prisma.Decimal).greaterThan(storedTotals.get(row.work_order_id) ?? 0);
        if (!kept || row.allocated_qty.greaterThan(kept) || raisedTotal) targets.add(row.work_order_id);
    }
    return targets;
};

/**
 * The item checks of the lines that allocate a WO, on the locked WO rows (S05). They run before any unit-specific answer, so
 * a request that names the WO of another item, or an item that cannot be bought, learns nothing about the unit of that WO.
 * A line with an item that is missing, in Trash, or not purchasable is the line validation error (BR1). A WO of another item is
 * the pairing error. A WO that is not in the locked rows is left to `collectWorkOrders`.
 */
const assertAllocationLines = (
    lockedRows: readonly LockedWorkOrderRow[],
    lines: DraftBody["items"],
    itemsById: ReadonlyMap<string, PurchasableItem>,
): void => {
    const itemOfWorkOrder = new Map(lockedRows.map((row) => [row.id, row.item_id]));
    lines.forEach((line, index) => {
        const allocations = line.allocations ?? [];
        if (allocations.length === 0) return;
        const item = itemsById.get(line.item_id);
        if (!item) throw itemNotPurchasable(index);
        for (const allocation of allocations) {
            if (itemOfWorkOrder.has(allocation.work_order_id) && itemOfWorkOrder.get(allocation.work_order_id) !== item.id) {
                throw new ValidationError(`Work Order ${allocation.work_order_id} bukan untuk item ${item.sku}`);
            }
        }
    });
};

/** What the allocation gate reads besides the request: the purchasable items, and the WO rows that the writer locked FOR UPDATE. */
type AllocationGateRows = { itemsById: ReadonlyMap<string, PurchasableItem>; lockedRows: readonly LockedWorkOrderRow[] };

/**
 * The allocation gate. Read after the WO row locks, over the locked rows only (B1-R2-F1). The lock-set check
 * (`assertLockedWorkOrderUnits`) runs over every locked WO row: a unit that moved, or a WO that became visible after the unit
 * read, is 409 STALE_RM_WORK_ORDER. Then the item checks (S05), then the completeness of the locked set for the request
 * (`assertRequestWorkOrdersLocked`, B3-R3-F1), all before any unit-specific answer. The closure guard (BR20, BR27: only an unfinished legacy unit)
 * and the stage check (BR28: DIRILIS, or a legacy WO of BR30) run over the target set only, so a kept allocation is never
 * refused for its unit (recommendation approval api.md → Changed behavior: a replace that keeps them unchanged passes). The
 * writer holds every legacy unit of the request EXCLUSIVE (`lockUnitsOfWorkOrderIds`), so the closed state that the guard
 * reads cannot change before the write commits (B3-R2-F3).
 */
const assertAllocationStage = async (
    tx: Prisma.TransactionClient,
    locked: LockedWorkOrderUnits | null,
    input: AllocationGateInput,
    lines: DraftBody["items"],
    rows: AllocationGateRows,
    /**
     * The replace passes the BR28 check here. It runs after a new-flow unit answered 409 RECOMMENDATION_FLOW_UNIT and before a finished
     * legacy unit answers 409 RECOMMENDATION_LEGACY_CLOSED, so a refused allocation of a legacy WO reads as the lock of the draft (A3-R1-F3).
     */
    afterFlowUnitCheck?: () => void,
): Promise<void> => {
    if (!locked) {
        afterFlowUnitCheck?.();
        return;
    }
    const current = await assertLockedWorkOrderUnits(tx, locked.refs, locked.units, rows.lockedRows.map((row) => row.id));
    assertAllocationLines(rows.lockedRows, lines, rows.itemsById);
    await assertRequestWorkOrdersLocked(tx, rows.lockedRows, requestWorkOrderIds(lines));
    const targets = allocationGateTargets(input);
    const targetIds: number[] = [];
    const targetUnits: typeof current = [];
    locked.refs.forEach((ref, index) => {
        if (ref.id === undefined || !targets.has(ref.id)) return;
        targetIds.push(ref.id);
        targetUnits.push(current[index] ?? null);
    });
    if (targetIds.length === 0) {
        afterFlowUnitCheck?.();
        return;
    }
    const unitsToOpen = targetUnits.filter((unit): unit is NonNullable<typeof unit> => unit !== null);
    if (afterFlowUnitCheck === undefined) {
        await assertLegacyUnitsOpen(tx, unitsToOpen);
    } else {
        // One read of the flows (A3-R2-F3). `assertLegacyUnitsOpen` runs again only to refuse: for a new-flow unit (409 FLOW_UNIT) or for a
        // finished legacy unit (409 LEGACY_CLOSED), so a passing replace sums the allocations of the legacy units once.
        const flows = await resolveUnitFlows(tx, unitsToOpen);
        const newFlow = unitsToOpen.filter((unit) => flows.get(unitKeyOf(unit))?.flow !== "LEGACY");
        if (newFlow.length > 0) await assertLegacyUnitsOpen(tx, newFlow);
        afterFlowUnitCheck();
        const finished = unitsToOpen.filter((unit) => flows.get(unitKeyOf(unit))?.finished === true);
        if (finished.length > 0) await assertLegacyUnitsOpen(tx, finished);
    }
    const legacyIds = await findLegacyWorkOrderIds(tx, targetIds);
    await assertUnitStage(tx, targetUnits.filter((_unit, index) => !legacyIds.has(targetIds[index] as number)), ALLOCATION_GATE);
};
// Draft write hooks of Add To PO and the manual create, run inside the draft write transaction: `assert` before
// any write, `afterWrite` after the PO rows are written (it records the idempotency key with the same commit).
export type CandidateDraftHooks = {
    assert: (tx: Prisma.TransactionClient) => Promise<void>;
    afterWrite: (tx: Prisma.TransactionClient, poId: string) => Promise<void>;
};
/** The body of one Draft PO: what `createDraft` takes and what the approve builds for each slot. */
type RequestLineInput = NonNullable<z.output<typeof RequestPurchaseOrderSchema>["items"]>[number];
/**
 * A line of the draft core. The quantities and the price are `number | string`: the approve passes the exact decimal text of its
 * plan, so a value above 2^53 / 100 keeps its last decimal (A1-R1-F5). The route schemas still produce numbers.
 */
export type DraftCoreLine = Omit<RequestLineInput, "ordered_qty" | "manual_qty" | "unit_price" | "allocations"> & {
    // BR8: a draft line may have no quantity and no price; each is stored as 0 and the submit gate reports it.
    ordered_qty?: number | string | null;
    manual_qty?: number | string | null;
    unit_price?: number | string | null;
    // BR19: the Priority of a line without an allocation. A line with an allocation never takes it (BR5).
    priority?: RMWorkOrderPriority | null;
    allocations?: ReadonlyArray<{ work_order_id: number; allocated_qty: number | string }>;
};
// BR8: `po_date` is optional; a create takes today and a replace keeps the stored date.
export type DraftCoreBody = Omit<Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "items">>, "items"> & { items: DraftCoreLine[] }
    & Pick<z.output<typeof RequestPurchaseOrderSchema>, "po_date" | "currency" | "destination_warehouse_slug" | "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms" | "no_additional_charges" | "vat_exempt">;
/** The business date of a create without `po_date`: today in UTC, the day of the clock (the date column has no time). */
const todayUtc = (): Date => new Date(new Date().toISOString().slice(0, 10));

/** One Draft PO for the prepare step: its body, its locked supplier, and the locked price rows of that supplier. */
export type DraftPoRequest = {
    slug: string;
    body: DraftCoreBody;
    supplier: LockedDraftSupplier;
    itemSuppliersByItemId: ReadonlyMap<string, SupplierMaterialPrice>;
    /** The `created_by` and `updated_by` of the PO and the `created_by` of its allocations. */
    createdBy: string;
};

/** The Draft PO document that the prepare step builds in memory and the write step inserts. */
export type PreparedDraftPo = {
    id: string;
    slug: string;
    supplierId: number;
    source: ReturnType<typeof derivePurchaseOrderSource>;
    currency: Currency;
    exchangeRate: Prisma.Decimal;
    exchangeRateDate: Date | null;
    poDate: Date;
    expectedDeliveryDate: Date | null;
    notes: string | null;
    choices: ChargeChoices;
    totals: ReturnType<typeof calculatePurchaseOrderTotals>;
    terms: ReturnType<typeof calculatePurchaseOrderPaymentTerms>;
    lines: ValidatedDraftItem[];
    createdBy: string;
};

/** What the prepare step reads besides the drafts: the locked items and units, and the WO rows that the writer locked. */
export type DraftPrepareShared = {
    itemsById: ReadonlyMap<string, PurchasableItem>;
    unitNamesById: ReadonlyMap<number, string>;
    lockedWorkOrders: readonly LockedWorkOrderRow[];
};

/** Σ (allocated − cancelled) per WO over every PO except CANCELLED, one query per chunk of 1000 ids (R18, D09). */
const fetchReservedInChunks = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<Map<number, Prisma.Decimal>> => {
    const reserved = new Map<number, Prisma.Decimal>();
    for (const part of chunk([...new Set(workOrderIds)], DRAFT_LOCK_CHUNK)) {
        for (const [id, total] of await fetchReservedByWorkOrder(tx, part)) reserved.set(id, total);
    }
    return reserved;
};

/**
 * The prepare step of the draft core (flow.md → Approve algorithm, Draft core; P3-R6-F4). It runs after the locks and the
 * allocation gate. It validates every draft against the locked rows, reads the reserved quantities of all WOs of all drafts
 * with one query per chunk, and builds the Draft PO documents in memory: source, date rule, WO cap, totals, and terms. It
 * writes nothing. The core skips `assertPurchaseOrderPermission` (the caller checks it) and `syncMasterPrices`.
 * `checkActivePoLines` runs the one-active-PO-per-item-per-month rule of BR11 for each draft; the approve passes false (BR26).
 */
export const prepareDraftPos = async (
    tx: Prisma.TransactionClient,
    requests: readonly DraftPoRequest[],
    shared: DraftPrepareShared,
    options: { checkActivePoLines: boolean },
): Promise<PreparedDraftPo[]> => {
    const reserved = await fetchReservedInChunks(tx, requests.flatMap((request) => requestWorkOrderIds(request.body.items)));
    const prepared: PreparedDraftPo[] = [];
    for (const { body, slug, supplier, itemSuppliersByItemId, createdBy } of requests) {
        const choices = resolveChargeChoices({ no_additional_charges: false, vat_exempt: false }, body);
        const poCurrency = body.currency ?? supplier.currency;
        const { exchangeRate, exchangeRateDate } = resolvePurchaseExchangeRate({
            currency: poCurrency,
            clientExchangeRate: body.exchange_rate,
            clientExchangeRateDate: body.exchange_rate_date ?? null,
        });
        assertPurchaseExchangeRate(exchangeRate);
        const workOrderInfos = await collectWorkOrders(tx, shared.lockedWorkOrders, body.items);
        const validated = validateDraftItems(
            body,
            { itemsById: shared.itemsById, itemSuppliersByItemId, unitNamesById: shared.unitNamesById },
            workOrderInfos,
        );
        // A create has no stored allocation, so a Priority on a line with an allocation is never the read Priority (BR5, AC34).
        assertWorkOrderLinePriority(validated);
        const poDate = body.po_date ?? todayUtc();
        const source = derivePurchaseOrderSource(
            validated.map((item) => ({
                // The allocation is in the item unit, so the source compares in the item unit (BR8).
                ordered: item.itemUnitQty.toFixed(),
                allocated: item.allocations
                    .reduce(
                        (sum, allocation) => sum.plus(allocation.allocated_qty),
                        new Prisma.Decimal(0),
                    )
                    .toFixed(),
            })),
        );
        // BR2, BR3 (T7): the PO date must fit the WO months before any other rule of the new draft.
        assertPurchaseOrderDateAllowed(
            [...workOrderInfos.values()].map((info) => workOrderMonthKey(info.month, info.year)),
            poDate,
        );
        if (options.checkActivePoLines && source !== "MANUAL") {
            await assertNoActivePoLineForItem(
                tx,
                validated.map((item) => item.item.id),
                poDate,
            );
        }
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
        prepared.push({
            id: randomUUID(), slug, supplierId: supplier.id, source, currency: poCurrency, exchangeRate, exchangeRateDate,
            poDate: new Date(poDate),
            expectedDeliveryDate: body.expected_delivery_date ? new Date(body.expected_delivery_date) : null,
            notes: body.notes ?? null, choices, totals, terms, lines: validated, createdBy,
        });
    }
    return prepared;
};

/**
 * The write step of the draft core (flow.md → Approve algorithm step 6.3): one `createMany` per table in chunks of 1000
 * rows for all prepared drafts, so the statement count depends on the row count only. A draft with charges or payment
 * terms writes them too; the approve builds none (a draft of the approve has no charge and no term).
 */
export const writeDraftPos = async (tx: Prisma.TransactionClient, prepared: readonly PreparedDraftPo[]): Promise<void> => {
    for (const part of chunk(prepared, DRAFT_LOCK_CHUNK)) {
        await tx.purchaseOrder.createMany({
            data: part.map((po) => ({
                id: po.id,
                slug: po.slug,
                supplier_id: po.supplierId,
                source: po.source,
                status: "DRAFT" as const,
                currency: po.currency,
                exchange_rate: po.exchangeRate,
                exchange_rate_date: po.exchangeRateDate,
                version: 1,
                po_date: po.poDate,
                expected_delivery_date: po.expectedDeliveryDate,
                notes: po.notes,
                total_amount: po.totals.totalAmount,
                total_amount_idr: po.totals.totalAmountIdr,
                supplier_payable_amount: po.totals.supplierPayableAmount,
                supplier_payable_amount_idr: po.totals.supplierPayableAmountIdr,
                subtotal_amount: po.totals.subtotalAmount,
                subtotal_amount_idr: po.totals.subtotalAmountIdr,
                created_by: po.createdBy,
                updated_by: po.createdBy,
                ...po.choices,
            })),
        });
    }
    await createItemsAndAllocationsForPos(tx, prepared.map((po) => ({ poId: po.id, validated: po.lines, exchangeRate: po.exchangeRate, createdBy: po.createdBy })));
    await Promise.all(prepared
        .filter((po) => po.totals.resolvedCharges.length > 0 || po.terms.length > 0)
        .map((po) => createChargesAndPaymentTerms(tx, po.id, po.totals.resolvedCharges, po.terms)));
};
export const createDraft = async (
    body: DraftCoreBody,
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    assertDraftLineIdentity(body.items);
    const poSlug = makeSlug("po");
    await prisma.$transaction(async (tx) => {
        // First statement (BR18): keeps the supplier category reads of lockDraftResources stable.
        await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
        // Unit locks (shared, ascending) come before the supplier, RM, and WO row locks (flow.md → Concurrency).
        const lockedUnits = await lockUnitsOfWorkOrderIds(tx, requestWorkOrderIds(body.items));
        const { itemsById, itemSuppliersByItemId, unitNamesById, lockedSupplier } =
            await lockDraftResources(tx, body, { slug: body.supplier_slug });
        if (lockedSupplier.deleted_at !== null) {
            throw new NotFoundError("Supplier tidak ditemukan");
        }
        // S05: the category permission comes before the allocation gate, as in the replace, so an actor of another
        // category gets 403 and learns nothing about the unit of a WO.
        assertPurchaseOrderPermission(actor, lockedSupplier, "write");
        // D14 order: supplier → RM → WO. The WOs come in id order before the candidate hook locks its WO again
        // (CODE be-s2 F1). A sent destination_warehouse_slug is deprecated and ignored (receipt flow BR7, plan N5).
        const lockedWorkOrders = await lockWorkOrders(tx, requestWorkOrderIds(body.items), "ANY");
        // A create has no stored allocation, so every allocation is a target of the gate.
        await assertAllocationStage(tx, lockedUnits, { request: requestAllocations(body), stored: [] }, body.items, { itemsById, lockedRows: lockedWorkOrders });
        await candidateHooks?.assert(tx);
        // The draft core: the prepare step reads and validates, the write step inserts (flow.md → Draft core). The ordinary
        // create runs both for one draft, with the active PO line check of BR11 (the approve skips it, BR26).
        const [prepared] = await prepareDraftPos(
            tx,
            [{ slug: poSlug, body, supplier: lockedSupplier, itemSuppliersByItemId, createdBy: actorEmail }],
            { itemsById, unitNamesById, lockedWorkOrders },
            { checkActivePoLines: true },
        ) as [PreparedDraftPo];
        await syncMasterPrices(tx, prepared.lines, prepared.currency);
        await writeDraftPos(tx, [prepared]);
        await writeManualPriorities(tx, prepared.id, prepared.lines);
        // BR13, S02: the DRAFT_CREATED row of a manual or a legacy-candidate create, in the same transaction.
        await recordDraftChange(tx, { poId: prepared.id, createdBy: actorEmail, reason: null, previous: null, current: (await readDraftSnapshots(tx, [prepared.id])).get(prepared.id) as DraftSnapshot, version: 1 });
        await candidateHooks?.afterWrite(tx, prepared.id);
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
            if (replay) return { data: await detailOfAction(replay.slug, actor), replayed: true };
            const data = await createDraft(payload, actor, {
                assert: async () => undefined,
                afterWrite: (tx, poId) => storeDraftRequest(tx, key, poId),
            }, actorEmail);
            return { data, replayed: false };
        }, { timeout: env.PO_DRAFT_LOCK_TIMEOUT_MS });
    } catch (error) {
        // S22: a lock wait past the timeout is a retryable 409, not a generic 500.
        return mapDraftLockTimeout(error, "Draf PO sedang diproses. Tunggu sebentar, lalu simpan lagi.", "PURCHASE_PO_DRAFT_LOCK_TIMEOUT");
    }
};
/** The cancel body of the core: the version, the reason, and the cancellations (the request adds the key). */
type CancelRemainderBody = Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version" | "reason" | "cancellations">>;
type ItemCancelUpdate = {
    itemId: string;
    newCancelledQty: Prisma.Decimal;
};
type AllocationCancelUpdate = {
    allocationId: string;
    // Item unit (BR1); derived from the line-unit running total (BR2, BR4).
    newCancelledQty: Prisma.Decimal;
    newCancelledLineQty: Prisma.Decimal;
};
type CancelRemainderPlan = {
    items: LockedPurchaseOrderItemRow[];
    coverageByItem: Map<string, SupplierCoverageRow>;
    itemUpdates: ItemCancelUpdate[];
    allocationUpdates: AllocationCancelUpdate[];
};

const assertCancelReason = (reason: string | null | undefined): void => {
    if (!reason?.trim()) throw new ValidationError("Catatan pembatalan wajib diisi");
};

/**
 * D9 check order (flow.md → Check order of the cancel), after the PO row lock and the category permission: old PO, marker,
 * version, status. No write comes before it. The request and the apply run it with the same codes and messages.
 */
const assertCancelAllowed = async (tx: Prisma.TransactionClient, po: LockedPurchaseOrderRow, body: CancelRemainderBody): Promise<void> => {
    // BR15 (DC5): an old PO with an `rm_id` line gets the answer of resolveDetail, before any write.
    if (await tx.purchaseOrderItem.findFirst({ where: { po_id: po.id, item_id: null }, select: { id: true } })) {
        throw new NotFoundError("Purchase Order tidak ditemukan");
    }
    // BR16 (DD2, DD4): allocation entries without the marker come from a stale tab of the old dialog (item-unit buckets).
    if (body.cancellations.some((cancellation) => (cancellation.allocation_cancellations ?? []).length > 0 && cancellation.cancel_unit !== "LINE")) {
        throw new ValidationError(STALE_CANCEL_TAB_MESSAGE, [{ path: ["root"], message: STALE_CANCEL_TAB_MESSAGE }]);
    }
    // BR11 (G4): the version before the status, so a resend after a cancel that ended the PO CANCELLED gets 409.
    if (po.version !== body.expected_version) {
        stalePurchaseOrder();
    }
    if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
        throw new ValidationError(
            "Purchase Order tidak dapat dibatalkan pada status ini",
        );
    }
};

/**
 * The room checks of the cancel (pass 1): validates every cancellation and its allocation deltas in request order and
 * computes the new stored values. It writes nothing, so the request runs it to refuse early and the apply runs it again on the
 * current data (BR23). The caller holds the PO, item, and WO row locks (BR12, N6).
 */
const planCancelRemainder = async (tx: Prisma.TransactionClient, po: LockedPurchaseOrderRow, body: CancelRemainderBody): Promise<CancelRemainderPlan> => {
        const items = await lockPurchaseOrderItems(tx, po.id);
        const itemsBySlug = new Map(items.map((item) => [item.slug, item]));
        const coverageByItem = new Map((await loadSupplierCoverage(tx, [po.id])).map((row) => [row.po_item_id, row]));
        // BR8: the stable order, so a close charges the same WO first that the detail lists first.
        const allocations = await tx.pOWorkOrderAllocation.findMany({
            where: { po_item: { po_id: po.id } },
            orderBy: ALLOCATION_STABLE_ORDER,
        });
        const allocationsByItem = new Map<string, typeof allocations>();
        for (const allocation of allocations) {
            const list = allocationsByItem.get(allocation.po_item_id) ?? [];
            list.push(allocation);
            allocationsByItem.set(allocation.po_item_id, list);
        }

        const itemUpdates: ItemCancelUpdate[] = [];
        const allocationUpdates: AllocationCancelUpdate[] = [];

        for (const [cancellationIndex, cancellation] of (body.cancellations ?? []).entries()) {
            const item = itemsBySlug.get(cancellation.item_slug);
            if (!item)
                throw new NotFoundError(
                    `Item Purchase Order tidak ditemukan: ${cancellation.item_slug}`,
                );

            const itemAllocations = allocationsByItem.get(item.id) ?? [];
            // BR1: the frozen ratio of the locked line, never the unit master; factor 1 without a ratio.
            const ratio = item.item_unit_ratio_n === null || item.item_unit_ratio_d === null
                ? null
                : { n: item.item_unit_ratio_n.toFixed(), d: item.item_unit_ratio_d.toFixed() };

            // Supplier open quantity minus what active Incoming documents reserve and what QC received but did not
            // count yet (receipt flow BR5): both still become coverage, so a cancel cannot take them.
            const lineCoverage = coverageByItem.get(item.id);
            const outstanding = lineCancelRoomQty(lineCoverage, item);
            const cancelQty = new Prisma.Decimal(cancellation.cancel_qty);
            // BR7: a cancel of the whole `open_qty` is a close. BR13: it is refused, before any write, while the room is below it.
            const openQty = lineOpenQty(lineCoverage, item);
            const isClose = cancelQty.equals(openQty);
            if (isClose && outstanding.lessThan(openQty)) {
                const message = closeHeldMessage(cancellation.item_slug);
                throw new ValidationError(message, [{ path: ["cancellations", cancellationIndex, "cancel_qty"], message }]);
            }
            if (cancelQty.greaterThan(outstanding)) {
                throw new ValidationError(
                    `Qty pembatalan melebihi sisa outstanding untuk item ${cancellation.item_slug}`,
                );
            }

            const allocationCancelQty = (
                cancellation.allocation_cancellations ?? []
            ).reduce((sum, a) => sum.plus(a.cancel_qty), new Prisma.Decimal(0));
            const manualCancelQty = new Prisma.Decimal(cancellation.manual_cancel_qty ?? 0);
            // BR9: a close may send the empty split; a non-empty split must add up and is then ignored.
            assertCancellationDistribution({ itemCancelQty: cancelQty, allocationCancelQty, manualCancelQty, isClose });

            itemUpdates.push({
                itemId: item.id,
                newCancelledQty: item.cancelled_qty.plus(
                    cancellation.cancel_qty,
                ),
            });

            if (isClose) {
                // BR7, BR8, BR14, RA1, RB1: the server derives the split over the open allocations in the stable order.
                for (const planned of planCloseAllocationSplit(itemAllocations, cancelQty, ratio).allocations) {
                    allocationUpdates.push({
                        allocationId: planned.allocation.id,
                        newCancelledQty: planned.cancelledQty,
                        newCancelledLineQty: planned.cancelledLineQty,
                    });
                }
                continue;
            }

            // BR6: the manual bucket takes at most the manual part of the line (floor 0), in the line unit.
            const cancelledLineTotal = itemAllocations.reduce((sum, a) => sum.plus(a.cancelled_line_qty), new Prisma.Decimal(0));
            assertManualCancelWithinCapacity(item, cancelledLineTotal, manualCancelQty, cancellation.item_slug);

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
                // BR2, BR3, BR4, BR14: the line-unit running total, converted exactly; a closed allocation is refused.
                const next = applyPartialAllocationCancel(allocation, new Prisma.Decimal(allocCancel.cancel_qty), ratio, allocCancel.work_order_id);
                allocationUpdates.push({
                    allocationId: allocation.id,
                    newCancelledQty: next.cancelledQty,
                    newCancelledLineQty: next.cancelledLineQty,
                });
            }
        }

        return { items, coverageByItem, itemUpdates, allocationUpdates };
};

/**
 * The writes of a cancel of the open quantity (pass 2): the line and allocation updates, the recomputed charges, totals, and
 * status, the version, and the `REMAINDER_CANCELLED` row. Private: it runs only inside `applyCancelRemainder`, in the transaction
 * of its caller, after the room checks of `planCancelRemainder` (R003: the caller's transaction makes the writes atomic).
 */
const writeCancelRemainder = async (
    tx: Prisma.TransactionClient,
    input: { po: LockedPurchaseOrderRow; reason: string; actorEmail: string; plan: CancelRemainderPlan },
): Promise<void> => {
        const { po, actorEmail } = input;
        const { items, coverageByItem, itemUpdates, allocationUpdates } = input.plan;
        const newVersion = po.version + 1;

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
                    Prisma.sql`(${u.allocationId}::text, ${u.newCancelledQty.toFixed(2)}::numeric, ${u.newCancelledLineQty.toFixed(2)}::numeric)`,
            );
            await tx.$executeRaw(Prisma.sql`
                UPDATE "po_work_order_allocations" AS a
                SET cancelled_qty = v.cancelled_qty, cancelled_line_qty = v.cancelled_line_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(allocationRows)}) AS v(id, cancelled_qty, cancelled_line_qty)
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
                reason: input.reason,
                before: { version: po.version, status: po.status },
                after: { version: newVersion, status: finalStatus },
                created_by: actorEmail,
            },
        });
};

/**
 * The effect of a cancel of the open quantity (BR23): the room checks, then the writes of `writeCancelRemainder`. The approve of
 * a `CANCEL_REMAINDER` revision runs it on the stored cancellations. The caller holds the locks of `lockOrderedPurchaseOrders`
 * in one transaction and passes the locked PO row. Returns the PO slug.
 */
export const applyCancelRemainder = async (
    tx: Prisma.TransactionClient,
    input: { po: LockedPurchaseOrderRow; body: CancelRemainderBody; actorEmail: string },
): Promise<string> => {
    const { po, body, actorEmail } = input;
    assertCancelReason(body.reason);
    await assertCancelAllowed(tx, po, body);
    const plan = await planCancelRemainder(tx, po, body);
    await writeCancelRemainder(tx, { po, reason: body.reason, actorEmail, plan });
    return po.slug;
};

/** S11: the cancel key. The scope is the PO, the action `cancel`, and the actor; the hash covers every field but the key (L452). */
const cancelRequestKey = (poId: string, actor: RequestUser, body: CancelRemainderBody & { idempotency_key: string }): DecisionRequestKey => {
    const { idempotency_key: key, ...request } = body;
    return { scope: `po:${poId}:cancel:${actor.id}`, key, hash: hashRequest(request) };
};

export type CancelPurchaseOrderResult = {
    data: ResponsePurchaseOrderDTO & { revision_outcome: PurchaseOrderRevisionOutcomeDTO };
    replayed: boolean;
};

/** The stored first response of the key (the detail and its `revision_outcome`), or `null`; the same key with another body is 409. */
const findCancelReplay = async (tx: Prisma.TransactionClient, key: DecisionRequestKey): Promise<CancelPurchaseOrderResult["data"] | null> => {
    const row = await tx.purchaseOrderDecisionRequest.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: key.scope, idempotency_key: key.key } },
        select: { request_hash: true, response: true },
    });
    if (!row) return null;
    assertSameRequest(row.request_hash, key.hash, "IDEMPOTENCY_CONFLICT");
    const stored = row.response as { revision_outcome?: unknown };
    return { ...ResponsePurchaseOrderSchema.parse(row.response), revision_outcome: PurchaseOrderRevisionOutcomeSchema.parse(stored.revision_outcome) };
};

/**
 * BR23, AC32: the cancel of the open quantity is a request. It stores one `PENDING` `CANCEL_REMAINDER` revision with the
 * cancellations and the `REVISION_REQUESTED` row; no quantity, allocation, term, or version changes. The lock order is N6; the
 * check order and the room checks are those of the old cancel, so a refusal comes at request time with its old code.
 * `applyCancelRemainder` runs at the approve.
 */
export const cancelPurchaseOrder = async (
    slug: string,
    body: CancelRemainderBody & { idempotency_key: string },
    actor: RequestUser,
): Promise<CancelPurchaseOrderResult> => {
    assertCancelReason(body.reason);
    return prisma.$transaction(async (tx): Promise<CancelPurchaseOrderResult> => {
        let locked: Awaited<ReturnType<typeof lockOrderedPurchaseOrders>>;
        try {
            locked = await lockOrderedPurchaseOrders(tx, { actor, action: "order", purchaseOrders: [{ slug }] });
        } catch (error) {
            // The PO left the cancellable statuses (the helper refuses them after the category permission): a replay of the first
            // attempt still answers, then the old order gives the version (409) before the status (422).
            if (!(error instanceof ValidationError)) throw error;
            const po = await lockPurchaseOrder(tx, slug);
            const replay = await findCancelReplay(tx, cancelRequestKey(po.id, actor, body));
            if (replay) return { data: replay, replayed: true };
            await assertCancelAllowed(tx, po, body);
            throw error;
        }
        const po = locked.purchaseOrders[0]!;
        // BR17, S11: the replay lookup comes right after the permission check and the PO lock, before any state rule.
        const key = cancelRequestKey(po.id, actor, body);
        const replay = await findCancelReplay(tx, key);
        if (replay) return { data: replay, replayed: true };
        await assertCancelAllowed(tx, po, body);
        await planCancelRemainder(tx, po, body);
        const revision = await writePendingRevision(tx, { type: "CANCEL_REMAINDER", po, actor, reason: body.reason, request: { cancellations: body.cancellations } });
        const outcome: PurchaseOrderRevisionOutcomeDTO = { revision_slug: revision.slug, type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null };
        const data = { ...(await resolveDetail(po.slug, actor, false, tx)), revision_outcome: outcome };
        await storeDecisionRequest(tx, key, po.id, data);
        return { data, replayed: false };
    });
};
export const replaceDraft = async (
    slug: string,
    // `change_reason` is the optional note of the history row (BR13); the route schema bounds it to 500 characters (S26).
    body: DraftCoreBody & Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version">> & { change_reason?: string | null },
    actor: RequestUser,
    candidateHooks: CandidateDraftHooks | undefined,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    assertDraftLineIdentity(body.items);
    // S26 (T22 F1): the history column is VarChar(500). The route schema bounds it; a direct caller gets the same 400, not a database error.
    if ((body.change_reason ?? "").length > 500) {
        const message = "Catatan perubahan maksimal 500 karakter";
        throw new ValidationError(message, [{ path: ["change_reason"], message }], 400);
    }
    return prisma
        .$transaction(async (tx) => {
            // First statement (BR18), before the PO and Supplier row lock: the same order as the supplier writers.
            await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
            // S05: the category permission before the allocation read and the unit locks (A3-R1-F4); it is checked again after the PO lock.
            await assertCategoryPermissionBeforeLocks(tx, slug, actor, "write");
            // Unit locks (shared, ascending) before the PO row lock (flow.md → Concurrency).
            // The WOs of the stored allocations join the lock set: the replace can remove or lower them, which changes the
            // closed state of their units (B3-R2-F3). The read has no lock; after the PO row lock the gate fails with 409
            // STALE_RM_WORK_ORDER when the draft holds a WO that this set does not cover.
            const storedWorkOrderIds = (await tx.pOWorkOrderAllocation.findMany({ where: { po_item: { po: { slug } } }, select: { work_order_id: true } })).map((row) => row.work_order_id);
            const lockedUnits = await lockUnitsOfWorkOrderIds(tx, [...requestWorkOrderIds(body.items), ...storedWorkOrderIds]);
            const po = await lockPurchaseOrder(tx, slug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
            if (po.status !== "DRAFT")
                throw new ValidationError("Hanya draft yang dapat diganti");
            await assertDraftPaymentTermsMutable(tx, po.id);
            if (po.version !== body.expected_version) {
                stalePurchaseOrder();
            }
            // The gate input: the stored allocations of the draft, read after the PO row lock (kept versus new, PI1).
            const storedAllocations = await readStoredAllocations(tx, po.id);
            // The second read, under the unit locks (flow.md → Lock order, S2-F16): an allocation of a WO outside the locked units
            // joined the draft after the first read. Its unit is not locked, so the transaction ends and the client loads the draft again.
            const lockedWorkOrderIds = new Set((lockedUnits?.refs ?? []).flatMap((ref) => (ref.id === undefined ? [] : [ref.id])));
            if (storedAllocations.some((allocation) => !lockedWorkOrderIds.has(allocation.work_order_id))) stalePurchaseOrder();

            // BR13: the state before the write, read under the PO row lock; the lines are deleted and written again below.
            const previous = (await readDraftSnapshots(tx, [po.id])).get(po.id) as DraftSnapshot;
            const existingItems = await tx.purchaseOrderItem.findMany({
                where: { po_id: po.id },
                select: { item_id: true, unit_id: true, item_unit_ratio_n: true, item_unit_ratio_d: true },
            });
            // BR8: a line that keeps its item and unit keeps its stored ratio, also after a conversion edit.
            const keptRatios = new Map<string, RatioText>();
            for (const line of existingItems) {
                if (line.item_id !== null && line.unit_id !== null && line.item_unit_ratio_n !== null && line.item_unit_ratio_d !== null) {
                    keptRatios.set(`${line.item_id}:${line.unit_id}`, { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() });
                }
            }
            const { itemsById, itemSuppliersByItemId, unitNamesById, lockedSupplier } =
                await lockDraftResources(tx, body, { id: po.supplier_id }, existingItems.flatMap((item) => (item.item_id === null ? [] : [item.item_id])));
            if (lockedSupplier.deleted_at !== null) {
                throw new NotFoundError("Supplier tidak ditemukan");
            }
            assertPurchaseOrderPermission(actor, lockedSupplier, "write");
            // A sent destination_warehouse_slug is ignored; an old PO keeps its stored destination (BR7, plan N5).
            if (body.supplier_slug !== lockedSupplier.slug) {
                throw new ValidationError(
                    "Supplier pada draft tidak dapat diubah",
                    [{ path: ["supplier_slug"], message: "Supplier pada draft tidak dapat diubah" }],
                );
            }
            // BR12: old and new allocation WOs in one id-ordered lock, after the RM and warehouse locks and
            // before the candidate hook, which locks its chosen WO again (already held, so no new wait).
            // The hook first made a merge hold a higher WO before the lower ones (CODE be-s2 F1, D14).
            const lockedWorkOrders = await lockAllocatedWorkOrders(tx, po.id, requestWorkOrderIds(body.items));
            // BR28 runs inside the gate, after a new-flow WO answered FLOW_UNIT and before a finished legacy unit answers LEGACY_CLOSED
            // (A3-R1-F3); it comes before the date and quantity rules.
            await assertAllocationStage(
                tx, lockedUnits, { request: requestAllocations(body), stored: storedAllocations }, body.items, { itemsById, lockedRows: lockedWorkOrders },
                () => assertRecommendationAllocationsKept(storedAllocations, requestAllocations(body)),
            );
            await candidateHooks?.assert(tx);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
            const poCurrency = body.currency ?? lockedSupplier.currency;
            const { exchangeRate, exchangeRateDate } = resolvePurchaseExchangeRate({
                currency: poCurrency,
                clientExchangeRate: body.exchange_rate,
                clientExchangeRateDate: body.exchange_rate_date ?? null,
            });
            assertPurchaseExchangeRate(exchangeRate);

            // BR15: "Other edits of the draft stay allowed": only a new or changed allocation needs an APPROVED WO.
            const workOrderInfos = await collectWorkOrders(tx, lockedWorkOrders, body.items, allocationGateTargets({ request: requestAllocations(body), stored: storedAllocations }));
            // BR12, BR28: a kept Recommendation allocation keeps its APPROVER row and its Priority snapshot.
            const validated = withRecommendationColumns(
                validateDraftItems(
                    body,
                    { itemsById, itemSuppliersByItemId, unitNamesById, keptRatios },
                    workOrderInfos,
                ),
                storedAllocations,
            );
            // BR5, AC34: the read Priority of a kept allocation is its snapshot, so the check runs after the columns are copied.
            assertWorkOrderLinePriority(validated);
            // BR8: a replace without `po_date` keeps the stored date.
            const poDate = body.po_date ?? po.po_date;
            const source = derivePurchaseOrderSource(
                validated.map((item) => ({
                    ordered: item.itemUnitQty.toFixed(),
                    allocated: item.allocations
                        .reduce(
                            (sum, allocation) => sum.plus(allocation.allocated_qty),
                            new Prisma.Decimal(0),
                        )
                        .toFixed(),
                })),
            );
            // BR2, BR3 (T7): the PO date must fit the WO months before any other rule of the new draft.
            assertPurchaseOrderDateAllowed(
                [...workOrderInfos.values()].map((info) => workOrderMonthKey(info.month, info.year)),
                poDate,
            );
            if (source !== "MANUAL") {
                // BR26: the lines that hold a Recommendation allocation are outside the one-active-PO rule.
                await assertNoActivePoLineForItem(
                    tx,
                    linesOutsideRecommendation(validated).map((item) => item.item.id),
                    poDate,
                    po.id,
                );
            }
            const workOrderIds = [...workOrderInfos.keys()];
            const reserved = await fetchReservedByWorkOrder(
                tx,
                workOrderIds,
                po.id,
            );
            // BB74 (BR15, AC21): a WO in revision (not APPROVED) keeps only unchanged allocations here, because a new or raised one
            // already failed in `collectWorkOrders`. Its row quantity is the new, not yet approved value, so the check skips it.
            // The approved quantity stays the limit until the revision is approved and draft-adjust cuts the allocation.
            const notApproved = new Set(lockedWorkOrders.filter((row) => row.status !== "APPROVED").map((row) => row.id));
            for (const [workOrderId, info] of workOrderInfos) {
                if (notApproved.has(workOrderId)) continue;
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
            // BR21: a line of the same item and unit keeps its slug through the replace, so an open correction
            // still finds its line at resubmit (the slug names the line, not the row id).
            const previousSlugs = new Map((await tx.purchaseOrderItem.findMany({
                where: { po_id: po.id, item_id: { not: null }, unit_id: { not: null } },
                select: { slug: true, item_id: true, unit_id: true },
            })).map((row) => [`${row.item_id}:${row.unit_id}`, row.slug] as const));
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
                    po_date: new Date(poDate),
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
                previousSlugs,
            );
            await writeManualPriorities(tx, po.id, validated);
            await createChargesAndPaymentTerms(tx, po.id, totals.resolvedCharges, terms);
            // BR13, S02, D12: one DRAFT_UPDATED row after the version-guarded update, only when a value changed.
            await recordDraftChange(tx, {
                poId: po.id, createdBy: actorEmail, reason: body.change_reason ?? null, previous,
                current: (await readDraftSnapshots(tx, [po.id])).get(po.id) as DraftSnapshot, version: po.version + 1,
            });
            await candidateHooks?.afterWrite(tx, po.id);

            return po.slug;
        })
        .then((resultSlug) => resolveDetail(resultSlug, actor, false));
};
