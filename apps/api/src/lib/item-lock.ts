import { Prisma, type ItemStatus } from "@prisma/client";

/*
 * Item lock (docs/modules/inventory/item-master/flow.md#locks step 3, IM4, plan N3).
 * Every writer that reads roles or permissions of an item calls lockItems with every item id of the
 * operation, before any other item-level read: stock postings, issuance writes, role add and removal,
 * status, Trash, restore, clean Trash, imports, recipe save, Prodev writes, and PO line writes.
 * Lock order: after domain/document locks and warehouse/outlet share locks (levels 1-2), before the
 * balance rows (level 4). src/lib never imports a module (A08).
 */

export type LockedItem = {
    id: string;
    status: ItemStatus;
    deleted_at: Date | null;
    is_others: boolean;
    // A role is active while its row exists with removed_at IS NULL (IM2).
    fg_role: boolean;
    rm_role: boolean;
};

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/**
 * Locks the item rows FOR UPDATE in one statement, ids sorted ascending, then reads their roles.
 * Two statements on purpose: under READ COMMITTED a statement that waited on a row lock still reads
 * other tables from its start snapshot, so a joined read would miss a role change committed meanwhile.
 * An id that does not exist is absent from the map; the caller answers 404 for it (L045).
 */
export async function lockItems(tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<Map<string, LockedItem>> {
    const ids = [...new Set(itemIds)].sort(compareText);
    if (ids.length === 0) return new Map();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE
    `;
    if (locked.length === 0) return new Map();
    const rows = await tx.$queryRaw<LockedItem[]>`
        SELECT i.id, i.status, i.deleted_at, i.is_others,
               (fg.item_id IS NOT NULL AND fg.removed_at IS NULL) AS fg_role,
               (rm.item_id IS NOT NULL AND rm.removed_at IS NULL) AS rm_role
        FROM items i
        LEFT JOIN finish_good_details fg ON fg.item_id = i.id
        LEFT JOIN raw_material_details rm ON rm.item_id = i.id
        WHERE i.id IN (${Prisma.join(locked.map((row) => row.id))})
    `;
    return new Map(rows.map((row) => [row.id, row]));
}
