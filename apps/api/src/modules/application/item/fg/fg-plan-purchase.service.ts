import { Prisma } from "@prisma/client";
import type { BulkPlanPurchaseItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import type { ItemTypeValue } from "../item.service.js";
import { assertNotUsedInRecipe } from "../item-recipe-usage.service.js";
import {
    assertGroupMoveFence, guardGroupMove, lockGroupMoveUnits, lockSetChanged, predictGroupsAfterPlanPurchase, recordGroupMove,
} from "../../forecast/internal/sign-off/recommendation-group-move.shared.js";

// Bulk "Rencanakan Pembelian" on or off (BR10, BR30, D14, N7). The controller owns the activity log (A04).

type LockedItem = { id: string; sku: string; type: ItemTypeValue; deleted_at: Date | null; plan_purchase: boolean; special_test_required: boolean };

const refusedBatch = (skus: string[], missingIds: string[]) =>
    new ConflictError(
        "Sebagian item tidak ada atau sudah di Trash. Muat ulang lalu coba lagi.",
        "CONFLICT",
        { skus, missing_ids: missingIds },
    );

// BR10: one query lists the SKUs of the locked items that hold a supplier row, so the reply names
// every item that blocks the batch. The same message as the edit (BR6).
const assertBulkOffWithoutRows = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<void> => {
    const rows = await tx.itemSupplier.findMany({
        where: { item_id: { in: [...itemIds] } },
        select: { item: { select: { sku: true } } },
    });
    const skus = [...new Set(rows.map((row) => row.item.sku))].sort();
    if (skus.length === 0) return;
    throw new ConflictError(
        "Hapus semua supplier sebelum mematikan Rencanakan Pembelian.",
        "ITEM_HAS_SUPPLIERS",
        { skus },
    );
};

// One transaction: lock the rows in id order, check each, then update in one statement. The SKU of
// an id of the other type is never returned: that id counts as missing. The supplier check runs
// under the item row lock, so a parallel edit that adds a row is seen (AB3).
export const bulkChangeItemPlanPurchase = (
    type: ItemTypeValue,
    input: BulkPlanPurchaseItemDTO,
    actorEmail: string,
): Promise<BulkPlanPurchaseResult> => prisma.$transaction((tx) => bulkChangeItemPlanPurchaseWithClient(tx, type, input, actorEmail));

type BulkPlanPurchaseResult = { count: number; skus: string[]; clearedSkus: string[] };

// The body of the transaction. Exported for the interleave tests, which pass a wrapped client (C1-R1-F5).
export const bulkChangeItemPlanPurchaseWithClient = async (
    tx: Prisma.TransactionClient,
    type: ItemTypeValue,
    input: BulkPlanPurchaseItemDTO,
    actorEmail: string,
): Promise<BulkPlanPurchaseResult> => {
    // Recommendation approval BR3, PF6, A14: the flag decides whether a `KT` FG item is TESTER, so the change can move
    // WOs to another unit. The unit locks of every origin and destination come before the item row locks.
    const groupMove = await lockGroupMoveUnits(tx, await predictGroupsAfterPlanPurchase(tx, input.ids, type, input.plan_purchase));
    const locked = await tx.$queryRaw<LockedItem[]>`
        SELECT id, sku, type, deleted_at, plan_purchase, special_test_required FROM items
        WHERE id IN (${Prisma.join(input.ids)})
        ORDER BY id FOR UPDATE`;
    const ofType = locked.filter((row) => row.type === type);
    const found = new Set(ofType.map((row) => row.id));
    const missingIds = input.ids.filter((id) => !found.has(id));
    const trashedSkus = ofType.filter((row) => row.deleted_at !== null).map((row) => row.sku).sort();
    if (missingIds.length > 0 || trashedSkus.length > 0) throw refusedBatch(trashedSkus, missingIds);
    // C1-R1-F5: the prediction reads live items only. A live item that the prediction did not read left Trash after it, so
    // its units were not locked: the write would move its WOs without a guard.
    if (ofType.some((row) => row.deleted_at === null && !groupMove.destinations.has(row.id))) throw lockSetChanged();
    await assertGroupMoveFence(tx, groupMove);

    if (!input.plan_purchase) await assertBulkOffWithoutRows(tx, ofType.map((row) => row.id));
    // BR30: a live recipe that uses one of the rows that turn off refuses the whole batch (AB14).
    if (!input.plan_purchase) {
        const turningOff = ofType.filter((row) => row.plan_purchase).map(({ id, sku }) => ({ id, sku }));
        await assertNotUsedInRecipe(tx, turningOff);
    }

    // Steps 4 and 5 of the move: a locked unit, or a WO that cannot move, refuses the whole batch with 409.
    const moved = await guardGroupMove(tx, groupMove);
    const { count } = await tx.item.updateMany({
        where: { id: { in: input.ids }, type, deleted_at: null },
        // qc special-test-required BR2: turning the setting off clears the flag in the same statement (the CHECK is the last guard).
        data: { plan_purchase: input.plan_purchase, ...(input.plan_purchase ? {} : { special_test_required: false }), version: { increment: 1 }, updated_by: actorEmail },
    });
    await recordGroupMove(tx, groupMove, moved, actorEmail);
    // BE-SEC-01: the SKUs whose flag this statement clears, for the activity text.
    const clearedSkus = input.plan_purchase ? [] : ofType.filter((row) => row.special_test_required).map((row) => row.sku).sort();
    return { count, skus: ofType.map((row) => row.sku).sort(), clearedSkus };
};
