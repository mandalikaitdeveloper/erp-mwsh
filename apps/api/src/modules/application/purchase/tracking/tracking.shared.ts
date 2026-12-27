import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO, QCAttachmentDocumentTypeDTO, QCDestinationKindDTO, QCIncomingStatusDTO } from "@erp/shared/enums";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../types/index.js";
import { derivePurchaseOrderCategory, lineItemIdentity } from "../internal/purchase-order.shared.js";
import { jakartaDay, overdueDaysOf } from "../../../../lib/business-day.js";
import { shipmentRoomQty, type SupplierCoverageRow } from "../../../../lib/purchase-coverage/coverage.js";
import { mapCountBoxes } from "../../qc/incoming/internal/incoming-count-view.shared.js";
import { distinctFlags, quantityFlagOf, type ShipmentLotRow } from "./tracking-quantity-flag.shared.js";
import { batchNosInDelivery, shippableByBatches, summarizeBatches, type BatchFacts } from "./production-batch.shared.js";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_CHANGE_OPERATION,
    PURCHASE_TRACKING_CHANGE_TARGET,
    type ResponsePurchaseTrackingBatchDTO,
    type ResponsePurchaseTrackingChangeDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingItemDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingRemarkDTO,
    type ResponsePurchaseTrackingRowDTO,
    type ResponsePurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingTotalDTO,
} from "./tracking.schema.js";

// Pure read calculations of Purchase Order Tracking (docs/modules/purchase/tracking/data.md → Read calculations).
// No database access: the service loads the facts and these functions combine them.

type TrackingStatus = ResponsePurchaseTrackingRowDTO["status"];

export const isActiveStatus = (status: string): boolean => (PURCHASE_TRACKING_ACTIVE_STATUS as readonly string[]).includes(status);

/** "+ 0" turns a negative zero into 0 on the wire. */
export const toQty = (value: Prisma.Decimal): number => Number(value.toFixed(2)) + 0;

const ZERO = new Prisma.Decimal(0);
const positive = (value: Prisma.Decimal): Prisma.Decimal => (value.isNegative() ? ZERO : value);

export const canWriteTracking = (actor: Pick<RequestUser, "is_system" | "perms">): boolean =>
    actor.is_system || actor.perms.includes(PERMISSIONS.purchase.trackingWrite);

/** EDIT on an active PO, CORRECTION on a completed one, READ_ONLY on a cancelled PO or without the write grant. */
export const trackingCapabilities = (
    status: string,
    actor: Pick<RequestUser, "is_system" | "perms">,
): ResponsePurchaseTrackingDetailDTO["capabilities"] => {
    if (status === "CANCELLED" || !canWriteTracking(actor)) return { mode: "READ_ONLY", can_write: false };
    return { mode: status === "RECEIVED" ? "CORRECTION" : "EDIT", can_write: true };
};

/** Per-shipment flags. An open shipment has no actual arrival; a history PO shows recorded facts only. */
export const shipmentFlags = (
    shipment: { eta_date: Date | null; arrived_on: Date | null },
    poStatus: string,
    now: Date,
): Pick<ResponsePurchaseTrackingShipmentDTO, "overdue_days" | "missing_eta"> => {
    const open = isActiveStatus(poStatus) && shipment.arrived_on === null;
    return {
        overdue_days: open ? overdueDaysOf(shipment.eta_date, jakartaDay(now)) : null,
        missing_eta: open && shipment.eta_date === null,
    };
};

/** The select of the item identity of one PO line: the line unit, the frozen ratio, the snapshots, the item and its unit (BR18). */
export const lineIdentitySelect = {
    unit_id: true,
    item_unit_ratio_n: true,
    item_unit_ratio_d: true,
    rm_code_snapshot: true,
    rm_name_snapshot: true,
    rm_uom_snapshot: true,
    item: { select: { id: true, sku: true, type: true, unit: { select: { id: true, name: true } } } },
    unit: { select: { id: true, name: true } },
} satisfies Prisma.PurchaseOrderItemSelect;
export type LineIdentityRow = Prisma.PurchaseOrderItemGetPayload<{ select: typeof lineIdentitySelect }>;

/**
 * BR18, BR26: the item fields of one row of an item line. `quantity` is in the line unit; `item_unit_qty` is that
 * quantity in the item unit. The SKU and the name come from the line snapshot (the same source as the PO detail).
 * An old row (no item) has no such fields: the caller never passes one.
 */
export const lineItemFields = (line: LineIdentityRow, quantity: Prisma.Decimal) => {
    if (line.item === null || line.unit === null || line.item_unit_ratio_n === null || line.item_unit_ratio_d === null) {
        throw new Error("PO line has no item identity");
    }
    const identity = lineItemIdentity(
        { id: line.item.id, type: line.item.type, unit: line.item.unit, sku: line.rm_code_snapshot ?? line.item.sku, name: line.rm_name_snapshot },
        { id: line.unit.id, name: line.rm_uom_snapshot ?? line.unit.name },
        { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() },
        quantity,
    );
    return {
        item: identity.item,
        unit_id: identity.unit.id,
        item_unit_ratio: identity.item_unit_ratio,
        item_unit: identity.item_unit,
        item_unit_qty: toQty(identity.item_unit_qty),
    };
};

export type TrackingItemRow = LineIdentityRow & {
    id: string;
    slug: string;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
};

export type TrackingPoRow = {
    id: string;
    slug: string;
    po_number: string | null;
    status: TrackingStatus;
    payment_status: ResponsePurchaseTrackingRowDTO["payment_status"];
    po_date: Date;
    expected_delivery_date: Date | null;
    supplier: { slug: string; name: string; source: "LOCAL" | "IMPORT"; is_fragrance: boolean };
    items: TrackingItemRow[];
};

export type TrackingProductionRow = {
    po_item_id: string;
    stage: ResponsePurchaseTrackingProductionDTO["stage"];
    planned_start_date: Date | null;
    planned_finish_date: Date | null;
    production_days: number | null;
    check_required: boolean;
    actual_start_date: Date | null;
    actual_finish_date: Date | null;
    blocker_note: string | null;
    revision: number;
    updated_by: string;
    updated_at: Date;
};

/** One production batch row (production batches plan, PB-BR1). */
export type TrackingBatchRow = BatchFacts & {
    id: string;
    slug: string;
    po_item_id: string;
    stage: ResponsePurchaseTrackingProductionDTO["stage"];
    revision: number;
    updated_by: string;
    updated_at: Date;
};

export type TrackingRemarkRow = { remark: string; version: number; updated_by: string; updated_at: Date };

export const toRemark = (row: TrackingRemarkRow): ResponsePurchaseTrackingRemarkDTO => ({
    text: row.remark,
    version: row.version,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
});

/** Facts of one PO that live outside the PO row: tracking records, confirmed quantities and supplier coverage. */
export type TrackingFacts = {
    hasShipments: boolean;
    shippedByItem: ReadonlyMap<string, Prisma.Decimal>;
    // Quantity per PO Item of the shipments that have not arrived, planned or confirmed (BR31).
    openShippedByItem: ReadonlyMap<string, Prisma.Decimal>;
    // Open shipments (no actual arrival) reduced per PO: the earliest ETA and whether one has no ETA.
    earliestOpenEta: Date | null;
    hasOpenWithoutEta: boolean;
    // ATA of the PO list column: the latest receive date of its shipments (BR18). Null without a received shipment.
    latestArrivedOn: Date | null;
    // The PO remark (`Keterangan`, BR21); null when no row exists.
    remark: TrackingRemarkRow | null;
    productions: ReadonlyMap<string, TrackingProductionRow>;
    // The batches of each PO Item by batch number (production batches plan).
    batches: ReadonlyMap<string, readonly TrackingBatchRow[]>;
    coverage: ReadonlyMap<string, SupplierCoverageRow>;
    // PO items with a counted shipment below its shipped quantity (lot-inspection BR30).
    shortItemIds: ReadonlySet<string>;
};

export const emptyFacts = (): TrackingFacts => ({
    hasShipments: false,
    shippedByItem: new Map(),
    openShippedByItem: new Map(),
    earliestOpenEta: null,
    hasOpenWithoutEta: false,
    latestArrivedOn: null,
    remark: null,
    productions: new Map(),
    batches: new Map(),
    coverage: new Map(),
    shortItemIds: new Set(),
});

/**
 * Shippable quantity of a PO Item (BR31): the shipment room (lot-inspection BR27) minus the quantities of the other
 * shipments of that PO Item that have not arrived, never below zero. One rule for the detail read and the write check.
 */
export const shippableQty = (
    coverage: Parameters<typeof shipmentRoomQty>[0],
    otherOpenShipped: Prisma.Decimal | undefined,
): Prisma.Decimal => positive(shipmentRoomQty(coverage).minus(otherOpenShipped ?? ZERO));

export const categoryOfPo = (po: Pick<TrackingPoRow, "supplier">): PurchaseOrderCategoryDTO =>
    derivePurchaseOrderCategory(po.supplier);

/** A history PO without a shipment record has no shipment data; an active PO starts from zero shipped. */
export const shipmentDataAvailable = (po: Pick<TrackingPoRow, "status">, facts: TrackingFacts): boolean =>
    isActiveStatus(po.status) || facts.hasShipments;

export const toProduction = (poItemSlug: string, row: TrackingProductionRow): ResponsePurchaseTrackingProductionDTO => ({
    po_item_slug: poItemSlug,
    stage: row.stage,
    planned_start_date: row.planned_start_date,
    planned_finish_date: row.planned_finish_date,
    production_days: row.production_days,
    check_required: row.check_required,
    actual_start_date: row.actual_start_date,
    actual_finish_date: row.actual_finish_date,
    blocker_note: row.blocker_note,
    revision: row.revision,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
});

export const toBatch = (row: Pick<TrackingBatchRow, "slug" | "batch_no" | "quantity" | "stage" | "planned_start_date" | "planned_finish_date" | "production_days" | "check_required" | "actual_start_date" | "actual_finish_date" | "blocker_note" | "revision" | "updated_by" | "updated_at">, inDelivery = false): ResponsePurchaseTrackingBatchDTO => ({
    slug: row.slug,
    batch_no: row.batch_no,
    quantity: toQty(row.quantity),
    stage: row.stage,
    planned_start_date: row.planned_start_date,
    planned_finish_date: row.planned_finish_date,
    production_days: row.production_days,
    check_required: row.check_required,
    actual_start_date: row.actual_start_date,
    actual_finish_date: row.actual_finish_date,
    blocker_note: row.blocker_note,
    in_delivery: inDelivery,
    revision: row.revision,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
});

type ItemQuantities = {
    net: Prisma.Decimal;
    shipped: Prisma.Decimal | null;
    remaining: Prisma.Decimal | null;
    excess: Prisma.Decimal | null;
    received: Prisma.Decimal;
    open: Prisma.Decimal;
};

const quantitiesOf = (po: TrackingPoRow, item: TrackingItemRow, facts: TrackingFacts): ItemQuantities => {
    const net = positive(item.ordered_qty.minus(item.cancelled_qty));
    const coverage = facts.coverage.get(item.id);
    const base = { net, received: positive(coverage?.supplier_received_qty ?? ZERO), open: coverage?.open_qty ?? net };
    if (!shipmentDataAvailable(po, facts)) return { ...base, shipped: null, remaining: null, excess: null };
    const shipped = facts.shippedByItem.get(item.id) ?? ZERO;
    // BR17: cancellation zeroes the net quantity, so a cancelled PO shows no excess shipped quantity.
    const excess = po.status === "CANCELLED" ? ZERO : positive(shipped.minus(net));
    return { ...base, shipped, remaining: positive(net.minus(shipped)), excess };
};

const nullableQty = (value: Prisma.Decimal | null): number | null => (value ? toQty(value) : null);

export const buildItems = (po: TrackingPoRow, facts: TrackingFacts): ResponsePurchaseTrackingItemDTO[] =>
    po.items.map((item) => {
        const quantities = quantitiesOf(po, item, facts);
        const production = facts.productions.get(item.id);
        const batches = facts.batches.get(item.id) ?? [];
        const totals = summarizeBatches(batches, quantities.net);
        // PB-BR3: the BR31 room minus the quantity that is not finished yet.
        const shippable = shippableQty(facts.coverage.get(item.id), facts.openShippedByItem.get(item.id));
        // PB-BR7: the quantity that left production (net minus the BR31 room) fills the finished batches in batch number order.
        const inDelivery = batchNosInDelivery(batches, positive(quantities.net.minus(shippable)));
        return {
            slug: item.slug,
            // BR18, N8: the item fields of the line; the RM object and the paired FG are not sent.
            ...lineItemFields(item, quantities.net),
            unit: item.rm_uom_snapshot,
            ordered_qty: toQty(item.ordered_qty),
            cancelled_qty: toQty(item.cancelled_qty),
            net_ordered_qty: toQty(quantities.net),
            shipped_qty: nullableQty(quantities.shipped),
            remaining_to_ship_qty: nullableQty(quantities.remaining),
            excess_shipped_qty: nullableQty(quantities.excess),
            received_qty: toQty(quantities.received),
            supplier_open_qty: toQty(quantities.open),
            // The other two of the four quantities, from the same coverage row (BR15).
            in_qc_qty: toQty(facts.coverage.get(item.id)?.hold_qty ?? ZERO),
            open_qty: toQty(quantities.open),
            shippable_qty: toQty(shippableByBatches({ room: shippable, net: quantities.net, finished: totals.finished_qty })),
            production: production ? toProduction(item.slug, production) : null,
            quantity_flag: quantityFlagOf(po.status, facts.coverage.get(item.id), { shippable, short: facts.shortItemIds.has(item.id) }),
            count_surplus_qty: toQty(facts.coverage.get(item.id)?.count_surplus_qty ?? ZERO),
            batches: batches.map((batch) => toBatch(batch, inDelivery.has(batch.batch_no))),
            finished_qty: toQty(totals.finished_qty),
            unallocated_qty: toQty(totals.unallocated_qty),
        };
    });

/** Totals per unit, summed over the items of the PO. Shipment-derived totals stay null when shipment data is unavailable. */
export const buildTotals = (po: TrackingPoRow, facts: TrackingFacts): ResponsePurchaseTrackingTotalDTO[] => {
    const byUnit = new Map<string | null, ItemQuantities[]>();
    for (const item of po.items) {
        const unit = item.rm_uom_snapshot;
        byUnit.set(unit, [...(byUnit.get(unit) ?? []), quantitiesOf(po, item, facts)]);
    }
    const sum = (rows: ItemQuantities[], pick: (row: ItemQuantities) => Prisma.Decimal): Prisma.Decimal =>
        rows.reduce((total, row) => total.plus(pick(row)), ZERO);
    const sumNullable = (rows: ItemQuantities[], pick: (row: ItemQuantities) => Prisma.Decimal | null): number | null =>
        rows.some((row) => pick(row) === null) ? null : toQty(sum(rows, (row) => pick(row) ?? ZERO));
    return [...byUnit.entries()]
        .sort(([a], [b]) => (a ?? "").localeCompare(b ?? ""))
        .map(([unit, rows]) => ({
            unit,
            ordered_qty: toQty(sum(rows, (row) => row.net)),
            shipped_qty: sumNullable(rows, (row) => row.shipped),
            remaining_to_ship_qty: sumNullable(rows, (row) => row.remaining),
            excess_shipped_qty: sumNullable(rows, (row) => row.excess),
            received_qty: toQty(sum(rows, (row) => row.received)),
            supplier_open_qty: toQty(sum(rows, (row) => row.open)),
        }));
};

export const buildRow = (po: TrackingPoRow, facts: TrackingFacts, now: Date): ResponsePurchaseTrackingRowDTO => {
    const active = isActiveStatus(po.status);
    const today = jakartaDay(now);
    // The earliest open ETA is both the next ETA and the longest overdue shipment.
    const nextEta = active ? facts.earliestOpenEta : null;
    const overdue = overdueDaysOf(nextEta, today);
    const items = buildItems(po, facts);
    const followUp: ResponsePurchaseTrackingRowDTO["follow_up"] = [];
    if (active) {
        if (overdue !== null) followUp.push("OVERDUE_ARRIVAL");
        if ([...facts.productions.values()].some((production) => production.blocker_note !== null)) followUp.push("PRODUCTION_BLOCKER");
    }
    return {
        slug: po.slug,
        po_number: po.po_number,
        category: categoryOfPo(po),
        status: po.status,
        payment_status: po.payment_status,
        supplier: { slug: po.supplier.slug, name: po.supplier.name },
        po_date: po.po_date,
        tracking_available: active || facts.hasShipments || facts.productions.size > 0,
        next_eta_date: nextEta,
        // BR18: ETA = the earliest ETA of the open shipments, ATA = the latest receive date. Null shows "-".
        eta_date: nextEta,
        ata_date: facts.latestArrivedOn,
        remark: facts.remark ? toRemark(facts.remark) : null,
        overdue_days: overdue,
        missing_eta: active && facts.hasOpenWithoutEta,
        follow_up: followUp,
        quantity_flags: distinctFlags(items.map((item) => item.quantity_flag)),
        totals: buildTotals(po, facts),
    };
};

export const buildDetail = (
    po: TrackingPoRow,
    facts: TrackingFacts,
    actor: Pick<RequestUser, "is_system" | "perms">,
    now: Date,
): ResponsePurchaseTrackingDetailDTO => ({
    ...buildRow(po, facts, now),
    expected_delivery_date: po.expected_delivery_date,
    shipment_data_available: shipmentDataAvailable(po, facts),
    items: buildItems(po, facts),
    capabilities: trackingCapabilities(po.status, actor),
});

// ─── Write helpers ───────────────────────────────────────────────────────────
/** A YYYY-MM-DD request date as the UTC-midnight value of a DATE column; null clears a field. */
export const dayOrNull = (value: string | null | undefined): Date | null => (value ? new Date(`${value}T00:00:00.000Z`) : null);

const dayText = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

// The production snapshot is shared with the automatic start (purchase/internal), which the payment feature calls.
export { productionSnapshot } from "../internal/tracking-auto-start.shared.js";

export type ShipmentAllocation = { po_item_slug: string; quantity: Prisma.Decimal };

/** Journal snapshot of a shipment with its allocation set (D11: a correction keeps the previous set). */
export const shipmentSnapshot = (
    row: Pick<TrackingShipmentRow, "slug" | "transport_method" | "reference" | "shipped_on" | "eta_date" | "transit_days" | "arrived_on" | "revision">,
    allocations: readonly ShipmentAllocation[],
): Record<string, string | number | null | Array<{ po_item_slug: string; quantity: number }>> => ({
    // The shipment slug names the changed record in the read DTOs; older snapshots do not carry it.
    shipment_slug: row.slug,
    transport_method: row.transport_method,
    reference: row.reference,
    shipped_on: dayText(row.shipped_on),
    eta_date: dayText(row.eta_date),
    transit_days: row.transit_days,
    arrived_on: dayText(row.arrived_on),
    revision: row.revision,
    items: allocations.map((allocation) => ({ po_item_slug: allocation.po_item_slug, quantity: toQty(allocation.quantity) })),
});

// ─── Shipment and change rows ────────────────────────────────────────────────
/** The linked incoming as the shipment selects read it: SJ data, destinations, and active documents in one query (D09). */
export type TrackingIncomingRow = {
    slug: string;
    incoming_number: string;
    status: QCIncomingStatusDTO;
    version?: number;
    delivery_note_number?: string | null;
    delivery_note_date?: Date | null;
    // final-decision BR67: the stored mark of an internal SJ number (I22), read with delivery_note_number in the same select (D09).
    delivery_note_number_internal?: boolean;
    items?: Array<{
        destination_kind: QCDestinationKindDTO | null;
        destination_warehouse: { slug: string; name: string } | null;
        // N9: an item row names its PO item through the item relation `po_item`; the relation is nullable in the schema.
        po_item: { slug: string } | null;
        lots: ShipmentLotRow[];
    }>;
    attachments?: Array<{ slug: string; original_name: string; document_type: QCAttachmentDocumentTypeDTO; size_bytes: number }>;
};

export type TrackingShipmentRow = {
    slug: string;
    note?: string | null;
    transport_method: string;
    reference: string | null;
    shipped_on: Date | null;
    eta_date: Date | null;
    transit_days: number | null;
    arrived_on: Date | null;
    revision: number;
    created_by: string;
    updated_by: string;
    created_at: Date;
    updated_at: Date;
    qc_incoming?: TrackingIncomingRow | null;
    items: Array<{
        quantity: Prisma.Decimal;
        // An item line carries the item fields (BR18).
        po_item: LineIdentityRow & { slug: string };
    }>;
};

/** Shipment room (lot-inspection BR27) of each PO item by slug, from the one coverage source. */
export const shipmentRoomBySlug = (
    items: ReadonlyArray<{ id: string; slug: string }>,
    coverage: readonly SupplierCoverageRow[],
): Map<string, Prisma.Decimal> => {
    const byItemId = new Map(coverage.map((row) => [row.po_item_id, row]));
    return new Map(items.map((item) => [item.slug, shipmentRoomQty(byItemId.get(item.id))]));
};

/** The download route of an incoming document; the web asks it for the short-lived signed link. */
const documentUrl = (incomingSlug: string, attachmentSlug: string): string =>
    `/api/app/qc/attachment/INCOMING/${encodeURIComponent(incomingSlug)}/${encodeURIComponent(attachmentSlug)}/download`;

/** The shipment destination: the warehouse of the RM items of the linked incoming; null without an incoming (BR12). */
const shipmentDestinationOf = (incoming: TrackingIncomingRow | null | undefined): { slug: string; name: string } | null => {
    const warehouse = incoming?.items?.find((item) => item.destination_kind === "RM")?.destination_warehouse;
    return warehouse ? { slug: warehouse.slug, name: warehouse.name } : null;
};

/** A per-item destination exists only for the FG option of an FG item line (BR13); otherwise the shipment destination applies. */
const itemDestinationOf = (
    incoming: TrackingIncomingRow | null | undefined,
    poItemSlug: string,
): { slug: string; name: string; kind: QCDestinationKindDTO } | null => {
    const item = incoming?.items?.find((row) => row.po_item?.slug === poItemSlug);
    return item?.destination_kind === "FG" && item.destination_warehouse
        ? { slug: item.destination_warehouse.slug, name: item.destination_warehouse.name, kind: "FG" }
        : null;
};

type ShipmentRowItem = TrackingShipmentRow["items"][number];

/** BR18: the item fields of a shipment item. The caller passes item lines only (the shipment read of an old-row PO is 404, N14). */
const itemShipmentFields = (item: ShipmentRowItem) => lineItemFields(item.po_item, item.quantity);

/**
 * Count result of one item in one shipment (lot-inspection BR32, BR33): null before Terima Fisik. Hasil hitung and Selisih
 * (Hasil hitung − Dikirim) stay null until every active lot is counted.
 */
const countResultOf = (
    shippedQty: Prisma.Decimal,
    lots: readonly ShipmentLotRow[],
): NonNullable<ResponsePurchaseTrackingShipmentDTO["items"][number]["count_result"]> => {
    const sum = (pick: (lot: ShipmentLotRow) => Prisma.Decimal): Prisma.Decimal => lots.reduce((total, lot) => total.plus(pick(lot)), ZERO);
    const counted = lots.length > 0 && lots.every((lot) => lot.counted_at !== null) ? sum((lot) => lot.accepted_qty) : null;
    return {
        received_qty: toQty(sum((lot) => lot.received_qty)),
        counted_qty: nullableQty(counted),
        difference_qty: nullableQty(counted && counted.minus(shippedQty)),
        lots: lots.flatMap((lot) => {
            const count = lot.counts[0];
            return count
                ? [{
                    lot_code: lot.lot_code,
                    note: mapCountBoxes(count).note,
                    opened_box_reason: count.opened_box_reason,
                    over_receipt_reason: count.receipt_correction?.over_receipt_reason ?? null,
                }]
                : [];
        }),
    };
};

/**
 * `arrivalRoom` (PO item slug → shipment room, lot-inspection BR27) adds `arrival_room_qty` to every item for the Tandai Tiba
 * dialog. Write paths that return their own result leave it out. The count result is null before `Terima Fisik` (BR32).
 */
export const toShipment = (
    poSlug: string,
    poStatus: string,
    row: TrackingShipmentRow,
    now: Date,
    arrivalRoom?: ReadonlyMap<string, Prisma.Decimal>,
): ResponsePurchaseTrackingShipmentDTO => shipmentOf(poSlug, poStatus, row, now, arrivalRoom);

const shipmentOf = (
    poSlug: string,
    poStatus: string,
    row: TrackingShipmentRow,
    now: Date,
    arrivalRoom?: ReadonlyMap<string, Prisma.Decimal>,
) => ({
    slug: row.slug,
    po_slug: poSlug,
    transport_method: row.transport_method,
    reference: row.reference,
    shipped_on: row.shipped_on,
    eta_date: row.eta_date,
    transit_days: row.transit_days,
    arrived_on: row.arrived_on,
    is_shipped: row.shipped_on !== null,
    ...shipmentFlags(row, poStatus, now),
    revision: row.revision,
    qc_incoming: row.qc_incoming
        ? {
            slug: row.qc_incoming.slug,
            code: row.qc_incoming.incoming_number,
            incoming_number: row.qc_incoming.incoming_number,
            status: row.qc_incoming.status,
            ...(row.qc_incoming.version !== undefined && { version: row.qc_incoming.version }),
        }
        : null,
    note: row.note ?? null,
    delivery_note_number: row.qc_incoming?.delivery_note_number ?? null,
    delivery_note_date: row.qc_incoming?.delivery_note_date ?? null,
    delivery_note_number_internal: row.qc_incoming?.delivery_note_number_internal ?? false,
    destination: shipmentDestinationOf(row.qc_incoming),
    documents: (row.qc_incoming?.attachments ?? []).map((file) => ({
        slug: file.slug,
        file_name: file.original_name,
        document_type: file.document_type,
        size: file.size_bytes,
        url: documentUrl(row.qc_incoming!.slug, file.slug),
    })),
    // arrived_on is the ATA, the receive date of Terima Fisik (BR16); the web locks the sheet on it (BR6).
    is_received: row.arrived_on !== null,
    // PU4 BR11: an open shipment (before Terima Fisik) without an active Packing List file, e.g. a legacy Surat Jalan only shipment.
    missing_packing_list: row.arrived_on === null && (!row.qc_incoming || row.qc_incoming.status === "AWAITING_RECEIPT") &&
        !(row.qc_incoming?.attachments ?? []).some((file) => file.document_type === "PACKING_LIST"),
    items: row.items.map((item) => {
        const lots = row.qc_incoming?.items?.find((entry) => entry.po_item?.slug === item.po_item.slug)?.lots;
        return {
            po_item_slug: item.po_item.slug,
            unit: item.po_item.rm_uom_snapshot,
            quantity: toQty(item.quantity),
            ...(arrivalRoom && { arrival_room_qty: toQty(arrivalRoom.get(item.po_item.slug) ?? ZERO) }),
            count_result: row.arrived_on !== null && lots ? countResultOf(item.quantity, lots) : null,
            destination: itemDestinationOf(row.qc_incoming, item.po_item.slug),
            ...itemShipmentFields(item),
        };
    }),
    created_by: row.created_by,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

export type TrackingChangeRow = {
    id: string;
    target: string;
    target_id: string;
    operation: string;
    created_by: string;
    act_as_target_email: string | null;
    reason: string | null;
    before: Prisma.JsonValue | null;
    after: Prisma.JsonValue;
    created_at: Date;
};

const asRecord = (value: Prisma.JsonValue | null): Record<string, unknown> | null =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? { ...value } : null;

// A stored event is an audit fact: the pair of target and operation must be one the service writes. A value outside
// the pair fails as a plain Error (a logged, generic 500) instead of being shown as another event (D13, H04).
const OPERATIONS_OF_TARGET: Record<ResponsePurchaseTrackingChangeDTO["target"], readonly ResponsePurchaseTrackingChangeDTO["operation"][]> = {
    PRODUCTION: ["SET", "AUTO_START"],
    SHIPMENT: ["CREATE", "UPDATE"],
    REMARK: ["SET"],
    PRODUCTION_BATCH: ["CREATE", "SET", "DELETE"],
    PO_ETA: ["SET", "UPDATE"],
};

const eventOf = (row: Pick<TrackingChangeRow, "id" | "target" | "operation">): Pick<ResponsePurchaseTrackingChangeDTO, "target" | "operation"> => {
    const target = PURCHASE_TRACKING_CHANGE_TARGET.find((candidate) => candidate === row.target);
    const operation = PURCHASE_TRACKING_CHANGE_OPERATION.find((candidate) => candidate === row.operation);
    if (!target || !operation || !OPERATIONS_OF_TARGET[target].includes(operation)) {
        throw new Error(`Invalid stored tracking change event (id ${row.id})`);
    }
    return { target, operation };
};

/** The journal row without its stored response and request hash, which stay internal. */
export const toChange = (row: TrackingChangeRow): ResponsePurchaseTrackingChangeDTO => ({
    id: row.id,
    ...eventOf(row),
    target_id: row.target_id,
    actor_email: row.created_by,
    act_as_target_email: row.act_as_target_email,
    reason: row.reason,
    before: asRecord(row.before),
    after: asRecord(row.after) ?? {},
    created_at: row.created_at,
});
