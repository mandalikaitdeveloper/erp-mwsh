import type { Prisma } from "@prisma/client";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import { ITEM_INCLUDE, itemNotFound, mapItem, type ItemTypeValue } from "./item.shared.js";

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

type TrashTransition = "TRASH" | "RESTORE";

const wrongState = (transition: TrashTransition) =>
    new ConflictError(
        transition === "TRASH" ? "Item sudah ada di Trash" : "Item tidak ada di Trash",
        "CONFLICT",
    );

// D12: one conditional write on (id, type, expected Trash state). A count of 0 means 404 or 409.
const changeTrashState = async (
    transition: TrashTransition,
    type: ItemTypeValue,
    id: string,
    actorEmail: string,
): Promise<ResponseItemDTO> =>
    prisma.$transaction(async (tx) => {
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
        return mapItem(await tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE }));
    });

export const trashItem = (type: ItemTypeValue, id: string, actorEmail: string) =>
    changeTrashState("TRASH", type, id, actorEmail);

export const restoreItem = (type: ItemTypeValue, id: string, actorEmail: string) =>
    changeTrashState("RESTORE", type, id, actorEmail);

// BR26, BR13: one conditional delete of one item of the type in Trash. A count of 0 means 404 or 409.
// The SKU is free again afterwards (BR2). A live item or an item of the other type stays.
// The Restrict FK refuses an item with issuance: P2010 or P2003 maps to 409 ITEM_HAS_ISSUANCE (no count first).
export const deleteTrashedItem = async (type: ItemTypeValue, id: string): Promise<{ sku: string }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            const rows = await tx.$queryRaw<Array<{ sku: string }>>`
                DELETE FROM items
                WHERE id = ${id} AND type = ${type}::"ItemType" AND deleted_at IS NOT NULL
                RETURNING sku`;
            const [deleted] = rows;
            if (deleted) return deleted;
            const current = await tx.item.findUnique({ where: { id }, select: { type: true } });
            if (!current || current.type !== type) throw itemNotFound();
            throw new ConflictError("Item belum ada di Trash", "CONFLICT");
        });
    } catch (error) {
        if (isItemRestrictViolation(error)) {
            throw new ConflictError(
                "Item tidak dapat dihapus permanen karena masih memiliki data pengeluaran",
                "ITEM_HAS_ISSUANCE",
            );
        }
        throw error;
    }
};

export type CleanTrashResult = { count: number; skipped: number; skus: string[] };

// N6, D14: locks the Trash rows of the type in id order, counts the rows with issuance as `skipped`, and
// deletes the other locked ids in one statement (its RETURNING gives `count` and the SKUs for the log).
// A restore of a locked row waits for the commit: it then finds the row gone (404), or restores a skipped
// row after the answer. The answer describes the locked snapshot. A new issuance row for a trashed item is
// impossible (BR3); the FK refuses a row that slipped through (409 CONFLICT, mapped by the caller).
export async function cleanItemTrashIn(tx: Prisma.TransactionClient, type: ItemTypeValue): Promise<CleanTrashResult> {
    const locked = await tx.$queryRaw<Array<{ id: string; has_issuance: boolean }>>`
        SELECT id, EXISTS (SELECT 1 FROM item_issuances WHERE item_issuances.item_id = items.id) AS has_issuance
        FROM items
        WHERE type = ${type}::"ItemType" AND deleted_at IS NOT NULL
        ORDER BY id
        FOR UPDATE`;
    const skipped = locked.filter((row) => row.has_issuance).length;
    const ids = locked.filter((row) => !row.has_issuance).map((row) => row.id);
    if (ids.length === 0) return { count: 0, skipped, skus: [] };
    const rows = await tx.$queryRaw<Array<{ sku: string }>>`
        DELETE FROM items WHERE id = ANY(${ids}::text[]) RETURNING sku`;
    return { count: rows.length, skipped, skus: rows.map((row) => row.sku).sort() };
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
