import { Prisma } from "@prisma/client";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { countBoxInclude } from "../../../qc/incoming/internal/incoming-count-view.shared.js";
import type { SupplierCoverageRow } from "../../internal/purchase.coverage.shared.js";
import type { ResponsePurchaseTrackingItemDTO } from "../tracking.schema.js";

// The quantity flag of a PO item and the count facts behind it (docs/modules/qc/lot-inspection/data.md → Purchasing quantities).

export type QuantityFlag = NonNullable<ResponsePurchaseTrackingItemDTO["quantity_flag"]>;

/**
 * Flag of one PO item, over all its shipments (BR28 to BR31). A surplus hides a shortage of one shipment. A shortage needs
 * goods that can still be shipped, so a follow-up shipment or a closed remainder ends it. `shippable` is before the batch limit.
 */
export const quantityFlagOf = (
    poStatus: string,
    coverage: Pick<SupplierCoverageRow, "supplier_received_qty" | "effective_ordered_qty"> | undefined,
    item: { shippable: Prisma.Decimal; short: boolean },
): QuantityFlag | null => {
    if (poStatus === "CANCELLED" || !coverage) return null;
    const received = coverage.supplier_received_qty;
    const ordered = coverage.effective_ordered_qty;
    if (received.greaterThan(ordered)) return isAboveTolerance(received.toNumber(), ordered.toNumber()) ? "SURPLUS_OVER_TOLERANCE" : "SURPLUS";
    return item.short && item.shippable.greaterThan(0) ? "SHORTAGE" : null;
};

/** The different flags of some items, in a fixed order. */
export const distinctFlags = (flags: ReadonlyArray<QuantityFlag | null | undefined>): QuantityFlag[] =>
    (["SURPLUS", "SURPLUS_OVER_TOLERANCE", "SHORTAGE"] as const).filter((flag) => flags.includes(flag));

/**
 * PO items with a counted shipment below its Dikirim quantity (BR30, BR32), in one query for a page of POs. A shipment counts
 * once every active lot of the item is counted (BR33). A lot with a RECEIVE correction is not active.
 */
export const loadShortItemIds = async (db: Prisma.TransactionClient, poIds: readonly string[]): Promise<Set<string>> => {
    if (poIds.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ po_item_id: string }>>(Prisma.sql`
        SELECT DISTINCT counted.po_item_id
        FROM (
            SELECT item.po_item_id
            FROM purchase_tracking_shipment_items item
            JOIN qc_incomings incoming ON incoming.tracking_shipment_id = item.shipment_id
            JOIN qc_lots lot ON lot.incoming_id = incoming.id AND lot.po_item_id = item.po_item_id
            WHERE item.po_id IN (${Prisma.join([...poIds])})
              AND NOT EXISTS (
                  SELECT 1 FROM qc_incoming_corrections correction WHERE correction.lot_id = lot.id AND correction.kind = 'RECEIVE'
              )
            GROUP BY item.id, item.po_item_id, item.quantity
            HAVING BOOL_AND(lot.counted_at IS NOT NULL) AND SUM(lot.accepted_qty) < item.quantity
        ) counted
    `);
    return new Set(rows.map((row) => row.po_item_id));
};

/** The active lots of a shipment item with the count that applies now: the Release without a correction. A Cek ulang or a Hold is no result yet. */
export const shipmentLotSelect = {
    where: { receive_corrections: { none: { kind: "RECEIVE" } } },
    orderBy: { lot_code: "asc" },
    select: {
        lot_code: true,
        received_qty: true,
        accepted_qty: true,
        counted_at: true,
        counts: {
            where: { outcome: "RELEASED", corrections: { none: {} } },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            select: {
                reason: true,
                expected_qty: true,
                opened_box_reason: true,
                receipt_correction: { select: { over_receipt_reason: true } },
                box_lines: countBoxInclude,
            },
        },
    },
} satisfies Prisma.QCIncomingItem$lotsArgs;

export type ShipmentLotRow = Prisma.QCLotGetPayload<Pick<typeof shipmentLotSelect, "select">>;
