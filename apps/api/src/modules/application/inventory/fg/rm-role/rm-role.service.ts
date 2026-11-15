import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../../config/prisma.js";
import { DEFAULT_RM_Z_VALUE } from "../../rm/rm.schema.js";
import { assertFragranceSharedWrite, itemRoleForbidden, type ItemActor } from "../../shared/item-access.shared.js";
import { assertNotOpenProdevMember } from "../../shared/prodev-member.shared.js";
import {
    ROLE_TX_OPTIONS,
    assertRMRoleRemovable,
    lastRoleError,
    lockRoleItem,
    mapRoleLockConflict,
    readRoleResponse,
    roleActiveError,
    roleNotActiveError,
} from "../../shared/item-role.shared.js";
import { enqueueItemSheetSync } from "../../shared/item-sheet.shared.js";
import type { RequestAddRMRoleDTO, ResponseItemRoleDTO } from "./rm-role.schema.js";

/*
 * POST/DELETE /inventory/fg/:slug/rm-role (api.md "New endpoints", flow.md#roles). The route checks the
 * RM key; the service checks it again after the item lock (IM6), then the guards. The slug resolves in
 * the FG menu (canonical, then the FG legacy slug).
 */

/** Adds the RM role, or re-activates the kept row by clearing removed_at (IM7). */
export const addRMRole = async (slug: string, data: RequestAddRMRoleDTO, actor: ItemActor): Promise<ResponseItemRoleDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRoleItem(tx, slug, "FG");
        if (!actor.can(PERMISSIONS.inventory.rmWrite)) throw itemRoleForbidden();
        if (locked.rm_role) throw roleActiveError("RM");
        // IM12: a Prodev member stays FG-only. IM19: a stored fragrance link needs fragrance access.
        await assertNotOpenProdevMember(tx, locked.id);
        await assertFragranceSharedWrite(tx, [locked.id], actor);

        const minStock = data.min_stock ?? null;
        await tx.rawMaterialDetail.upsert({
            where: { item_id: locked.id },
            create: { item_id: locked.id, min_stock: minStock },
            update: { removed_at: null, ...(data.min_stock !== undefined && { min_stock: minStock }) },
        });
        await tx.rawMaterialForecastParam.upsert({
            where: { rm_id: locked.id },
            create: { rm_id: locked.id, z_value: DEFAULT_RM_Z_VALUE },
            update: {},
        });
        await tx.item.update({ where: { id: locked.id }, data: { updated_by: actor.email } });
        return { before: locked, response: await readRoleResponse(tx, locked.id) };
    }, ROLE_TX_OPTIONS).catch((err: unknown) => { throw mapRoleLockConflict(err); });

    enqueueItemSheetSync({ id: result.before.id, slug: result.response.slug }, result.before, { fg_role: result.before.fg_role, rm_role: true });
    return result.response;
};

/** Soft-removes the RM role (removed_at, IM7) after the guards of flow.md#roles. */
export const removeRMRole = async (slug: string, actor: ItemActor): Promise<ResponseItemRoleDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRoleItem(tx, slug, "FG");
        if (!actor.can(PERMISSIONS.inventory.rmDelete)) throw itemRoleForbidden();
        if (!locked.rm_role) throw roleNotActiveError("RM");
        if (!locked.fg_role) throw lastRoleError();
        // IM19 (AB15): the removal is a write of an item with a stored fragrance link.
        await assertFragranceSharedWrite(tx, [locked.id], actor);
        await assertRMRoleRemovable(tx, locked.id);

        await tx.rawMaterialDetail.update({ where: { item_id: locked.id }, data: { removed_at: new Date() } });
        await tx.item.update({ where: { id: locked.id }, data: { updated_by: actor.email } });
        return { before: locked, response: await readRoleResponse(tx, locked.id) };
    }, ROLE_TX_OPTIONS).catch((err: unknown) => { throw mapRoleLockConflict(err); });

    enqueueItemSheetSync({ id: result.before.id, slug: result.response.slug }, result.before, { fg_role: result.before.fg_role, rm_role: false });
    return result.response;
};
