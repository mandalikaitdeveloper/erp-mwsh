import { Prisma } from "@prisma/client";
import { ITEM_ERROR_CODE, type ItemRoleInUseDetailsDTO, type ResponseItemRoleDTO } from "@erp/shared/inventory/item/item.schema";
import { ConflictError } from "../../../../lib/errors.js";
import { isPrismaLockConflictError } from "../../../../lib/prisma-errors.js";
import { lockItems, type LockedItem } from "../../../../lib/item-lock.js";
import { itemNotFound, itemRoles } from "./item-access.shared.js";
import { resolveItemId, type ItemMenuSource } from "./item-resolve.shared.js";

/*
 * Role add and removal shared by POST/DELETE /inventory/fg/:slug/rm-role and /inventory/rm/:slug/fg-role
 * (docs/modules/inventory/item-master/flow.md#roles, IM2, IM4, IM6, IM7, IM9, IM10). Every guard reads
 * after the item lock (lib/item-lock.ts), so a document or balance committed meanwhile is seen (N3).
 * No query writes or reads the frozen old tables (IM16).
 */

export type RoleName = "FG" | "RM";

/** Transaction options of every role write: the item lock can wait for a posting, a recipe save, or Prodev. */
export const ROLE_TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

const ROLE_NOT_FOUND = "Barang tidak ditemukan";

/**
 * Resolves the slug in the menu of the URL (canonical slug first, then the legacy slug of that menu, IM18,
 * IM21), locks the item (IM4), and refuses an unknown item, an item in Trash, and a general item (no role
 * row ever, IM27) with 404 ITEM_NOT_FOUND (N7). The roles of the returned item are read after the lock.
 */
export const lockRoleItem = async (tx: Prisma.TransactionClient, slug: string, source: ItemMenuSource): Promise<LockedItem> => {
    const id = await resolveItemId(tx, slug, source);
    const item = id ? (await lockItems(tx, [id])).get(id) : undefined;
    if (!item || item.deleted_at !== null) throw itemNotFound(ROLE_NOT_FOUND);
    if (!item.fg_role && !item.rm_role) {
        // A general item has no role row at all; an item whose rows are all removed cannot exist (IM6).
        const [rows] = await tx.$queryRaw<Array<{ count: number }>>`
            SELECT (SELECT COUNT(*) FROM finish_good_details WHERE item_id = ${item.id})::int
                 + (SELECT COUNT(*) FROM raw_material_details WHERE item_id = ${item.id})::int AS count`;
        if ((rows?.count ?? 0) === 0) throw itemNotFound(ROLE_NOT_FOUND);
    }
    return item;
};

export const roleActiveError = (role: RoleName) =>
    new ConflictError(`Peran ${role} barang ini sudah aktif.`, ITEM_ERROR_CODE.ITEM_ROLE_ACTIVE);

export const roleNotActiveError = (role: RoleName) => itemNotFound(`Peran ${role} barang ini tidak aktif.`);

export const lastRoleError = () =>
    new ConflictError("Peran terakhir barang tidak dapat dihapus. Pindahkan barang ke Trash.", ITEM_ERROR_CODE.ITEM_LAST_ROLE);

const IN_USE_MESSAGE: Record<ItemRoleInUseDetailsDTO["reason"], string> = {
    HOLD_BALANCE: "Peran RM tidak dapat dihapus: barang masih punya saldo HOLD.",
    OPEN_QC: "Peran tidak dapat dihapus: barang masih punya lot QC yang terbuka.",
    OPEN_PO: "Peran RM tidak dapat dihapus: barang masih dipakai PO yang terbuka.",
    OPEN_WORK_ORDER: "Peran RM tidak dapat dihapus: barang masih dipakai Work Order yang terbuka.",
    RECIPE_COMPONENT: "Peran RM tidak dapat dihapus: barang masih dipakai sebagai bahan resep FG.",
    FG_DESTINATION_OPEN: "Peran FG tidak dapat dihapus: masih ada PO atau serah terima QC terbuka ke gudang FG.",
};

/** N7 ITEM_ROLE_IN_USE with `details.reason` = the removal guard of flow.md#roles that refused. */
export const roleInUseError = (reason: ItemRoleInUseDetailsDTO["reason"]) =>
    new ConflictError(IN_USE_MESSAGE[reason], ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, { reason } satisfies ItemRoleInUseDetailsDTO);

export const fractionalObligationError = () => new ConflictError(
    "Peran FG tidak dapat ditambahkan: barang masih punya jumlah desimal pada stok, pengeluaran, PO, atau QC yang terbuka.",
    ITEM_ERROR_CODE.ITEM_FRACTIONAL_OBLIGATION,
);

/** api.md "New endpoints": a deadlock or serialization failure answers 409 (retry). */
export const mapRoleLockConflict = (err: unknown): unknown =>
    isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;

/** The answer of an add or a removal: the item and its active roles after the change (IM20). */
export const readRoleResponse = async (tx: Prisma.TransactionClient, id: string): Promise<ResponseItemRoleDTO> => {
    const item = await tx.item.findUniqueOrThrow({
        where: { id },
        select: { slug: true, sku: true, name: true, status: true, fg_detail: { select: { removed_at: true } }, rm_detail: { select: { removed_at: true } } },
    });
    const flags = { fg_role: item.fg_detail !== null && item.fg_detail.removed_at === null, rm_role: item.rm_detail !== null && item.rm_detail.removed_at === null };
    return { slug: item.slug, sku: item.sku, name: item.name, status: item.status, roles: itemRoles(flags) };
};

// flow.md#roles: a QC lot is open while its incoming is not final or it still holds custody (the BF-P11 rule).
const OPEN_LOT = (itemId: string) => Prisma.sql`
    SELECT 1 FROM qc_lots l
    WHERE l.rm_id = ${itemId}
      AND (l.incoming_id IN (SELECT id FROM qc_incomings WHERE status NOT IN ('INSPECTION_COMPLETED', 'CANCELLED'))
           OR l.good_qty + l.hold_qty + l.allocated_good_qty + l.loan_outstanding_qty <> 0)`;

// A PO is open until it is RECEIVED or CANCELLED (the BF-P11 rule).
const OPEN_PO_LINE = (itemId: string) => Prisma.sql`
    SELECT 1 FROM purchase_order_items poi
    JOIN purchase_orders po ON po.id = poi.po_id AND po.status NOT IN ('RECEIVED', 'CANCELLED')
    WHERE poi.rm_id = ${itemId}`;

const exists = async (tx: Prisma.TransactionClient, query: Prisma.Sql): Promise<boolean> => {
    const [row] = await tx.$queryRaw<Array<{ found: boolean }>>(Prisma.sql`SELECT EXISTS (${query}) AS found`);
    return row?.found === true;
};

/**
 * Remove RM role guards of flow.md#roles, in one order: HOLD balance (IM10), open QC lot, open PO line,
 * open Work Order, live FG recipe component. A HOLD balance is the latest period row of each location
 * (the ledger carries a balance forward into later periods). A Work Order is open from the current month
 * on until a PO allocation covers it. A recipe is live while its FG item is not in Trash and its FG role
 * is active.
 */
export const assertRMRoleRemovable = async (tx: Prisma.TransactionClient, itemId: string): Promise<void> => {
    const now = new Date();
    const currentPeriod = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
    const checks: Array<[ItemRoleInUseDetailsDTO["reason"], Prisma.Sql]> = [
        ["HOLD_BALANCE", Prisma.sql`
            SELECT 1 FROM (
                SELECT DISTINCT ON (location_id) qty FROM item_stocks
                WHERE item_id = ${itemId} AND stock_condition = 'HOLD'
                ORDER BY location_id, period_month DESC
            ) latest WHERE latest.qty <> 0`],
        ["OPEN_QC", OPEN_LOT(itemId)],
        ["OPEN_PO", OPEN_PO_LINE(itemId)],
        ["OPEN_WORK_ORDER", Prisma.sql`
            SELECT 1 FROM rm_work_orders wo
            WHERE wo.rm_id = ${itemId} AND wo.year * 12 + wo.month >= ${currentPeriod}
              AND NOT EXISTS (SELECT 1 FROM po_work_order_allocations a WHERE a.work_order_id = wo.id)`],
        ["RECIPE_COMPONENT", Prisma.sql`
            SELECT 1 FROM fg_recipe_items ri
            JOIN items header ON header.id = ri.fg_id AND header.deleted_at IS NULL
            JOIN finish_good_details d ON d.item_id = ri.fg_id AND d.removed_at IS NULL
            WHERE ri.rm_id = ${itemId} AND ri.fg_id <> ${itemId}`],
    ];
    for (const [reason, query] of checks) {
        if (await exists(tx, query)) throw roleInUseError(reason);
    }
};

/**
 * Remove FG role guards of flow.md#roles after the Prodev guards (IM12): an open PO line with an FG
 * warehouse destination, an open QC lot of the item (any destination, IM10), and an open handover with
 * destination_kind = FG (not yet RECEIVED, REJECTED, CANCELLED, or REVERSED).
 */
export const assertFGRoleRemovable = async (tx: Prisma.TransactionClient, itemId: string): Promise<void> => {
    const checks: Array<[ItemRoleInUseDetailsDTO["reason"], Prisma.Sql]> = [
        ["FG_DESTINATION_OPEN", Prisma.sql`
            ${OPEN_PO_LINE(itemId)}
              AND EXISTS (SELECT 1 FROM warehouses w WHERE w.id = po.destination_warehouse_id AND 'FINISH_GOODS' = ANY(w.type))`],
        ["OPEN_QC", OPEN_LOT(itemId)],
        ["FG_DESTINATION_OPEN", Prisma.sql`
            SELECT 1 FROM qc_handover_items hi
            JOIN qc_handovers h ON h.id = hi.handover_id
            JOIN qc_lots l ON l.id = hi.lot_id
            WHERE l.rm_id = ${itemId} AND h.destination_kind = 'FG'
              AND h.status NOT IN ('RECEIVED', 'REJECTED', 'CANCELLED', 'REVERSED')`],
    ];
    for (const [reason, query] of checks) {
        if (await exists(tx, query)) throw roleInUseError(reason);
    }
};

/**
 * Prodev guards of the FG role removal (IM12, Prodev BR12): the item is a member of an OPEN projection,
 * or it is the reference FG of a member of an OPEN projection and heads a recipe (Prodev reads that BOM).
 */
export const isProdevProtectedFg = async (tx: Prisma.TransactionClient, itemId: string): Promise<boolean> => exists(tx, Prisma.sql`
    SELECT 1 FROM prodev_projection_members m
    JOIN prodev_projections p ON p.id = m.projection_id AND p.status = 'OPEN'
    WHERE m.fg_id = ${itemId}
       OR (m.reference_fg_id = ${itemId} AND EXISTS (SELECT 1 FROM fg_recipes r WHERE r.fg_id = ${itemId}))`);

/**
 * flow.md#fractional-obligation (IM9, the BF-P8 and BF-P11 predicate): a fractional item_stocks or
 * item_issuances quantity; an open PO line with a fractional ordered, cancelled, or received quantity;
 * a QC incoming item, lot, or count of an incoming that is not final, or a lot with custody left; a QC
 * handover that is not REJECTED, CANCELLED, or REVERSED; a QC issue that is not REVERSED.
 */
export const hasFractionalObligation = async (tx: Prisma.TransactionClient, itemId: string): Promise<boolean> =>
    (await findFractionalObligationItems(tx, [itemId])).has(itemId);

/** The same predicate for many items in one read (D09): the ids of the given items that hold a fractional obligation. */
export const findFractionalObligationItems = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<Set<string>> => {
    if (itemIds.length === 0) return new Set();
    const ids = [...itemIds];
    const rows = await tx.$queryRaw<Array<{ item_id: string }>>(Prisma.sql`
    WITH open_incoming AS (
        SELECT id FROM qc_incomings WHERE status NOT IN ('INSPECTION_COMPLETED', 'CANCELLED')
    ),
    item_lots AS (SELECT * FROM qc_lots WHERE rm_id = ANY(${ids}::text[])),
    hits AS (
    SELECT s.item_id FROM item_stocks s WHERE s.item_id = ANY(${ids}::text[]) AND (s.qty <> trunc(s.qty) OR s.qty_before <> trunc(s.qty_before))
    UNION ALL
    SELECT iss.item_id FROM item_issuances iss WHERE iss.item_id = ANY(${ids}::text[]) AND iss.qty <> trunc(iss.qty)
    UNION ALL
    SELECT poi.rm_id AS item_id FROM purchase_order_items poi
    JOIN purchase_orders po ON po.id = poi.po_id AND po.status NOT IN ('RECEIVED', 'CANCELLED')
    WHERE poi.rm_id = ANY(${ids}::text[])
      AND (poi.ordered_qty <> trunc(poi.ordered_qty) OR poi.cancelled_qty <> trunc(poi.cancelled_qty)
           OR EXISTS (SELECT 1 FROM purchase_receipt_items pri WHERE pri.po_item_id = poi.id
                        AND (pri.qty <> trunc(pri.qty) OR pri.missing_qty <> trunc(pri.missing_qty))))
    UNION ALL
    SELECT qi.rm_id AS item_id FROM qc_incoming_items qi
    WHERE qi.rm_id = ANY(${ids}::text[]) AND qi.incoming_id IN (SELECT id FROM open_incoming)
      AND (qi.sj_qty <> trunc(qi.sj_qty) OR qi.allocated_qty <> trunc(qi.allocated_qty) OR qi.received_qty <> trunc(qi.received_qty))
    UNION ALL
    SELECT l.rm_id AS item_id FROM item_lots l
    WHERE (l.incoming_id IN (SELECT id FROM open_incoming)
           OR l.good_qty + l.hold_qty + l.allocated_good_qty + l.loan_outstanding_qty <> 0)
      AND (l.received_qty <> trunc(l.received_qty) OR l.accepted_qty <> trunc(l.accepted_qty)
           OR l.good_qty <> trunc(l.good_qty) OR l.hold_qty <> trunc(l.hold_qty)
           OR l.reject_qty <> trunc(l.reject_qty) OR l.allocated_good_qty <> trunc(l.allocated_good_qty)
           OR l.issued_permanent_qty <> trunc(l.issued_permanent_qty)
           OR l.loan_outstanding_qty <> trunc(l.loan_outstanding_qty) OR l.handed_over_qty <> trunc(l.handed_over_qty))
    UNION ALL
    SELECT l.rm_id AS item_id FROM qc_counts c JOIN item_lots l ON l.id = c.lot_id
    WHERE c.incoming_id IN (SELECT id FROM open_incoming)
      AND (c.expected_qty <> trunc(c.expected_qty) OR c.previous_qty <> trunc(c.previous_qty)
           OR c.actual_qty <> trunc(c.actual_qty) OR c.delta_qty <> trunc(c.delta_qty))
    UNION ALL
    SELECT l.rm_id AS item_id FROM qc_handover_items hi
    JOIN qc_handovers h ON h.id = hi.handover_id AND h.status NOT IN ('REJECTED', 'CANCELLED', 'REVERSED')
    JOIN item_lots l ON l.id = hi.lot_id
    WHERE hi.qty <> trunc(hi.qty)
    UNION ALL
    SELECT l.rm_id AS item_id FROM qc_issue_items ii
    JOIN qc_issues qs ON qs.id = ii.issue_id AND qs.status <> 'REVERSED'
    JOIN item_lots l ON l.id = ii.lot_id
    WHERE ii.issued_qty <> trunc(ii.issued_qty) OR ii.returned_qty <> trunc(ii.returned_qty)
       OR ii.settled_qty <> trunc(ii.settled_qty)
       OR EXISTS (SELECT 1 FROM qc_returns rt WHERE rt.issue_item_id = ii.id AND rt.qty <> trunc(rt.qty))
       OR EXISTS (SELECT 1 FROM qc_loan_settlements st WHERE st.issue_item_id = ii.id AND st.qty <> trunc(st.qty))
    )
    SELECT DISTINCT item_id FROM hits`);
    return new Set(rows.map((row) => row.item_id));
};
