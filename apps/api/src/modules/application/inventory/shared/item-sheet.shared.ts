import { enqueueFGSheetSync } from "../../../../queues/fg-sheet.queue.js";
import { enqueueRMSheetSync } from "../rm/sheet/sheet.queue.js";
import type { ItemRoleFlags } from "./item-access.shared.js";

/**
 * IM20 (flow.md "Refresh both views"): after a mutation commits, one sheet job per role from the roles
 * before and after it: an upsert for each active role, a delete for each role the mutation removed or
 * trashed. Pass `after` = no role for a Trash. J02: never call it inside the transaction.
 */
export const enqueueItemSheetSync = (
    item: { id: string; slug: string },
    before: ItemRoleFlags,
    after: ItemRoleFlags,
): void => {
    if (after.fg_role) void enqueueFGSheetSync({ action: "upsert", fgId: item.id });
    else if (before.fg_role) void enqueueFGSheetSync({ action: "delete", fgId: item.id });
    if (after.rm_role) void enqueueRMSheetSync({ action: "upsert", rawMaterialId: item.id });
    else if (before.rm_role) void enqueueRMSheetSync({ action: "delete", rawMaterialId: item.id, slug: item.slug });
};

export const NO_ROLE: ItemRoleFlags = { fg_role: false, rm_role: false };
