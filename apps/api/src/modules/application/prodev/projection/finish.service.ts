import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { lockGroup, lockOpenProjection, memberHasRmRole } from "../internal/prodev.lock.shared.js";
import type { ResponseProdevFinishDTO } from "./finish.schema.js";

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/**
 * Selesai Proyeksi (BR13): in one transaction the members become ACTIVE and the Projection FINISHED.
 * Lock order: Projection, group, member items (N2, D14). Under the item lock it re-checks that no member has an active RM
 * role (IM12): 409 PRODEV_OPEN_MEMBER otherwise, nothing written, because finish is an exception to IM5 that is safe only for FG-only members. A Projection that is not OPEN, so a second call too, and a
 * Projection with a DRAFT Prodev Work Order return 409. Throws NotFoundError for an unknown id.
 */
export const finish = async (projectionId: string, actorEmail: string): Promise<ResponseProdevFinishDTO> =>
    prisma.$transaction(async (tx) => {
        const locked = await lockOpenProjection(tx, projectionId);
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({ where: { projection_id: projectionId }, select: { fg_id: true } });
        const fgIds = members.map((member) => member.fg_id);
        const items = await lockItems(tx, fgIds);
        if (fgIds.some((id) => items.get(id)?.rm_role)) throw memberHasRmRole();
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: projectionId, status: "DRAFT" } }) > 0) {
            throw new ConflictError("Proyeksi masih punya Work Order Prodev berstatus DRAFT. Simpan atau hapus dulu.");
        }
        await tx.item.updateMany({ where: { id: { in: fgIds } }, data: { status: "ACTIVE", updated_by: actorEmail } });
        const finishedAt = new Date();
        const updated = await tx.prodevProjection.update({
            where: { id: projectionId },
            data: { status: "FINISHED", finished_at: finishedAt, finished_by: actorEmail, updated_by: actorEmail, version: { increment: 1 } },
        });
        return {
            id: updated.id,
            status: "FINISHED",
            version: updated.version,
            member_count: fgIds.length,
            finished_at: finishedAt,
            finished_by: actorEmail,
        };
    }, TX_OPTIONS);
