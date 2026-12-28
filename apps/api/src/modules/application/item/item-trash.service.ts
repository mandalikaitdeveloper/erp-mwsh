import { Prisma } from "@prisma/client";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../config/prisma.js";
import { ConflictError } from "../../../lib/errors.js";
import { deleteRecipeOfItem, findRecipeUsage } from "../../../lib/recipe-usage.js";
import { assertNotOpenProdevMember } from "../../../lib/recipe-write.js";
import type { CleanTrashSkips } from "./item-log.service.js";
import { ITEM_INCLUDE, itemNotFound, mapItem, staleVersion, type ItemTypeValue } from "./item.service.js";
import {
    endConfirmationsAfterRestore, guardItemTrashTransition, lockSetChanged, lockUnitsOfItemWorkOrders,
} from "../forecast/internal/sign-off/recommendation-group-move.shared.js";

// Trash, restore, and Clean Trash of items (BR9). Controllers own the activity log (A04).

// 23001 restrict_violation: the Restrict FK of item_issuances refuses the delete. 23503 foreign_key_violation.
const RESTRICT_SQLSTATES: ReadonlySet<unknown> = new Set(["23001", "23503"]);

// Security F1: a raw DELETE reaches Prisma as P2010 and adapter-pg keeps the SQLSTATE in
// meta.driverAdapterError.cause.originalCode. The message text depends on the server locale, so it is never read.
// The ORM path gives P2003. Own copy: lib/prisma-errors.ts stays untouched.
export function isItemRestrictViolation(error: unknown): boolean {
    if (typeof error !== "object" || error === null || !("code" in error)) return false;
    if (error.code === "P2003") return true;
    if (error.code !== "P2010" || !("meta" in error) || typeof error.meta !== "object" || error.meta === null) return false;
    const adapterError: unknown = "driverAdapterError" in error.meta ? error.meta.driverAdapterError : null;
    if (typeof adapterError !== "object" || adapterError === null || !("cause" in adapterError)) return false;
    const cause: unknown = adapterError.cause;
    if (typeof cause !== "object" || cause === null || !("originalCode" in cause)) return false;
    return RESTRICT_SQLSTATES.has(cause.originalCode);
}

export type TrashTransition = "TRASH" | "RESTORE";

const wrongState = (transition: TrashTransition) =>
    new ConflictError(
        transition === "TRASH" ? "Item sudah ada di Trash" : "Item tidak ada di Trash",
        "CONFLICT",
    );

// Item stock data.md → Delete strategy S7c1, SOP decisions row 47. A live item stays out of Trash while an ITEM transfer
// that is not COMPLETED or CANCELLED names it, or while one of its balances holds `reserved_qty > 0`.
const activeTransferError = () =>
    new ConflictError("Item masih dipakai transfer stok yang belum selesai", "ITEM_HAS_ACTIVE_TRANSFER");

// Locks the live row of the type, then reads the guard in its own statement (it sees the commits made before it starts).
// A missing row, an item of another type, or an item already in Trash is not an error here: it answers `false` and the
// caller runs no ID-based guard, so an id outside the route type never reaches a 409 (be r1 B3-F1, S05). The conditional
// write after it answers 404 or 409.
async function assertNoActiveTransfer(tx: Prisma.TransactionClient, type: ItemTypeValue, id: string): Promise<boolean> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items WHERE id = ${id} AND type = ${type}::"ItemType" AND deleted_at IS NULL FOR UPDATE`;
    if (locked.length === 0) return false;
    const [guard] = await tx.$queryRaw<Array<{ active: boolean }>>`
        SELECT (
            EXISTS (
                SELECT 1 FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id
                WHERE i.item_id = ${id} AND i.stock_domain = 'ITEM'::"StockDomain" AND t.status NOT IN ('COMPLETED', 'CANCELLED')
            )
            OR EXISTS (SELECT 1 FROM item_stock_balances WHERE item_stock_balances.item_id = ${id} AND item_stock_balances.reserved_qty > 0)
        ) AS active`;
    if (guard?.active) throw activeTransferError();
    return true;
}

// Item stock flow.md → Guards (S7c2) 1. A live item stays out of Trash while a line of an active ITEM opname names it
// (COUNTING, COUNTED, or WAITING_APPROVAL). The opname start takes the same item row lock, so the two serialize. The
// caller holds the item row lock from `assertNoActiveTransfer`, and this read runs in its own statement after it.
const activeOpnameError = () =>
    new ConflictError("Item masih dipakai stock opname yang belum selesai", "ITEM_HAS_ACTIVE_OPNAME");

async function assertNoActiveOpname(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const [guard] = await tx.$queryRaw<Array<{ active: boolean }>>`
        SELECT EXISTS (
            SELECT 1 FROM stock_opname_items i JOIN stock_opnames o ON o.id = i.stock_opname_id
            WHERE i.item_id = ${id} AND i.stock_domain = 'ITEM'::"StockDomain"
              AND o.status IN ('COUNTING'::"StockOpnameStatus", 'COUNTED'::"StockOpnameStatus", 'WAITING_APPROVAL'::"StockOpnameStatus")
        ) AS active`;
    if (guard?.active) throw activeOpnameError();
}

// S4-2b BR30, D11: a live item stays out of Trash while an open document names it. The four open documents: (1) a PO line of a
// DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED PO (the BR11 set); (2) a QC incoming item of an incoming in
// AWAITING_RECEIPT, QUANTITY_CHECK, or QUALITY_CHECK; (3) a LOAN goods issue in POSTED or PARTIALLY_RETURNED, because its settlement
// still posts REJECT stock (BR33); (4) an item of a `Penyerahan` (`qc_handovers`) in DRAFT, PENDING_QC_APPROVAL,
// PENDING_RM_APPROVAL, APPROVED, or SENT, because its receipt of a trashed item fails with 404 `STOCK_ITEM_NOT_FOUND`. Every QC posting and a PO save lock the same item row, so the caller holds that lock (D14) and this read
// runs in its own statement after it. Restore and the permanent delete do not read these rows.
const openDocumentsError = () =>
    new ConflictError("Item masih dipakai dokumen pembelian atau QC yang belum selesai", "ITEM_HAS_OPEN_PURCHASE");

async function assertNoOpenDocuments(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const [guard] = await tx.$queryRaw<Array<{ open: boolean }>>`
        SELECT (
            EXISTS (
                SELECT 1 FROM purchase_order_items i JOIN purchase_orders p ON p.id = i.po_id
                WHERE i.item_id = ${id}
                  AND p.status IN ('DRAFT'::"PurchaseOrderStatus", 'PENDING_APPROVAL'::"PurchaseOrderStatus", 'ORDERED'::"PurchaseOrderStatus", 'PARTIALLY_RECEIVED'::"PurchaseOrderStatus")
            )
            OR EXISTS (
                SELECT 1 FROM qc_incoming_items i JOIN qc_incomings q ON q.id = i.incoming_id
                WHERE i.item_id = ${id}
                  AND q.status IN ('AWAITING_RECEIPT'::"QCIncomingStatus", 'QUANTITY_CHECK'::"QCIncomingStatus", 'QUALITY_CHECK'::"QCIncomingStatus")
            )
            OR EXISTS (
                SELECT 1 FROM qc_issue_items i
                JOIN qc_issues q ON q.id = i.issue_id
                JOIN qc_lots l ON l.id = i.lot_id
                WHERE l.item_id = ${id} AND q.type = 'LOAN'::"QCIssueType"
                  AND q.status IN ('POSTED'::"QCIssueStatus", 'PARTIALLY_RETURNED'::"QCIssueStatus")
            )
            OR EXISTS (
                SELECT 1 FROM qc_handover_items i
                JOIN qc_handovers q ON q.id = i.handover_id
                JOIN qc_lots l ON l.id = i.lot_id
                WHERE l.item_id = ${id}
                  AND q.status IN ('DRAFT'::"QCHandoverStatus", 'PENDING_QC_APPROVAL'::"QCHandoverStatus", 'PENDING_RM_APPROVAL'::"QCHandoverStatus",
                                   'APPROVED'::"QCHandoverStatus", 'SENT'::"QCHandoverStatus")
            )
        ) AS open`;
    if (guard?.open) throw openDocumentsError();
}

// The answer when the row lock of the transition found no row of the route type in the state that the transition needs (a
// missing row, another type, or the wrong Trash state). An id of another type or a missing id is 404 (S05). A row that is in
// the state that the transition needs NOW changed after the lock looked: the first read and the unit locks are stale, so the
// answer is 409 RECOMMENDATION_LOCK_SET_CHANGED and the client repeats the request. Any other row is already in the target
// state: 409 CONFLICT (C1-R1-F4).
async function rowLockMissed(tx: Prisma.TransactionClient, transition: TrashTransition, type: ItemTypeValue, id: string): Promise<Error> {
    const current = await tx.item.findUnique({ where: { id }, select: { type: true, deleted_at: true } });
    if (!current || current.type !== type) return itemNotFound();
    const needsLive = transition === "TRASH";
    return (current.deleted_at === null) === needsLive ? lockSetChanged() : wrongState(transition);
}

// D12: one conditional write on (id, type, expected Trash state). A count of 0 means 404 or 409.
const changeTrashState = (
    transition: TrashTransition,
    type: ItemTypeValue,
    id: string,
    actorEmail: string,
): Promise<ResponseItemDTO> => prisma.$transaction((tx) => changeTrashStateWithClient(tx, transition, type, id, actorEmail));

// The body of the transaction. Exported for the held-lock and interleave tests, which pass a wrapped client (C1-R1-F4).
export const changeTrashStateWithClient = async (
    tx: Prisma.TransactionClient,
    transition: TrashTransition,
    type: ItemTypeValue,
    id: string,
    actorEmail: string,
): Promise<ResponseItemDTO> => {
    // Recommendation approval BR3, A14, AC40g (flow.md → WO writer guards): the unit content reads only items that are not
    // in Trash, so the Trash and the restore take the WOs of the item out of their units and put them back. The unit
    // locks of every unit that holds a WO of the item come before the item row lock.
    // A restore also holds the shared SUPPLIER_CATEGORY lock from here to commit: the group of a trashed item follows its
    // preferred supplier, and a supplier change skips an item in Trash (C1-R1-F1).
    const fence = await lockUnitsOfItemWorkOrders(tx, id, type, transition === "RESTORE", { supplierCategory: transition === "RESTORE" });
    if (transition === "TRASH") {
        // S7c1 (item-stock data.md → Delete strategy S7c1): the item row lock comes first, then the guard reads in a new
        // statement. A transfer create or a posting holds the same row lock, so the guard sees each committed line (D14).
        // The opname guard reads by id only: it runs after the lock proved a live item of the route type.
        // C1-R1-F4: a lock that finds no live row of the type stops the transition. The write after it would run without
        // the unit guard on a row that changed state after the first read.
        if (!await assertNoActiveTransfer(tx, type, id)) throw await rowLockMissed(tx, transition, type, id);
        await guardItemTrashTransition(tx, fence, type, false);
        // S9a BR14: the row lock above is held, so this read sees a committed Prodev membership.
        if (type === "FG") await assertNotOpenProdevMember(tx, id);
        await assertNoActiveOpname(tx, id);
        await assertNoOpenDocuments(tx, id);
    } else {
        // The restore takes the row lock here: the unit identity is read again under it, and a unit that is not open refuses.
        if (!await lockTrashedItem(tx, type, id)) throw await rowLockMissed(tx, transition, type, id);
        await guardItemTrashTransition(tx, fence, type, true);
    }
    const { count } = await tx.item.updateMany({
        where: { id, type, deleted_at: transition === "TRASH" ? null : { not: null } },
        data: {
            deleted_at: transition === "TRASH" ? new Date() : null,
            version: { increment: 1 },
            updated_by: actorEmail,
        },
    });
    if (count === 0) {
        const current = await tx.item.findUnique({ where: { id }, select: { type: true } });
        if (!current || current.type !== type) throw itemNotFound();
        throw wrongState(transition);
    }
    // BR14b: a restore that brings back a WO above 0 into a CONFIRMED_EMPTY unit ends its confirmation.
    if (transition === "RESTORE") await endConfirmationsAfterRestore(tx, fence, actorEmail);
    return mapItem(await tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE }));
};

// The row lock of the restore: only a row of the route type that is in Trash. A missing row, another type, or a live item
// answers `false`, and the conditional write after it answers 404 or 409.
async function lockTrashedItem(tx: Prisma.TransactionClient, type: ItemTypeValue, id: string): Promise<boolean> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items WHERE id = ${id} AND type = ${type}::"ItemType" AND deleted_at IS NOT NULL FOR UPDATE`;
    return locked.length > 0;
}

export const trashItem = (type: ItemTypeValue, id: string, actorEmail: string) =>
    changeTrashState("TRASH", type, id, actorEmail);

export const restoreItem = (type: ItemTypeValue, id: string, actorEmail: string) =>
    changeTrashState("RESTORE", type, id, actorEmail);

// BR36, AC76–AC83: the Trash of an FG item with the recipe delete, in one transaction (flow.md → Trash with the recipe).
// The item row lock comes first and the only one. No advisory lock: the path removes edges only. The caller checks
// `production:recipe:write` before this call (AB18). The header delete cascades to the lines (BR10).
export const trashItemWithRecipe = (
    id: string,
    actorEmail: string,
    version: number,
): Promise<{ item: ResponseItemDTO; removedLines: number }> =>
    prisma.$transaction(async (tx) => {
        // Recommendation approval BR3, A14, AC40g: the unit locks of every unit that holds a WO of the item come first.
        const fence = await lockUnitsOfItemWorkOrders(tx, id, "FG", false);
        const [locked] = await tx.$queryRaw<Array<{ deleted_at: Date | null; version: number }>>`
            SELECT deleted_at, version FROM items WHERE id = ${id} AND type = 'FG'::"ItemType" FOR UPDATE`;
        if (!locked) throw itemNotFound();
        if (locked.deleted_at !== null) throw wrongState("TRASH");
        await guardItemTrashTransition(tx, fence, "FG", false);
        // S9a BR14: after the item row lock; the Trash with the recipe changes the recipe and the live state of a member.
        await assertNotOpenProdevMember(tx, id);
        if (locked.version !== version) throw staleVersion();
        await assertNoActiveTransfer(tx, "FG", id);
        await assertNoActiveOpname(tx, id);
        await assertNoOpenDocuments(tx, id);
        const removedLines = await deleteRecipeOfItem(tx, id);
        const { count } = await tx.item.updateMany({
            where: { id, type: "FG", deleted_at: null },
            data: { deleted_at: new Date(), version: { increment: 1 }, updated_by: actorEmail },
        });
        if (count !== 1) throw wrongState("TRASH");
        const row = await tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE });
        // The recipe is gone, so its line count is 0 (api.md → DELETE /api/app/item/fg/:id).
        return { item: { ...mapItem(row), recipe_line_count: 0 }, removedLines };
    });

// The four reasons that keep a Trash item (BR26, BR19): issuance, item stock history (balance, movement, transfer line, opname line, outlet return line, or disposal line), the FG recipe, and a use as component.
// S7e (ADR 0027): an outlet return receipt and a disposal count through their lines, because a line names the item.
type TrashReasons = { has_issuance: boolean; has_stock: boolean; has_recipe: boolean; is_component: boolean; has_forecast: boolean };

// The forecast history of an item (Restrict keys): the FG forecast and safety rows (S8), and the RM planning history of S3b-1
// (rm-items data.md → Delete strategy): Work Orders, their changes, corrections, notes, note revisions, RM forecast, safety,
// and model decision rows. Override, visibility, and parameter rows are configuration: they go with the item (Cascade, L514).
// S9a adds the Prodev member rows (`item_id` and `reference_item_id`) and the Prodev corrections; S9b adds both Discontinue
// anchor columns (`item_id` and `anchor_item_id`). A Prodev Work Order counts through `rm_work_orders`.
const HAS_FORECAST_SQL = Prisma.sql`(
    EXISTS (SELECT 1 FROM forecasts WHERE forecasts.item_id = items.id)
    OR EXISTS (SELECT 1 FROM fg_safety_stocks WHERE fg_safety_stocks.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_work_orders WHERE rm_work_orders.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_work_order_changes WHERE rm_work_order_changes.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_recommendation_corrections WHERE rm_recommendation_corrections.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_planning_notes WHERE rm_planning_notes.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_planning_note_revisions WHERE rm_planning_note_revisions.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_forecasts WHERE rm_forecasts.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_safety_stocks WHERE rm_safety_stocks.item_id = items.id)
    OR EXISTS (SELECT 1 FROM rm_forecast_model_decisions WHERE rm_forecast_model_decisions.item_id = items.id)
    OR EXISTS (SELECT 1 FROM prodev_projection_members WHERE prodev_projection_members.item_id = items.id)
    OR EXISTS (SELECT 1 FROM prodev_projection_members WHERE prodev_projection_members.reference_item_id = items.id)
    OR EXISTS (SELECT 1 FROM prodev_recommendation_corrections WHERE prodev_recommendation_corrections.item_id = items.id)
    OR EXISTS (SELECT 1 FROM discontinue_anchors WHERE discontinue_anchors.item_id = items.id)
    OR EXISTS (SELECT 1 FROM discontinue_anchors WHERE discontinue_anchors.anchor_item_id = items.id)
)`;

// D14: locks the Trash row of the type first. The lock waits for a recipe save that holds the row.
const lockTrashRow = (tx: Prisma.TransactionClient, type: ItemTypeValue, id: string) => tx.$queryRaw<Array<{ sku: string }>>`
    SELECT sku FROM items
    WHERE id = ${id} AND type = ${type}::"ItemType" AND deleted_at IS NOT NULL
    FOR UPDATE`;

// Read after the lock, in its own statement. A statement uses the snapshot of its start, so a line that a save
// commits during the wait is seen only by a later statement (flow.md → Item delete paths, N10).
// A posting never adds stock to a Trash item (its item lock reads deleted_at), so the stock read needs no later read.
const readTrashReasons = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw<TrashReasons[]>`
    SELECT
        EXISTS (SELECT 1 FROM item_issuances WHERE item_issuances.item_id = items.id) AS has_issuance,
        (EXISTS (SELECT 1 FROM item_stock_balances WHERE item_stock_balances.item_id = items.id)
            OR EXISTS (SELECT 1 FROM item_stock_movements WHERE item_stock_movements.item_id = items.id)
            OR EXISTS (SELECT 1 FROM stock_transfer_items WHERE stock_transfer_items.item_id = items.id)
            OR EXISTS (SELECT 1 FROM stock_opname_items WHERE stock_opname_items.item_id = items.id)
            OR EXISTS (SELECT 1 FROM item_stock_outlet_return_lines WHERE item_stock_outlet_return_lines.item_id = items.id)
            OR EXISTS (SELECT 1 FROM item_stock_disposal_lines WHERE item_stock_disposal_lines.item_id = items.id)) AS has_stock,
        EXISTS (SELECT 1 FROM production_recipes WHERE production_recipes.item_id = items.id) AS has_recipe,
        EXISTS (SELECT 1 FROM production_recipe_lines WHERE production_recipe_lines.component_item_id = items.id) AS is_component,
        ${HAS_FORECAST_SQL} AS has_forecast
    FROM items
    WHERE items.id = ${id}`;

// BR26, BR19: the order of the reasons: issuance, then item stock history, then the FG recipe, then a use as component.
// Issuance and stock never end, so they come first. Any line of a recipe blocks, also a line of an FG item in Trash.
async function refuseIfReferenced(tx: Prisma.TransactionClient, id: string, reasons: TrashReasons): Promise<void> {
    if (reasons.has_issuance) {
        throw new ConflictError("Item tidak dapat dihapus permanen karena masih memiliki data pengeluaran", "ITEM_HAS_ISSUANCE");
    }
    if (reasons.has_stock) {
        throw new ConflictError("Item tidak dapat dihapus permanen karena memiliki riwayat stok", "ITEM_HAS_STOCK");
    }
    if (reasons.has_recipe) {
        throw new ConflictError("Item tidak dapat dihapus permanen karena masih memiliki resep", "ITEM_HAS_RECIPE");
    }
    // S8 BR6, L290: a forecast or safety stock row of an FG item holds a Restrict key. The forecast history stays, so the item stays in Trash.
    // The parameter row is configuration, not history: the delete removes it with the item.
    if (reasons.has_forecast) {
        throw new ConflictError("Item tidak dapat dihapus permanen karena memiliki data forecast", "ITEM_HAS_FORECAST");
    }
    if (reasons.is_component) {
        const [usage] = await findRecipeUsage(tx, [id], { liveRecipesOnly: false });
        throw new ConflictError("Item tidak dapat dihapus permanen karena dipakai di resep", "ITEM_IN_RECIPE", {
            recipes: usage?.recipes ?? [],
            recipes_total: usage?.recipes_total ?? 0,
        });
    }
}

// BR26, BR13: one permanent delete of one item of the type in Trash. A missing Trash row means 404 or 409.
// The SKU is free again afterwards (BR2). A live item or an item of the other type stays.
// Lock, then read the reasons, then delete. The Restrict FK stays the last guard (N10: generic 409 CONFLICT).
export const deleteTrashedItem = async (type: ItemTypeValue, id: string): Promise<{ sku: string }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            const [held] = await lockTrashRow(tx, type, id);
            if (!held) {
                const current = await tx.item.findUnique({ where: { id }, select: { type: true } });
                if (!current || current.type !== type) throw itemNotFound();
                throw new ConflictError("Item belum ada di Trash", "CONFLICT");
            }
            const [reasons] = await readTrashReasons(tx, id);
            await refuseIfReferenced(tx, id, reasons!);
            // S4-1 D11: a PO line holds a Restrict key and is never deleted after posting. The row lock above blocks a new line.
            const [purchase] = await tx.$queryRaw<Array<{ has_purchase: boolean }>>`
                SELECT EXISTS (SELECT 1 FROM purchase_order_items WHERE purchase_order_items.item_id = ${id}) AS has_purchase`;
            if (purchase?.has_purchase) {
                throw new ConflictError("Item tidak dapat dihapus permanen karena memiliki data pembelian", "ITEM_HAS_PURCHASE");
            }
            await tx.$executeRaw`DELETE FROM finish_good_forecast_params WHERE item_id = ${id}`;
            await tx.$executeRaw`DELETE FROM items WHERE id = ${id} AND type = ${type}::"ItemType" AND deleted_at IS NOT NULL`;
            return { sku: held.sku };
        });
    } catch (error) {
        if (isItemRestrictViolation(error)) {
            throw new ConflictError("Item tidak dapat dihapus permanen karena masih dipakai data lain", "CONFLICT");
        }
        throw error;
    }
};

export type CleanTrashResult = { count: number; skipped: number; skus: string[]; skips: CleanTrashSkips };

// N6, D14, F2 (BR26): lock every Trash row of the type in id order first. Then read the four reasons in a new
// statement: a statement sees only the commits made before it starts, so a save that commits during the wait is
// seen. A protected row is counted in `skips` (once, under its first reason), never refused with a 409.
// The rows that are not protected are deleted in one statement (its RETURNING gives `count` and the SKUs).
// A restore of a locked row waits for the commit: it then finds the row gone (404), or restores a skipped
// row after the answer. The FK stays the last guard; no writer can add a reference to a locked row (each needs its row lock).
export async function cleanItemTrashIn(tx: Prisma.TransactionClient, type: ItemTypeValue): Promise<CleanTrashResult> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items
        WHERE type = ${type}::"ItemType" AND deleted_at IS NOT NULL
        ORDER BY id
        FOR UPDATE`;
    const lockedIds = locked.map((row) => row.id);
    const skips: CleanTrashSkips = { issuance: 0, stock: 0, recipe: 0, component: 0, forecast: 0, purchase: 0 };
    if (lockedIds.length === 0) return { count: 0, skipped: 0, skus: [], skips };
    const reasons = await tx.$queryRaw<Array<{ id: string; has_purchase: boolean } & TrashReasons>>`
        SELECT id,
            EXISTS (SELECT 1 FROM purchase_order_items WHERE purchase_order_items.item_id = items.id) AS has_purchase,
            EXISTS (SELECT 1 FROM item_issuances WHERE item_issuances.item_id = items.id) AS has_issuance,
            (EXISTS (SELECT 1 FROM item_stock_balances WHERE item_stock_balances.item_id = items.id)
                OR EXISTS (SELECT 1 FROM item_stock_movements WHERE item_stock_movements.item_id = items.id)
                OR EXISTS (SELECT 1 FROM stock_transfer_items WHERE stock_transfer_items.item_id = items.id)
                OR EXISTS (SELECT 1 FROM stock_opname_items WHERE stock_opname_items.item_id = items.id)
                OR EXISTS (SELECT 1 FROM item_stock_outlet_return_lines WHERE item_stock_outlet_return_lines.item_id = items.id)
                OR EXISTS (SELECT 1 FROM item_stock_disposal_lines WHERE item_stock_disposal_lines.item_id = items.id)) AS has_stock,
            EXISTS (SELECT 1 FROM production_recipes WHERE production_recipes.item_id = items.id) AS has_recipe,
            EXISTS (SELECT 1 FROM production_recipe_lines WHERE production_recipe_lines.component_item_id = items.id) AS is_component,
            ${HAS_FORECAST_SQL} AS has_forecast
        FROM items
        WHERE id = ANY(${lockedIds}::text[])
        ORDER BY id`;
    const ids: string[] = [];
    for (const row of reasons) {
        if (row.has_issuance) skips.issuance += 1;
        else if (row.has_stock) skips.stock += 1;
        else if (row.has_recipe) skips.recipe += 1;
        else if (row.is_component) skips.component += 1;
        else if (row.has_forecast) skips.forecast += 1;
        else if (row.has_purchase) skips.purchase += 1;
        else ids.push(row.id);
    }
    const skipped = skips.issuance + skips.stock + skips.recipe + skips.component + skips.forecast + skips.purchase;
    if (ids.length === 0) return { count: 0, skipped, skus: [], skips };
    // S8 BR6: the parameter rows of the deleted items go first (Restrict key; configuration, not history).
    await tx.$executeRaw`DELETE FROM finish_good_forecast_params WHERE item_id = ANY(${ids}::text[])`;
    const rows = await tx.$queryRaw<Array<{ sku: string }>>`
        DELETE FROM items WHERE id = ANY(${ids}::text[]) RETURNING sku`;
    return { count: rows.length, skipped, skus: rows.map((row) => row.sku).sort(), skips };
}

// The SKU is free again afterwards (BR2). Other types and live items stay.
export const cleanItemTrash = async (type: ItemTypeValue): Promise<CleanTrashResult> => {
    try {
        return await prisma.$transaction((tx) => cleanItemTrashIn(tx, type), { maxWait: 10_000, timeout: 60_000 });
    } catch (error) {
        if (isItemRestrictViolation(error)) {
            throw new ConflictError("Sampah item berubah saat dibersihkan, coba lagi", "CONFLICT");
        }
        throw error;
    }
};
