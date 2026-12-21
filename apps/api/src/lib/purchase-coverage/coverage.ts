import { Prisma } from "@prisma/client";
import type { PurchaseItemQuantitiesDTO } from "@erp/shared/purchase/po/item-quantities.schema";
import { ConflictError } from "../errors.js";
import {
    derivePurchaseOrderStatusFromCoverage,
    deriveSupplierCoverage,
    type PurchaseOrderCoverageStatus,
} from "./coverage.utils.js";
import { PURCHASE_DOCUMENT_SEQUENCE_MAX, formatPurchaseDocumentNumber } from "./document-number.js";

// One supplier coverage reader for Purchase, QC, and forecast open-PO (contract §11).
// Receipts and count corrections are aggregated separately per PO item before any join,
// so two receipt items and two corrections never multiply each other.
// Receipt flow (BR3, BR4, BR12): the receipt item of a lot of a COUNT incoming is the physical receipt only. It carries
// the HOLD posting and adds no supplier coverage; its REVERSAL adds none either. A COUNT incoming earns coverage at the
// QC count through a COUNT correction. A LEGACY incoming keeps its receipt item as coverage.

/** Minimal client: a PrismaClient, a transaction client, or a forecast read client all fit without a cast. */
export type SupplierCoverageDb = Pick<Prisma.TransactionClient, "$queryRaw">;

/**
 * CTE chain for set-based readers. `items` names a CTE with the columns id, ordered_qty, and cancelled_qty.
 * The chain adds supplier_coverage(po_item_id, net_receipt_qty, net_missing_qty, net_correction_qty,
 * supplier_received_qty, open_qty). Callers pass a constant identifier, never request input.
 */
export const supplierCoverageCtes = (items: Prisma.Sql): Prisma.Sql => Prisma.sql`
    coverage_receipts AS (
        SELECT
            pri.po_item_id,
            SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.qty WHEN pri.type = 'REVERSAL' THEN -pri.qty ELSE 0 END) AS net_receipt_qty,
            SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.missing_qty WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty ELSE 0 END) AS net_missing_qty
        FROM purchase_receipt_items pri
        WHERE pri.po_item_id IN (SELECT id FROM ${items})
          AND NOT EXISTS (
              SELECT 1
              FROM qc_lots physical_lot
              JOIN qc_incomings physical_incoming ON physical_incoming.id = physical_lot.incoming_id
              WHERE physical_lot.receipt_item_id = COALESCE(pri.reversal_of_item_id, pri.id)
                AND physical_incoming.coverage_rule = 'COUNT'
          )
        GROUP BY pri.po_item_id
    ),
    coverage_corrections AS (
        -- A replacement lowers Diterima by its quantity and its reversal adds it back; the sign of the stored delta does not matter.
        SELECT prqc.po_item_id,
            SUM(CASE prqc.source_kind
                WHEN 'REJECT_REPLACE' THEN -ABS(prqc.delta_qty)
                WHEN 'REJECT_REPLACE_REVERSAL' THEN ABS(prqc.delta_qty)
                ELSE prqc.delta_qty
            END) AS net_correction_qty
        FROM purchase_receipt_quantity_corrections prqc
        WHERE prqc.po_item_id IN (SELECT id FROM ${items})
        GROUP BY prqc.po_item_id
    ),
    supplier_coverage AS (
        SELECT
            coverage_item.id AS po_item_id,
            COALESCE(cr.net_receipt_qty, 0)::numeric AS net_receipt_qty,
            COALESCE(cr.net_missing_qty, 0)::numeric AS net_missing_qty,
            COALESCE(cc.net_correction_qty, 0)::numeric AS net_correction_qty,
            (COALESCE(cr.net_receipt_qty, 0) + COALESCE(cc.net_correction_qty, 0))::numeric AS supplier_received_qty,
            GREATEST(
                coverage_item.ordered_qty - coverage_item.cancelled_qty
                - COALESCE(cr.net_receipt_qty, 0) - COALESCE(cc.net_correction_qty, 0)
                - COALESCE(cr.net_missing_qty, 0),
                0
            )::numeric AS open_qty
        FROM ${items} coverage_item
        LEFT JOIN coverage_receipts cr ON cr.po_item_id = coverage_item.id
        LEFT JOIN coverage_corrections cc ON cc.po_item_id = coverage_item.id
    )`;

/**
 * BR8 (item lines): a line quantity in the item unit = quantity × n / d with the line factor frozen in
 * `item_unit_ratio_n` and `item_unit_ratio_d`. The multiplication comes first and the division once per row, in
 * NUMERIC, so a factor such as 100/3 stays exact whenever the result is exact (BR15 keeps every written quantity so).
 * `line` names a constant alias of a row that carries both ratio columns, never request input. An old RM line has no
 * ratio columns; callers apply this to item lines only.
 */
export const itemUnitQuantitySql = (quantity: Prisma.Sql, line: Prisma.Sql): Prisma.Sql =>
    Prisma.sql`((${quantity}) * ${line}.item_unit_ratio_n / ${line}.item_unit_ratio_d)`;

/**
 * BR6 (forecast Open PO): the received quantity of COUNT lots that QC has not counted yet, per PO item. The physical
 * receipt leaves the forecast Open PO at `Terima Fisik`; the QC count adds it to the supplier coverage (BR3, BR4).
 * Callers pass a constant identifier, never request input. One fragment for every reader (note N3).
 */
export const uncountedReceiptsCte = (items: Prisma.Sql): Prisma.Sql => Prisma.sql`
    uncounted_receipts AS (
        SELECT lot.po_item_id, SUM(lot.received_qty) AS uncounted_received_qty
        FROM qc_lots lot
        JOIN qc_incomings lot_incoming ON lot_incoming.id = lot.incoming_id
        LEFT JOIN qc_incoming_corrections receive_correction
            ON receive_correction.lot_id = lot.id AND receive_correction.kind = 'RECEIVE'
        WHERE lot.po_item_id IN (SELECT id FROM ${items})
          AND lot_incoming.coverage_rule = 'COUNT'
          AND lot.counted_at IS NULL
          AND receive_correction.id IS NULL
        GROUP BY lot.po_item_id
    )`;

type CoverageSqlRow = {
    po_id: string;
    po_item_id: string;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    net_receipt_qty: Prisma.Decimal;
    net_missing_qty: Prisma.Decimal;
    net_correction_qty: Prisma.Decimal;
    active_incoming_qty: Prisma.Decimal;
    received_qc_qty: Prisma.Decimal;
    in_qc_qty: Prisma.Decimal;
    hold_qty: Prisma.Decimal;
    uncounted_received_qty: Prisma.Decimal;
    count_surplus_qty: Prisma.Decimal;
    shipped_qty: Prisma.Decimal;
};

export type SupplierCoverageRow = {
    po_id: string;
    po_item_id: string;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    effective_ordered_qty: Prisma.Decimal;
    net_receipt_qty: Prisma.Decimal;
    net_correction_qty: Prisma.Decimal;
    legacy_missing_qty: Prisma.Decimal;
    supplier_received_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    // Quantity reserved by Incoming documents that QC did not receive yet.
    active_incoming_qty: Prisma.Decimal;
    // Net quantity received through QC Incoming (lots without a RECEIVE correction).
    received_qc_qty: Prisma.Decimal;
    // Physical quantity in QC custody (GOOD + HOLD + REJECT); never operational stock.
    in_qc_qty: Prisma.Decimal;
    // Dalam QC (receipt flow A1): quantity physically received and still in HOLD, counted or not.
    hold_qty: Prisma.Decimal;
    // Received but not yet counted quantity of COUNT lots (BR5); LEGACY lots are already in the coverage.
    uncounted_received_qty: Prisma.Decimal;
    // Counted above Jumlah diterima, summed over the counted lots without a RECEIVE correction (lot-inspection BR27).
    count_surplus_qty: Prisma.Decimal;
    // Dikirim: shipment item quantity where the shipment has a ship date.
    shipped_qty: Prisma.Decimal;
};

const SCOPED_ITEMS = Prisma.raw("coverage_scope");

async function loadCoverage(db: SupplierCoverageDb, scope: Prisma.Sql): Promise<SupplierCoverageRow[]> {
    const rows = await db.$queryRaw<CoverageSqlRow[]>(Prisma.sql`
        WITH coverage_scope AS (
            SELECT poi.id, poi.po_id, poi.ordered_qty, poi.cancelled_qty
            FROM purchase_order_items poi
            WHERE ${scope}
        ),
        ${supplierCoverageCtes(SCOPED_ITEMS)},
        ${uncountedReceiptsCte(SCOPED_ITEMS)},
        qc_lot_totals AS (
            SELECT
                lot.po_item_id,
                SUM(lot.good_qty + lot.hold_qty + lot.reject_qty) AS in_qc_qty,
                SUM(lot.hold_qty) AS hold_qty,
                SUM(CASE WHEN receive_correction.id IS NULL THEN lot.received_qty ELSE 0 END) AS received_qc_qty,
                SUM(CASE WHEN receive_correction.id IS NULL AND lot.counted_at IS NOT NULL
                    THEN GREATEST(lot.accepted_qty - lot.received_qty, 0) ELSE 0 END) AS count_surplus_qty
            FROM qc_lots lot
            JOIN qc_incomings lot_incoming ON lot_incoming.id = lot.incoming_id
            LEFT JOIN qc_incoming_corrections receive_correction
                ON receive_correction.lot_id = lot.id AND receive_correction.kind = 'RECEIVE'
            WHERE lot.po_item_id IN (SELECT id FROM coverage_scope)
            GROUP BY lot.po_item_id
        ),
        qc_allocations AS (
            SELECT incoming_item.po_item_id, SUM(incoming_item.allocated_qty) AS active_incoming_qty
            FROM qc_incoming_items incoming_item
            JOIN qc_incomings incoming ON incoming.id = incoming_item.incoming_id
            WHERE incoming.status = 'AWAITING_RECEIPT'
              AND incoming_item.po_item_id IN (SELECT id FROM coverage_scope)
            GROUP BY incoming_item.po_item_id
        ),
        shipped_totals AS (
            SELECT shipment_item.po_item_id, SUM(shipment_item.quantity) AS shipped_qty
            FROM purchase_tracking_shipment_items shipment_item
            JOIN purchase_tracking_shipments shipment ON shipment.id = shipment_item.shipment_id
            WHERE shipment.shipped_on IS NOT NULL
              AND shipment_item.po_item_id IN (SELECT id FROM coverage_scope)
            GROUP BY shipment_item.po_item_id
        )
        SELECT
            scope.po_id,
            scope.id AS po_item_id,
            scope.ordered_qty,
            scope.cancelled_qty,
            sc.net_receipt_qty,
            sc.net_missing_qty,
            sc.net_correction_qty,
            COALESCE(qa.active_incoming_qty, 0)::numeric AS active_incoming_qty,
            COALESCE(lt.received_qc_qty, 0)::numeric AS received_qc_qty,
            COALESCE(lt.in_qc_qty, 0)::numeric AS in_qc_qty,
            COALESCE(lt.hold_qty, 0)::numeric AS hold_qty,
            COALESCE(ur.uncounted_received_qty, 0)::numeric AS uncounted_received_qty,
            COALESCE(lt.count_surplus_qty, 0)::numeric AS count_surplus_qty,
            COALESCE(st.shipped_qty, 0)::numeric AS shipped_qty
        FROM coverage_scope scope
        JOIN supplier_coverage sc ON sc.po_item_id = scope.id
        LEFT JOIN qc_lot_totals lt ON lt.po_item_id = scope.id
        LEFT JOIN uncounted_receipts ur ON ur.po_item_id = scope.id
        LEFT JOIN qc_allocations qa ON qa.po_item_id = scope.id
        LEFT JOIN shipped_totals st ON st.po_item_id = scope.id
        ORDER BY scope.po_id, scope.id
    `);
    return rows.map((row) => {
        const coverage = deriveSupplierCoverage({
            ordered: row.ordered_qty,
            cancelled: row.cancelled_qty,
            netReceipts: row.net_receipt_qty,
            netCorrections: row.net_correction_qty,
            legacyMissing: row.net_missing_qty,
        });
        return {
            po_id: row.po_id,
            po_item_id: row.po_item_id,
            ordered_qty: new Prisma.Decimal(row.ordered_qty),
            cancelled_qty: new Prisma.Decimal(row.cancelled_qty),
            effective_ordered_qty: coverage.effectiveOrdered,
            net_receipt_qty: new Prisma.Decimal(row.net_receipt_qty),
            net_correction_qty: new Prisma.Decimal(row.net_correction_qty),
            legacy_missing_qty: coverage.legacySettledMissing,
            supplier_received_qty: coverage.supplierReceived,
            open_qty: coverage.open,
            active_incoming_qty: new Prisma.Decimal(row.active_incoming_qty),
            received_qc_qty: new Prisma.Decimal(row.received_qc_qty),
            in_qc_qty: new Prisma.Decimal(row.in_qc_qty),
            hold_qty: new Prisma.Decimal(row.hold_qty),
            uncounted_received_qty: new Prisma.Decimal(row.uncounted_received_qty),
            count_surplus_qty: new Prisma.Decimal(row.count_surplus_qty),
            shipped_qty: new Prisma.Decimal(row.shipped_qty),
        };
    });
}

const ZERO = new Prisma.Decimal(0);

/**
 * Arrival room of one PO item (BR5): Open minus the active arrivals minus the received but not counted quantity of
 * COUNT lots, never below zero. The remainder cancel reads it.
 */
export const arrivalRoomQty = (row: Pick<SupplierCoverageRow, "open_qty" | "active_incoming_qty" | "uncounted_received_qty"> | undefined): Prisma.Decimal =>
    row ? Prisma.Decimal.max(row.open_qty.minus(row.active_incoming_qty).minus(row.uncounted_received_qty), ZERO) : ZERO;

/**
 * Shipment room of one PO item (lot-inspection BR27): the arrival room with the count surplus added back, because the
 * goods of a surplus do not replace a planned shipment. An item without an Open quantity takes no new shipment (A4).
 */
export const shipmentRoomQty = (
    row: Pick<SupplierCoverageRow, "open_qty" | "active_incoming_qty" | "uncounted_received_qty" | "count_surplus_qty"> | undefined,
): Prisma.Decimal =>
    row && row.open_qty.greaterThan(0)
        ? Prisma.Decimal.max(row.open_qty.plus(row.count_surplus_qty).minus(row.active_incoming_qty).minus(row.uncounted_received_qty), ZERO)
        : ZERO;

const wireQty = (value: Prisma.Decimal): number => Number(Prisma.Decimal.max(value, ZERO).toFixed(2)) + 0;

/** The four item quantities of the receipt flow (BR15, AC20) from one coverage row. */
export const toItemQuantities = (row: SupplierCoverageRow | undefined): PurchaseItemQuantitiesDTO => ({
    shipped_qty: wireQty(row?.shipped_qty ?? ZERO),
    in_qc_qty: wireQty(row?.hold_qty ?? ZERO),
    received_qty: wireQty(row?.supplier_received_qty ?? ZERO),
    open_qty: wireQty(row?.open_qty ?? ZERO),
});

/** Per-item supplier coverage of the given POs, ordered by PO id and item id. */
export async function loadSupplierCoverage(db: SupplierCoverageDb, poIds: readonly string[]): Promise<SupplierCoverageRow[]> {
    if (poIds.length === 0) return [];
    return loadCoverage(db, Prisma.sql`poi.po_id IN (${Prisma.join([...poIds])})`);
}

/** Per-item supplier coverage of the given PO items. */
export async function loadSupplierCoverageForItems(db: SupplierCoverageDb, poItemIds: readonly string[]): Promise<SupplierCoverageRow[]> {
    if (poItemIds.length === 0) return [];
    return loadCoverage(db, Prisma.sql`poi.id = ANY(${[...poItemIds]}::text[])`);
}

/** Recomputes the PO status from persisted coverage inside the caller's transaction. */
export async function loadPurchaseOrderCoverageStatus(db: SupplierCoverageDb, poId: string): Promise<PurchaseOrderCoverageStatus> {
    const rows = await loadSupplierCoverage(db, [poId]);
    return derivePurchaseOrderStatusFromCoverage(rows.map((row) => ({
        ordered: row.ordered_qty,
        cancelled: row.cancelled_qty,
        netReceipts: row.net_receipt_qty,
        netCorrections: row.net_correction_qty,
        legacyMissing: row.legacy_missing_qty,
    })));
}

export type SupplierCoverageSummary = {
    active_incoming_qty: number;
    received_qc_qty: number;
    count_adjustment_qty: number;
    in_qc_qty: number;
    supplier_received_qty: number;
    legacy_settled_missing_qty: number;
    supplier_open_qty: number;
};

// "+ 0" turns a negative zero into 0 on the wire.
const toQty = (value: Prisma.Decimal): number => Number(value.toFixed(2)) + 0;

/** Wire summary (PurchaseOrderQCSummary) of one or more coverage rows. */
export function summarizeSupplierCoverage(rows: readonly SupplierCoverageRow[]): SupplierCoverageSummary {
    const sum = (pick: (row: SupplierCoverageRow) => Prisma.Decimal) =>
        rows.reduce((total, row) => total.plus(pick(row)), new Prisma.Decimal(0));
    return {
        active_incoming_qty: toQty(sum((row) => row.active_incoming_qty)),
        received_qc_qty: toQty(sum((row) => row.received_qc_qty)),
        count_adjustment_qty: toQty(sum((row) => row.net_correction_qty)),
        in_qc_qty: toQty(sum((row) => row.in_qc_qty)),
        supplier_received_qty: toQty(sum((row) => row.supplier_received_qty)),
        legacy_settled_missing_qty: toQty(sum((row) => row.legacy_missing_qty)),
        supplier_open_qty: toQty(sum((row) => row.open_qty)),
    };
}

/**
 * Monthly Purchase receipt number (RCV-YYYYMM-000001) from the shared document sequence, for receipts
 * that QC Incoming posts. The sequence row lock serializes the number inside the caller's transaction.
 */
/** YYYYMM key of a document sequence, from the UTC month of the given date. */
export const purchasePeriodKey = (date: Date): string =>
    `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

export async function nextPurchaseReceiptNumber(db: SupplierCoverageDb, period: Date): Promise<string> {
    const periodKey = purchasePeriodKey(period);
    const [row] = await db.$queryRaw<Array<{ sequence_value: number }>>`
        INSERT INTO purchase_document_sequences (document_type, period_key, next_value, updated_at)
        VALUES ('RECEIPT', ${periodKey}, 2, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (document_type, period_key)
        DO UPDATE SET next_value = purchase_document_sequences.next_value + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE purchase_document_sequences.next_value <= ${PURCHASE_DOCUMENT_SEQUENCE_MAX}
        RETURNING next_value - 1 AS sequence_value
    `;
    if (!row) throw new ConflictError("Nomor receipt bulanan sudah habis", "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED");
    return formatPurchaseDocumentNumber("RECEIPT", periodKey, row.sequence_value);
}
