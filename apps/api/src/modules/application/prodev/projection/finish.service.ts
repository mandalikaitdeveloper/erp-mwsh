import prisma from "../../../../config/prisma.js";
import { ConflictError } from "../../../../lib/errors.js";
import { lockFgs, lockGroup, lockOpenProjection } from "../internal/prodev.lock.shared.js";
import type { ResponseProdevFinishDTO } from "./finish.schema.js";

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/**
 * Selesai Proyeksi (BR13): in one transaction the members become ACTIVE and the Projection FINISHED.
 * Lock order: Projection, group, FG (N2). A Projection that is not OPEN, so a second call too, and a
 * Projection with a DRAFT Prodev Work Order return 409. Throws NotFoundError for an unknown id.
 */
export const finish = async (projectionId: string, actorEmail: string): Promise<ResponseProdevFinishDTO> =>
    prisma.$transaction(async (tx) => {
        const locked = await lockOpenProjection(tx, projectionId);
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({ where: { projection_id: projectionId }, select: { fg_id: true } });
        const fgIds = members.map((member) => member.fg_id);
        await lockFgs(tx, [], fgIds);
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: projectionId, status: "DRAFT" } }) > 0) {
            throw new ConflictError("Proyeksi masih punya Work Order Prodev berstatus DRAFT. Simpan atau hapus dulu.");
        }
        await tx.finishGood.updateMany({ where: { id: { in: fgIds } }, data: { status: "ACTIVE", updated_by: actorEmail } });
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
