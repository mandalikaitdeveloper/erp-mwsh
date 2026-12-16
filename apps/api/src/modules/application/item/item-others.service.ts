import { Prisma } from "@prisma/client";
import type { BulkOthersItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../config/prisma.js";
import { ConflictError } from "../../../lib/errors.js";
import { findOpenProdevMembers, PRODEV_MANAGED_MESSAGE } from "../../../lib/recipe-write.js";
import type { ItemTypeValue } from "./item.service.js";

// Bulk Others on or off (BR22, D14, N9). The controller owns the activity log (A04).

type LockedItem = { id: string; sku: string; type: ItemTypeValue; deleted_at: Date | null; is_others: boolean };

// S9a BR14: the Others flag of a member of an OPEN Projection belongs to Prodev. The whole batch is refused.
const prodevManaged = (skus: string[]) => new ConflictError(PRODEV_MANAGED_MESSAGE, "CONFLICT", { skus });

const refusedBatch = (skus: string[], missingIds: string[]) =>
    new ConflictError(
        "Sebagian item tidak ada atau sudah di Trash. Muat ulang lalu coba lagi.",
        "CONFLICT",
        { skus, missing_ids: missingIds },
    );

// One transaction: lock the rows in id order, check each, update in one statement. The SKU of an
// id of the other type is never returned: that id counts as missing.
export const bulkChangeItemOthers = async (
    type: ItemTypeValue,
    input: BulkOthersItemDTO,
    actorEmail: string,
): Promise<{ count: number; skus: string[] }> =>
    prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<LockedItem[]>`
            SELECT id, sku, type, deleted_at, is_others FROM items
            WHERE id IN (${Prisma.join(input.ids)})
            ORDER BY id FOR UPDATE`;
        const ofType = locked.filter((row) => row.type === type);
        const found = new Set(ofType.map((row) => row.id));
        const missingIds = input.ids.filter((id) => !found.has(id));
        const trashedSkus = ofType.filter((row) => row.deleted_at !== null).map((row) => row.sku).sort();
        if (missingIds.length > 0 || trashedSkus.length > 0) throw refusedBatch(trashedSkus, missingIds);

        // BR14, D14: after the row locks, in a new statement. Only a row whose flag changes counts.
        if (type === "FG") {
            const changing = ofType.filter((row) => row.is_others !== input.is_others);
            const managed = await findOpenProdevMembers(tx, changing.map((row) => row.id));
            if (managed.size > 0) throw prodevManaged(changing.filter((row) => managed.has(row.id)).map((row) => row.sku).sort());
        }

        const { count } = await tx.item.updateMany({
            where: { id: { in: input.ids }, type, deleted_at: null },
            data: { is_others: input.is_others, version: { increment: 1 }, updated_by: actorEmail },
        });
        return { count, skus: ofType.map((row) => row.sku).sort() };
    });
