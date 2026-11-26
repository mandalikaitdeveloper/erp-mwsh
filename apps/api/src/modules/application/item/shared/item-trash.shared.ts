import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import { ITEM_INCLUDE, itemNotFound, mapItem, type ItemTypeValue } from "./item.shared.js";

// Trash, restore, and Clean Trash of items (BR9). Controllers own the activity log (A04).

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

// One statement deletes and returns the SKUs for the log, so the count matches the rows removed.
// The SKU is free again afterwards (BR2). Other types and live items stay.
export const cleanItemTrash = async (type: ItemTypeValue): Promise<{ count: number; skus: string[] }> => {
    const rows = await prisma.$queryRaw<Array<{ sku: string }>>`
        DELETE FROM items WHERE type = ${type}::"ItemType" AND deleted_at IS NOT NULL RETURNING sku`;
    return { count: rows.length, skus: rows.map((row) => row.sku).sort() };
};
