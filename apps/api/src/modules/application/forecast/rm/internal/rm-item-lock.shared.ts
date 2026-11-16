import type { Prisma } from "@prisma/client";
import { lockItems } from "../../../../../lib/item-lock.js";
import { itemNotFound } from "../../../inventory/shared/item-access.shared.js";
import { resolveItemIds } from "../../../inventory/shared/item-resolve.shared.js";

/*
 * Item lock of the RM planning writers (plan N3, flow.md#locks step 3, IM4): the slugs resolve to item
 * ids (canonical slug first, then the legacy RM slug, IM21), the items lock FOR UPDATE with every id
 * sorted ascending in one statement, and the role and Trash state are read after the lock. A missing
 * item, an item in Trash, and an item without an active RM role answer 404 ITEM_NOT_FOUND (N7).
 */

export type LockedRmItem = { id: string; is_others: boolean };

export const lockRmItemsBySlug = async (
    tx: Prisma.TransactionClient,
    slugs: readonly string[],
    message = "RM tidak ditemukan / sudah dihapus",
): Promise<Map<string, LockedRmItem>> => {
    const unique = [...new Set(slugs)];
    const idBySlug = await resolveItemIds(tx, unique, "RM");
    if (idBySlug.size !== unique.length) throw itemNotFound(message);
    const locked = await lockItems(tx, [...idBySlug.values()]);
    const bySlug = new Map<string, LockedRmItem>();
    for (const slug of unique) {
        const item = locked.get(idBySlug.get(slug)!);
        if (!item || item.deleted_at !== null || !item.rm_role) throw itemNotFound(message);
        bySlug.set(slug, { id: item.id, is_others: item.is_others });
    }
    return bySlug;
};

export const lockRmItem = async (tx: Prisma.TransactionClient, slug: string, message?: string): Promise<LockedRmItem> =>
    (await lockRmItemsBySlug(tx, [slug], message)).get(slug)!;

/** Locks every slug that is a live RM item and returns the ids; the others are left out (bulk reset skips them). */
export const lockLiveRmIds = async (tx: Prisma.TransactionClient, slugs: readonly string[]): Promise<string[]> => {
    const idBySlug = await resolveItemIds(tx, [...new Set(slugs)], "RM");
    const locked = await lockItems(tx, [...idBySlug.values()]);
    return [...locked.values()].filter((item) => item.deleted_at === null && item.rm_role).map((item) => item.id);
};
