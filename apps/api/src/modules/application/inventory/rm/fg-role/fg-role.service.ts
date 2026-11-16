import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../../config/prisma.js";
import { getOrCreateSize } from "../../../../../lib/get-or-create.js";
import { itemRoleForbidden, type ItemActor } from "../../shared/item-access.shared.js";
import { prodevOpenFgError } from "../../shared/prodev-member.shared.js";
import {
    ROLE_TX_OPTIONS,
    assertFGRoleRemovable,
    fractionalObligationError,
    hasFractionalObligation,
    isProdevProtectedFg,
    lastRoleError,
    lockRoleItem,
    mapRoleLockConflict,
    readRoleResponse,
    roleActiveError,
    roleNotActiveError,
} from "../../shared/item-role.shared.js";
import { enqueueItemSheetSync } from "../../shared/item-sheet.shared.js";
import type { RequestAddFGRoleDTO, ResponseItemRoleDTO } from "./fg-role.schema.js";

/*
 * POST/DELETE /inventory/rm/:slug/fg-role (api.md "New endpoints", flow.md#roles). The route checks the
 * FG key; the service checks it again after the item lock (IM6), then the guards. The slug resolves in
 * the RM menu (canonical, then the RM legacy slug).
 */

/** Adds the FG role, or re-activates the kept row (IM7); refused while a fractional obligation exists (IM9). */
export const addFGRole = async (slug: string, data: RequestAddFGRoleDTO, actor: ItemActor): Promise<ResponseItemRoleDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRoleItem(tx, slug, "RM");
        if (!actor.can(PERMISSIONS.inventory.fgWrite)) throw itemRoleForbidden();
        if (locked.fg_role) throw roleActiveError("FG");
        if (await hasFractionalObligation(tx, locked.id)) throw fractionalObligationError();

        const sizeId = (await getOrCreateSize(tx, data.size)).id;
        const fields = { gender: data.gender ?? "UNISEX", size_id: sizeId, description: data.description ?? null };
        await tx.finishGoodDetail.upsert({
            where: { item_id: locked.id },
            create: { item_id: locked.id, ...fields },
            update: { ...fields, removed_at: null },
        });
        await tx.finishGoodForecastParam.upsert({ where: { fg_id: locked.id }, create: { fg_id: locked.id }, update: {} });
        await tx.item.update({ where: { id: locked.id }, data: { updated_by: actor.email } });
        return { before: locked, response: await readRoleResponse(tx, locked.id) };
    }, ROLE_TX_OPTIONS).catch((err: unknown) => { throw mapRoleLockConflict(err); });

    enqueueItemSheetSync({ id: result.before.id, slug: result.response.slug }, result.before, { fg_role: true, rm_role: result.before.rm_role });
    return result.response;
};

/** Soft-removes the FG role (removed_at, IM7) after the Prodev guards (IM12) and the guards of flow.md#roles. */
export const removeFGRole = async (slug: string, actor: ItemActor): Promise<ResponseItemRoleDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRoleItem(tx, slug, "RM");
        if (!actor.can(PERMISSIONS.inventory.fgDelete)) throw itemRoleForbidden();
        if (!locked.fg_role) throw roleNotActiveError("FG");
        if (!locked.rm_role) throw lastRoleError();
        if (await isProdevProtectedFg(tx, locked.id)) throw prodevOpenFgError();
        await assertFGRoleRemovable(tx, locked.id);

        await tx.finishGoodDetail.update({ where: { item_id: locked.id }, data: { removed_at: new Date() } });
        await tx.item.update({ where: { id: locked.id }, data: { updated_by: actor.email } });
        return { before: locked, response: await readRoleResponse(tx, locked.id) };
    }, ROLE_TX_OPTIONS).catch((err: unknown) => { throw mapRoleLockConflict(err); });

    enqueueItemSheetSync({ id: result.before.id, slug: result.response.slug }, result.before, { fg_role: false, rm_role: result.before.rm_role });
    return result.response;
};
