import type { Prisma } from "@prisma/client";

/** The anchor group item that a soft delete removed, for the activity log (anchor group BR18). */
export type RemovedAnchorGroupItem = { group_name: string; role: "ANCHOR" | "MEMBER"; yield_per_anchor_unit: number | null };

/** Anchor group BR18: a trashed item with the RM role leaves its group (rm_id = the item id after T1). */
export const removeAnchorGroupItem = async (tx: Prisma.TransactionClient, rmId: string): Promise<RemovedAnchorGroupItem | null> => {
    const item = await tx.rmAnchorGroupItem.findUnique({
        where:  { rm_id: rmId },
        select: { role: true, yield_per_anchor_unit: true, group: { select: { name: true } } },
    });
    await tx.rmAnchorGroupItem.deleteMany({ where: { rm_id: rmId } });
    return item
        ? { group_name: item.group.name, role: item.role, yield_per_anchor_unit: item.yield_per_anchor_unit?.toNumber() ?? null }
        : null;
};
