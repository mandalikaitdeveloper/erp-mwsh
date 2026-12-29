import { Prisma } from "@prisma/client";
import { loadSupplierCoverageForItems, type SupplierCoverageDb, type SupplierCoverageRow } from "../../../../../lib/purchase-coverage/coverage.js";

// The movable quantity of Split A/B (transaction-control README BR24, D19; plan N12; flow.md → Split). The request (T33) and the
// approve (T34, under the family locks) call this one helper. Movable = ordered − cancelled − blocked, where blocked =
// `supplier_received + legacy_missing + active_incoming + uncounted_received` of the coverage, plus the shipment quantity of the
// line over the shipments that have no QC incoming row, with or without `shipped_on`. The shipment form creates the QC incoming,
// and `active_incoming` holds it, so each good counts once; a `max` of the two sums would let a receipt without a shipment hide
// an open shipment.

const ZERO = new Prisma.Decimal(0);

export type MovableQuantity = {
    ordered: Prisma.Decimal;
    cancelled: Prisma.Decimal;
    /** The quantity that cannot move: the coverage part and the shipment part. */
    blocked: Prisma.Decimal;
    /** `ordered − cancelled − blocked`, never below 0. */
    movable: Prisma.Decimal;
};

/** The pure rule of D19 for one line. `shipmentQty`: the shipment quantity over the shipments without a QC incoming row. */
export const movableQuantityOf = (
    coverage: Pick<SupplierCoverageRow, "ordered_qty" | "cancelled_qty" | "supplier_received_qty" | "legacy_missing_qty" | "active_incoming_qty" | "uncounted_received_qty">,
    shipmentQty: Prisma.Decimal,
): MovableQuantity => {
    const blocked = coverage.supplier_received_qty
        .plus(coverage.legacy_missing_qty)
        .plus(coverage.active_incoming_qty)
        .plus(coverage.uncounted_received_qty)
        .plus(shipmentQty);
    return {
        ordered: coverage.ordered_qty,
        cancelled: coverage.cancelled_qty,
        blocked,
        movable: Prisma.Decimal.max(coverage.ordered_qty.minus(coverage.cancelled_qty).minus(blocked), ZERO),
    };
};

/** One query: the shipment item quantity per line over the shipments that have no QC incoming row (D19). */
const loadShipmentQuantitiesWithoutIncoming = async (db: SupplierCoverageDb, poItemIds: readonly string[]): Promise<Map<string, Prisma.Decimal>> => {
    const result = new Map<string, Prisma.Decimal>();
    if (poItemIds.length === 0) return result;
    const rows = await db.$queryRaw<Array<{ po_item_id: string; quantity: Prisma.Decimal }>>(Prisma.sql`
        SELECT shipment_item.po_item_id, SUM(shipment_item.quantity)::numeric AS quantity
        FROM purchase_tracking_shipment_items shipment_item
        WHERE shipment_item.po_item_id = ANY(${[...poItemIds]}::text[])
          AND NOT EXISTS (SELECT 1 FROM qc_incomings incoming WHERE incoming.tracking_shipment_id = shipment_item.shipment_id)
        GROUP BY shipment_item.po_item_id
    `);
    for (const row of rows) result.set(row.po_item_id, new Prisma.Decimal(row.quantity));
    return result;
};

/**
 * The movable quantity per PO line (by PO item id), in the line unit. A caller that already holds the coverage rows of the PO
 * passes them (the detail read, D09); the others let the helper read them. At most two queries, whatever the number of lines.
 */
export const loadMovableQuantities = async (
    db: SupplierCoverageDb,
    poItemIds: readonly string[],
    coverageRows?: readonly SupplierCoverageRow[],
): Promise<Map<string, MovableQuantity>> => {
    const coverage = coverageRows ?? await loadSupplierCoverageForItems(db, poItemIds);
    const shipments = await loadShipmentQuantitiesWithoutIncoming(db, poItemIds);
    return new Map(coverage.map((row) => [row.po_item_id, movableQuantityOf(row, shipments.get(row.po_item_id) ?? ZERO)] as const));
};

type DetailItems = { slug: string; splittable_qty?: string | null | undefined };

/**
 * `items[].splittable_qty` of the PO detail (api.md → Response fields): the movable quantity as a decimal string for an `ORDERED`
 * or `PARTIALLY_RECEIVED` PO, `null` for every other status. `lines` maps each PO line slug to its id (D09: no query per line).
 */
export const withSplittableQty = async <T extends { items?: DetailItems[] | undefined }>(
    db: SupplierCoverageDb,
    po: { status: string },
    lines: ReadonlyArray<{ id: string; slug: string }>,
    coverageRows: readonly SupplierCoverageRow[],
    detail: T,
): Promise<T> => {
    if (detail.items === undefined) return detail;
    const open = po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED";
    const movable = open ? await loadMovableQuantities(db, lines.map((line) => line.id), coverageRows) : new Map<string, MovableQuantity>();
    const idBySlug = new Map(lines.map((line) => [line.slug, line.id] as const));
    return {
        ...detail,
        items: detail.items.map((item) => {
            const id = idBySlug.get(item.slug);
            const quantity = open && id !== undefined ? movable.get(id) : undefined;
            return { ...item, splittable_qty: quantity === undefined ? null : quantity.movable.toFixed() };
        }),
    };
};
