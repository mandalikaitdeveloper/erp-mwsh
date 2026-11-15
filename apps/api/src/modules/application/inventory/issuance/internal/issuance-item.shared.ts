import { Prisma } from "@prisma/client";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { lockItems, type LockedItem } from "../../../../../lib/item-lock.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { itemNotFound } from "../../shared/item-access.shared.js";
import { resolveItemId, type ItemMenuSource } from "../../shared/item-resolve.shared.js";

/*
 * Issuance on the item master (plan T8; IM1b, IM4, IM9, IM21; N3): both menus read and write item_issuances.
 * A writer resolves the slug (canonical, then the legacy slug of its menu), locks the item row first
 * (lib/item-lock.ts), then reads the roles from the locked row. A menu item is an item that is not in
 * Trash and whose role of that menu is active (IM2). The PENDING block no longer exists: every
 * ItemStatus accepts an issuance (flow.md "Effects").
 */

const hasMenuRole = (item: LockedItem, source: ItemMenuSource): boolean => (source === "FG" ? item.fg_role : item.rm_role);

/**
 * Inside the writer's transaction: resolve the slug, lock the item, and check the state after the lock.
 * 404 ITEM_NOT_FOUND (N7) for an unknown slug, an item in Trash, or an item without the menu's active role.
 */
export const lockMenuItem = async (tx: Prisma.TransactionClient, slug: string, source: ItemMenuSource): Promise<LockedItem> => {
    const id = await resolveItemId(tx, slug, source);
    if (!id) throw itemNotFound();
    const item = (await lockItems(tx, [id])).get(id);
    if (!item || item.deleted_at !== null || !hasMenuRole(item, source)) throw itemNotFound();
    return item;
};

/** The locked items of an import chunk that a row may write: not in Trash and with the menu's active role. */
export const lockMenuItems = async (tx: Prisma.TransactionClient, ids: readonly string[], source: ItemMenuSource): Promise<Map<string, LockedItem>> => {
    const locked = await lockItems(tx, ids);
    return new Map([...locked].filter(([, item]) => item.deleted_at === null && hasMenuRole(item, source)));
};

export const QTY_NOT_WHOLE_MESSAGE = "Kuantitas barang dengan peran FG harus bilangan bulat";

/** IM9: an item with the FG role takes whole quantities in every issuance write. */
export const qtyNotWhole = () => new ValidationError(QTY_NOT_WHOLE_MESSAGE, undefined, 422, ITEM_ERROR_CODE.STOCK_QTY_NOT_WHOLE);

export const assertWholeQuantities = (item: Pick<LockedItem, "fg_role">, quantities: readonly number[]): void => {
    if (item.fg_role && quantities.some((qty) => !Number.isInteger(qty))) throw qtyNotWhole();
};
