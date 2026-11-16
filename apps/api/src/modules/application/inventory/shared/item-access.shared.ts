import { Prisma } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import type { ItemRolesDTO } from "@erp/shared/inventory/item/item.fields";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";

/*
 * Item master access rules shared by the FG and RM menus (docs/modules/inventory/item-master/api.md
 * "Permission matrix", IM5, IM19). The route checks the key of its menu; these helpers check the keys
 * of the other roles after the item lock (IM4, lib/item-lock.ts).
 */

/** The acting user as the service sees it: the email for audit columns and a key check (hasPerm). */
export type ItemActor = { email: string; can: (key: PermissionKey) => boolean };

/** Active roles of a locked item (IM2): a role is active while its row exists with removed_at IS NULL. */
export type ItemRoleFlags = { fg_role: boolean; rm_role: boolean };

const ROLE_KEYS = {
    write: { fg: PERMISSIONS.inventory.fgWrite, rm: PERMISSIONS.inventory.rmWrite },
    delete: { fg: PERMISSIONS.inventory.fgDelete, rm: PERMISSIONS.inventory.rmDelete },
} as const;

export const itemRoles = (flags: ItemRoleFlags): ItemRolesDTO => [
    ...(flags.fg_role ? (["FG"] as const) : []),
    ...(flags.rm_role ? (["RM"] as const) : []),
];

/** True when the actor holds the write or delete key of every active role of the item (IM5). */
export const hasRoleKeys = (flags: ItemRoleFlags, actor: ItemActor, action: keyof typeof ROLE_KEYS): boolean =>
    (!flags.fg_role || actor.can(ROLE_KEYS[action].fg)) && (!flags.rm_role || actor.can(ROLE_KEYS[action].rm));

export const itemRoleForbidden = () =>
    new ForbiddenError("Akses ditolak: perubahan ini butuh izin untuk setiap peran barang (FG dan RM).", ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);

export const assertRoleKeys = (flags: ItemRoleFlags, actor: ItemActor, action: keyof typeof ROLE_KEYS): void => {
    if (!hasRoleKeys(flags, actor, action)) throw itemRoleForbidden();
};

/** N7: slug, legacy slug, or SKU not found, or an item in Trash for a write. */
export const itemNotFound = (message = "Barang tidak ditemukan") => new NotFoundError(message, ITEM_ERROR_CODE.ITEM_NOT_FOUND);

/** IM1a: the SKU is the integration SKU once the item has an FG role row (N7 ITEM_SKU_LOCKED, 422). */
export const itemSkuLocked = () => new ValidationError(
    "SKU tidak dapat diubah setelah barang punya peran FG.",
    [{ path: ["sku"], message: "SKU tidak dapat diubah setelah barang punya peran FG." }],
    422,
    ITEM_ERROR_CODE.ITEM_SKU_LOCKED,
);

/** IM1: the SKU is reserved in item_sku_registry, Trash and cleaned items included (N7 ITEM_SKU_TAKEN, 409). */
export const itemSkuTaken = () => new ConflictError(
    "SKU sudah dipakai barang lain (termasuk barang di Trash atau yang sudah dibersihkan).",
    ITEM_ERROR_CODE.ITEM_SKU_TAKEN,
);

/**
 * IM19: a writer of a shared item field (name, category, unit, is_others, status) needs fragrance access
 * when the item has a stored fragrance supplier link, whatever the state of its RM role. Same rule and
 * message as the RM edit guard (inventory/rm/rm.service.ts assertFragranceMaterialWrite). Call it after
 * the item lock, so a link committed meanwhile is seen.
 */
export const assertFragranceSharedWrite = async (
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    actor: ItemActor,
): Promise<void> => {
    if (itemIds.length === 0 || actor.can(PERMISSIONS.supplier.fragranceRead)) return;
    const linked = await tx.supplierMaterial.count({
        where: { raw_material_id: { in: [...itemIds] }, supplier: { is_fragrance: true } },
    });
    if (linked > 0) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
};
