import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import { lockItemsInOrder } from "../../../../lib/recipe-write.js";
import { lockGroup, lockOpenProjection } from "../internal/prodev.lock.shared.js";
import type { ResponseProdevFinishDTO } from "./finish.schema.js";

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/**
 * Selesai Proyeksi (BR15): in one transaction the member items become ACTIVE and the Projection FINISHED.
 * Lock order (BR20, AB6): Projection, group, member items in one pass by id. A Projection that is not OPEN, so a second
 * call too, and a Projection with a DRAFT Prodev Work Order return 409. An unknown id and an old Projection (no item
 * member, BR1) throw NotFoundError.
 */
export const finish = async (projectionId: string, actorEmail: string): Promise<ResponseProdevFinishDTO> =>
    prisma.$transaction(async (tx) => {
        const locked = await lockOpenProjection(tx, projectionId);
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({
            where: { projection_id: projectionId, item_id: { not: null } },
            select: { item_id: true },
        });
        const itemIds = members.flatMap((member) => (member.item_id === null ? [] : [member.item_id]));
        await lockItemsInOrder(tx, itemIds);
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: projectionId, item_id: { not: null }, status: "DRAFT" } }) > 0) {
            throw new ConflictError("Proyeksi masih punya Work Order Prodev berstatus DRAFT. Simpan atau hapus dulu.");
        }
        await tx.item.updateMany({
            where: { id: { in: itemIds } },
            data: { status: "ACTIVE", updated_by: actorEmail, version: { increment: 1 } },
        });
        const finishedAt = new Date();
        const updated = await tx.prodevProjection.update({
            where: { id: projectionId },
            data: { status: "FINISHED", finished_at: finishedAt, finished_by: actorEmail, updated_by: actorEmail, version: { increment: 1 } },
        });
        return {
            id: updated.id,
            status: "FINISHED",
            version: updated.version,
            member_count: itemIds.length,
            finished_at: finishedAt,
            finished_by: actorEmail,
        };
    }, TX_OPTIONS);
