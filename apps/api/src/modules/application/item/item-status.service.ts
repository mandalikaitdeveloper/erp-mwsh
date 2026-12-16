import { Prisma } from "@prisma/client";
import type { BulkStatusItemDTO } from "@erp/shared/item/item.schema";
import prisma from "../../../config/prisma.js";
import { ConflictError } from "../../../lib/errors.js";
import { findOpenProdevMembers, PRODEV_MANAGED_MESSAGE } from "../../../lib/recipe-write.js";
import type { ItemTypeValue } from "./item.service.js";

// Bulk status (BR7, D14, N3). The controller owns the activity log (A04).

type LockedItem = { id: string; sku: string; type: ItemTypeValue; deleted_at: Date | null; status: BulkStatusItemDTO["status"] };

// S9a BR14: a status change of a member of an OPEN Projection belongs to Prodev. The whole batch is refused, so the user
// removes the member and sends the rest again.
const prodevManaged = (skus: string[]) => new ConflictError(PRODEV_MANAGED_MESSAGE, "CONFLICT", { skus });

const refusedBatch = (skus: string[], missingIds: string[]) =>
    new ConflictError(
        "Sebagian item tidak ada atau sudah di Trash. Muat ulang lalu coba lagi.",
        "CONFLICT",
        { skus, missing_ids: missingIds },
    );

// One transaction: lock the rows in id order, check each, update in one statement. Two bulks on
// the same ids lock in the same order, so they wait and do not deadlock. The SKU of an id of the
// other type is never returned: that id counts as missing.
export const bulkChangeItemStatus = async (
    type: ItemTypeValue,
    input: BulkStatusItemDTO,
    actorEmail: string,
): Promise<{ count: number; skus: string[] }> =>
    prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<LockedItem[]>`
            SELECT id, sku, type, deleted_at, status FROM items
            WHERE id IN (${Prisma.join(input.ids)})
            ORDER BY id FOR UPDATE`;
        const ofType = locked.filter((row) => row.type === type);
        const found = new Set(ofType.map((row) => row.id));
        const missingIds = input.ids.filter((id) => !found.has(id));
        const trashedSkus = ofType.filter((row) => row.deleted_at !== null).map((row) => row.sku).sort();
        if (missingIds.length > 0 || trashedSkus.length > 0) throw refusedBatch(trashedSkus, missingIds);

        // BR14, D14: after the row locks, in a new statement. Only a row whose status changes counts.
        if (type === "FG") {
            const changing = ofType.filter((row) => row.status !== input.status);
            const managed = await findOpenProdevMembers(tx, changing.map((row) => row.id));
            if (managed.size > 0) throw prodevManaged(changing.filter((row) => managed.has(row.id)).map((row) => row.sku).sort());
        }

        const { count } = await tx.item.updateMany({
            where: { id: { in: input.ids }, type, deleted_at: null },
            data: { status: input.status, version: { increment: 1 }, updated_by: actorEmail },
        });
        return { count, skus: ofType.map((row) => row.sku).sort() };
    });
