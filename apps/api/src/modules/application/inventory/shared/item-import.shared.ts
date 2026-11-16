import { Prisma } from "@prisma/client";
import { z } from "zod";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { SKU_HEADER_ALIASES } from "@erp/shared/inventory/item/item.fields";
import { lockItems } from "../../../../lib/item-lock.js";
import { logger } from "../../../../lib/logger.js";
import { enqueueFGSheetResyncAll } from "../fg/sheet/sheet.queue.js";
import { enqueueRMSheetResyncAll } from "../rm/sheet/sheet.queue.js";
import { hasRoleKeys, type ItemActor, type ItemRoleFlags } from "./item-access.shared.js";
import { resolveItemIds, type ItemMenuSource } from "./item-resolve.shared.js";

/*
 * FG and RM master imports on the item master (plan T6; api.md "Permission matrix" import rows; IM1b, IM5,
 * IM6, IM9, IM12, IM19, IM27, AB6, AB10, AB18). A row matches an item by its slug in the menu (canonical
 * slug, then the legacy slug of that menu, IM21) or by its SKU. The worker locks every matched item
 * (IM4, lib/item-lock.ts), reads the roles after the lock, and decides each row with decideImportRow.
 */

/** Keys an import job snapshots from the token at execute: the worker has no request context (J04). */
export const ITEM_IMPORT_ACTOR_KEYS = [
    PERMISSIONS.inventory.fgWrite,
    PERMISSIONS.inventory.fgDelete,
    PERMISSIONS.inventory.rmWrite,
    PERMISSIONS.inventory.rmDelete,
    PERMISSIONS.supplier.fragranceRead,
] as const satisfies readonly PermissionKey[];

export type ImportActorKey =(typeof ITEM_IMPORT_ACTOR_KEYS)[number];

/** An old job without the field gets no key, so every row that needs another key gets a row error. */
export const ImportActorKeysSchema = z
    .array(z.enum(ITEM_IMPORT_ACTOR_KEYS))
    .max(ITEM_IMPORT_ACTOR_KEYS.length)
    .default([]);

export const importActorKeysOf = (can: (key: PermissionKey) => boolean): ImportActorKey[] =>
    ITEM_IMPORT_ACTOR_KEYS.filter((key) => can(key));

export const importActorOf = (email: string, keys: readonly string[]): ItemActor => ({
    email,
    can: (key) => keys.includes(key),
});

/** IM1b: a file without a "SKU" column uses its old identity header (FG "CODE", RM "BARCODE") as SKU. */
export const normalizeSkuHeader = (headers: string[]): string[] => {
    if (headers.includes("SKU")) return headers;
    const aliases: readonly string[] = SKU_HEADER_ALIASES;
    const index = headers.findIndex((header) => aliases.includes(header));
    return index < 0 ? headers : headers.map((header, at) => (at === index ? "SKU" : header));
};

/** An item an import row matched, with its roles read after the lock (or without a lock in the preview). */
export type ImportTarget = {
    id: string;
    sku: string;
    slug: string;
    // The shared fields as stored (name, category, unit, is_others): a row that changes none of them edits no shared field.
    name: string;
    category_id: number | null;
    unit_id: number | null;
    is_others: boolean;
    deleted: boolean;
    // A role row exists (active or removed); the role is active while removed_at IS NULL (IM2).
    fg_row: boolean;
    rm_row: boolean;
    fg_role: boolean;
    rm_role: boolean;
};

type Reader = Pick<Prisma.TransactionClient, "$queryRaw">;

const readTargets = async (db: Reader, ids: readonly string[]): Promise<Map<string, ImportTarget>> => {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await db.$queryRaw<ImportTarget[]>(Prisma.sql`
        SELECT i.id, i.sku, i.slug, i.name, i.category_id, i.unit_id, i.is_others, (i.deleted_at IS NOT NULL) AS deleted,
               (fg.item_id IS NOT NULL) AS fg_row, (rm.item_id IS NOT NULL) AS rm_row,
               (fg.item_id IS NOT NULL AND fg.removed_at IS NULL) AS fg_role,
               (rm.item_id IS NOT NULL AND rm.removed_at IS NULL) AS rm_role
        FROM items i
        LEFT JOIN finish_good_details fg ON fg.item_id = i.id
        LEFT JOIN raw_material_details rm ON rm.item_id = i.id
        WHERE i.id = ANY(${unique}::text[])
    `);
    return new Map(rows.map((row) => [row.id, row]));
};

/** Preview read: no lock; the worker decides again under the item lock. */
export const readImportTargets = readTargets;

/** Worker read: locks every item of the chunk in one sorted statement first (IM4, D14). */
export const lockImportTargets = async (tx: Prisma.TransactionClient, ids: readonly string[]): Promise<Map<string, ImportTarget>> => {
    await lockItems(tx, ids);
    return readTargets(tx, ids);
};

export type ImportRowKey = { slug: string | null; sku: string };

/**
 * Maps each row to the id of its item in two reads (D09): a row with a slug matches that slug only
 * (canonical, then the menu's legacy slug); a row without a slug matches its SKU. No match = a new item.
 */
export const matchImportRows = async (
    db: Reader,
    rows: readonly ImportRowKey[],
    source: ItemMenuSource,
): Promise<(row: ImportRowKey) => string | undefined> => {
    const slugs = rows.flatMap((row) => (row.slug ? [row.slug] : []));
    const skus = [...new Set(rows.flatMap((row) => (row.slug ? [] : [row.sku])))];
    const bySlug = await resolveItemIds(db, slugs, source);
    const skuRows = skus.length === 0
        ? []
        : await db.$queryRaw<Array<{ id: string; sku: string }>>(Prisma.sql`SELECT id, sku FROM items WHERE sku = ANY(${skus}::text[])`);
    const bySku = new Map(skuRows.map((row) => [row.sku, row.id]));
    return (row) => (row.slug ? bySlug.get(row.slug) : bySku.get(row.sku));
};

/** IM1: SKUs in item_sku_registry (Trash and cleaned items included); a new item cannot take one. */
export const readRegisteredSkus = async (db: Reader, skus: readonly string[]): Promise<Set<string>> => {
    const unique = [...new Set(skus)];
    if (unique.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ sku: string }>>(Prisma.sql`SELECT sku FROM item_sku_registry WHERE sku = ANY(${unique}::text[])`);
    return new Set(rows.map((row) => row.sku));
};

export const IMPORT_ROW_MESSAGE = {
    generalItem: "SKU milik Barang Umum — import FG/RM tidak dapat memakainya (barang tetap tanpa peran)",
    skuTaken: "SKU sudah dipakai barang lain (termasuk barang di Trash atau yang sudah dibersihkan)",
    writeKeys: "Akses ditolak: baris ini mengubah barang dengan peran FG dan RM, butuh izin tulis untuk setiap peran",
    reviveKeys: "Akses ditolak: memulihkan barang dari Trash butuh izin hapus untuk setiap peran barang",
    skuLocked: "SKU tidak dapat diubah setelah barang punya peran FG",
    fractional: "Peran FG tidak dapat ditambahkan: barang masih punya jumlah desimal pada stok, pengeluaran, PO, atau QC yang terbuka",
    existing: "Barang sudah ada — dilewati (mode skip)",
} as const;

/** The shared-field values a row would write (category and unit as ids; is_others undefined keeps the stored value). */
export type ImportSharedValues = { name: string; category_id: number | null; unit_id: number | null; is_others: boolean | undefined };

export type ImportRowDecision =
    | { kind: "create" }
    | { kind: "update"; target: ImportTarget; addRole: boolean; revive: boolean; after: ItemRoleFlags }
    | { kind: "skip"; reason: string }
    | { kind: "error"; reason: string };

/**
 * One row against its matched item (api.md "Permission matrix", import rows):
 * - a general item (no role row ever) is refused (AB18, IM27);
 * - mode skip leaves an existing item untouched;
 * - a row that edits a shared field (name, category, unit, is_others) needs the write key of every role
 *   the item has after the row (IM5, AB6); a row that edits none needs only the menu's key, so adding a
 *   role needs that role's key alone (IM6, "Add a role");
 * - without `shared` the row is treated as editing the shared fields;
 * - reviving a trashed item needs the delete key of every role (restore, IM5, AB10).
 * Without an actor (the preview) only the data checks run.
 */
export const decideImportRow = (
    role: ItemMenuSource,
    target: ImportTarget | undefined,
    mode: "skip" | "update",
    actor?: ItemActor,
    shared?: ImportSharedValues,
): ImportRowDecision => {
    if (!target) return { kind: "create" };
    if (!target.fg_row && !target.rm_row) return { kind: "error", reason: IMPORT_ROW_MESSAGE.generalItem };
    if (mode === "skip") return { kind: "skip", reason: IMPORT_ROW_MESSAGE.existing };
    const addRole = role === "FG" ? !target.fg_role : !target.rm_role;
    const after: ItemRoleFlags = {
        fg_role: target.fg_role || role === "FG",
        rm_role: target.rm_role || role === "RM",
    };
    const editsShared = shared === undefined
        || shared.name !== target.name
        || shared.category_id !== target.category_id
        || shared.unit_id !== target.unit_id
        || (shared.is_others !== undefined && shared.is_others !== target.is_others);
    const needed: ItemRoleFlags = editsShared ? after : { fg_role: role === "FG", rm_role: role === "RM" };
    if (actor && !hasRoleKeys(needed, actor, "write")) return { kind: "error", reason: IMPORT_ROW_MESSAGE.writeKeys };
    if (actor && target.deleted && !hasRoleKeys(after, actor, "delete")) return { kind: "error", reason: IMPORT_ROW_MESSAGE.reviveKeys };
    return { kind: "update", target, addRole, revive: target.deleted, after };
};

/**
 * IM20 after an import (sheet-sync: one resync-all, never a job per row): the FG sheet when a saved row
 * had or has the FG role, the RM sheet when it had or has the RM role. Call it after the chunks commit (J02).
 * Returns the sheets that were queued, for the job warnings.
 */
export const enqueueImportSheetResync = async (
    saved: ReadonlyArray<{ before: ItemRoleFlags; after: ItemRoleFlags }>,
): Promise<Array<"FG" | "RM">> => {
    const queued: Array<"FG" | "RM"> = [];
    const touches = (role: keyof ItemRoleFlags) => saved.some((row) => row.before[role] || row.after[role]);
    const run = async (sheet: "FG" | "RM", enqueue: () => Promise<string>) => {
        const state = await enqueue().catch((error: unknown) => {
            logger.warn(`${sheet} import: gagal enqueue resync-all sheet`, { error: error instanceof Error ? error.message : String(error) });
            return "disabled";
        });
        if (state === "queued") queued.push(sheet);
    };
    if (touches("fg_role")) await run("FG", enqueueFGSheetResyncAll);
    if (touches("rm_role")) await run("RM", enqueueRMSheetResyncAll);
    return queued;
};

/** IM19: the items of the list that have a stored fragrance supplier link, in one read. */
export const readFragranceLinkedItems = async (db: Reader, itemIds: readonly string[]): Promise<Set<string>> => {
    const unique = [...new Set(itemIds)];
    if (unique.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT DISTINCT sm.raw_material_id AS id
        FROM supplier_materials sm JOIN suppliers s ON s.id = sm.supplier_id
        WHERE s.is_fragrance AND sm.raw_material_id = ANY(${unique}::text[])
    `);
    return new Set(rows.map((row) => row.id));
};
