import { Prisma, type ItemType } from "@prisma/client";
import { findLinkedPoNumbers } from "../rm/internal/rm-work-order.shared.js";
import { changeRowUnitIdentityOf } from "../internal/sign-off/recommendation-unit-identity.shared.js";
import type { SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import { chunked } from "./recommendation.read.shared.js";

/**
 * The steps of the revise that need the PO side (recommendation-approval flow.md → Lock order, row Revise; → Revise and the
 * open quantity check). The service runs them in this order, after the unit lock (2): `lockLinkedPurchaseOrders` takes the
 * supplier rows (3) and then the PO rows (4), both `FOR SHARE` in ascending id; `countReviseImpact` reads the linked and Draft
 * allocations after those locks; the WO rows (7) come from `lockWorkOrderRows` of the bulk helpers.
 */

type LinkedLine = { po_id: string; po_item_id: string; supplier_id: number };

/** The PO lines that hold an allocation of a WO of the unit, with the PO and the supplier of each. One read, no lock. */
export const findLinkedLines = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<LinkedLine[]> => {
    const rows: LinkedLine[] = [];
    for (const part of chunked([...workOrderIds])) {
        rows.push(...await tx.$queryRaw<LinkedLine[]>(Prisma.sql`
            SELECT DISTINCT poi.po_id, poi.id AS po_item_id, po.supplier_id
            FROM "po_work_order_allocations" a
            JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
            JOIN "purchase_orders" po ON po.id = poi.po_id
            WHERE a.work_order_id = ANY(${part}::int[])`));
    }
    return rows;
};

/**
 * Locks 3 and 4: the supplier rows of the linked POs `FOR SHARE` in ascending id, in their own statement, then the PO rows
 * `FOR SHARE` in ascending id. A writer that holds the PO row and asks for the supplier row would deadlock with this order, so
 * every PO writer takes the supplier row first (T32). Receipts and cancels take the PO row `FOR UPDATE`, so they wait for the read.
 */
export const lockLinkedPurchaseOrders = async (tx: Prisma.TransactionClient, lines: readonly LinkedLine[]): Promise<void> => {
    const supplierIds = [...new Set(lines.map((line) => line.supplier_id))].sort((left, right) => left - right);
    const poIds = [...new Set(lines.map((line) => line.po_id))].sort();
    if (supplierIds.length > 0) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "suppliers" WHERE id = ANY(${supplierIds}::int[]) ORDER BY id FOR SHARE`);
    }
    for (const part of chunked(poIds)) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "purchase_orders" WHERE id = ANY(${part}::text[]) ORDER BY id FOR SHARE`);
    }
};

/**
 * The WOs that a revise touches on the PO side (BR12, flow.md → Revise and the WO lock). `linked` counts the WOs that a PO links
 * (BR13: they cannot change quantity or Priority in the revision). `draftAdjust` counts the WOs with an allocation on a Draft
 * PO (BR16: the approve of the revised unit adjusts them). A WO with both is in both counts. It reads after the PO and WO
 * locks, so a submit that committed while the revise waited counts as linked (AB6).
 */
export const countReviseImpact = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<{ linked: number; draftAdjust: number }> => {
    if (workOrderIds.length === 0) return { linked: 0, draftAdjust: 0 };
    const linked = await findLinkedPoNumbers(tx, workOrderIds);
    const [draft] = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
        SELECT COUNT(DISTINCT a.work_order_id)::int AS count
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = ANY(${[...workOrderIds]}::int[]) AND a.allocated_qty - a.cancelled_qty > 0 AND po.status = 'DRAFT'`);
    return { linked: linked.size, draftAdjust: draft?.count ?? 0 };
};

type LockedOrderRow = { id: number; item_id: string; item_type: ItemType; month: number; year: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED"; version: number };

/** A unit with the ids of its WOs, the input of the reset of many units. */
export type UnitWorkOrders = { unit: SignOffUnit; workOrderIds: readonly number[] };

/**
 * Sets the APPROVED WOs of the units back to DRAFT and writes one `RESET` change row for each WO it changed (BR11, BR16, R37). A
 * DRAFT WO gets no row. Each row carries the identity of the unit of its own WO. The approval columns and the rate snapshot go to
 * null, as the quantity demotion does (PN4). The allocations stay. The caller holds the WO rows (7). The statement count is fixed
 * (one read, one update, one insert), whatever the number of units (D09). Returns the count of the WOs it changed.
 */
export const resetApprovedWorkOrdersOfUnits = async (
    tx: Prisma.TransactionClient,
    units: readonly UnitWorkOrders[],
    actorEmail: string,
): Promise<number> => {
    const unitByWorkOrder = new Map<number, SignOffUnit>();
    for (const { unit, workOrderIds } of units) for (const id of workOrderIds) unitByWorkOrder.set(id, unit);
    if (unitByWorkOrder.size === 0) return 0;
    const approved = (await tx.$queryRaw<LockedOrderRow[]>(Prisma.sql`
        SELECT id, item_id, item_type, month, year, quantity, status, version FROM "rm_work_orders"
        WHERE id = ANY(${[...unitByWorkOrder.keys()]}::int[]) AND status = 'APPROVED' ORDER BY id`));
    if (approved.length === 0) return 0;
    const updated = await tx.rMWorkOrder.updateManyAndReturn({
        where: { id: { in: approved.map((order) => order.id) }, status: "APPROVED" },
        data: {
            status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null,
            exchange_rate_history_id: null, version: { increment: 1 }, updated_by: actorEmail,
        },
        select: { id: true, version: true },
    });
    const versionById = new Map(updated.map((order) => [order.id, order.version]));
    await tx.rMWorkOrderChange.createMany({
        data: approved.map((order) => ({
            item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id,
            ...changeRowUnitIdentityOf(unitByWorkOrder.get(order.id) ?? null),
            type: "RESET" as const,
            before: { quantity: order.quantity.toNumber(), status: order.status, version: order.version },
            after: { quantity: order.quantity.toNumber(), status: "DRAFT", version: versionById.get(order.id) as number },
            created_by: actorEmail,
        })),
    });
    return updated.length;
};

/** The one-unit form of `resetApprovedWorkOrdersOfUnits` (N7): the revise of one unit calls it. */
export const resetApprovedWorkOrders = (
    tx: Prisma.TransactionClient,
    unit: SignOffUnit,
    workOrderIds: readonly number[],
    actorEmail: string,
): Promise<number> => resetApprovedWorkOrdersOfUnits(tx, [{ unit, workOrderIds }], actorEmail);
