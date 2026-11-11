import type { Prisma } from "@prisma/client";
import { enqueueRMSheetSync } from "../rm/sheet/sheet.queue.js";

/** The anchor group item that a soft delete removed, for the activity log (anchor group BR18). */
export type RemovedAnchorGroupItem = { group_name: string; role: "ANCHOR" | "MEMBER"; yield_per_anchor_unit: number | null };

/**
 * Moves one live RM to trash inside the caller's transaction. The caller checks that the RM is live.
 * Lock first, read after: an anchor group save holds this row FOR SHARE while it adds the RM (D14).
 */
export const trashRawMaterial = async (
    tx: Prisma.TransactionClient,
    rmId: string,
    actorEmail: string,
): Promise<RemovedAnchorGroupItem | null> => {
    await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
    await tx.rawMaterial.update({
        where: { id: rmId },
        data:  { deleted_at: new Date(), updated_by: actorEmail },
    });
    // Anchor group BR18: a deleted RM leaves its group, so the group stays valid for its other RM.
    const item = await tx.rmAnchorGroupItem.findUnique({
        where:  { rm_id: rmId },
        select: { role: true, yield_per_anchor_unit: true, group: { select: { name: true } } },
    });
    await tx.rmAnchorGroupItem.deleteMany({ where: { rm_id: rmId } });
    return item
        ? { group_name: item.group.name, role: item.role, yield_per_anchor_unit: item.yield_per_anchor_unit?.toNumber() ?? null }
        : null;
};

/** Restores one trashed RM inside the caller's transaction. The caller checks that the RM is in trash. */
export const restoreRawMaterial = async (
    tx: Prisma.TransactionClient,
    rmId: string,
    actorEmail: string,
): Promise<void> => {
    await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
    await tx.rawMaterial.update({
        where: { id: rmId },
        data:  { deleted_at: null, updated_by: actorEmail },
    });
};

/** Syncs the RM sheet after the trash or restore transaction commits (J02: no queue call inside it). */
export const enqueueRawMaterialTrashSync = (action: "delete" | "upsert", rm: { id: string; slug: string }): void => {
    void (action === "delete"
        ? enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug })
        : enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id }));
};
