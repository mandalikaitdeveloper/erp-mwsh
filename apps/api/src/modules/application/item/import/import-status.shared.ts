import { z } from "zod";
import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import type { ItemTypeValue } from "../shared/item.shared.js";
import { noSupplierAccess, type SupplierReadAccess } from "../shared/item-supplier.shared.js";
import { ItemImportCacheSchema, type ItemImportCache, type ItemImportMode, type ItemImportStatusDTO } from "./import.schema.js";

// Redis keys of one import. The preview and the status stay one hour (flow.md → Import).
export const ITEM_IMPORT_PREVIEW_PREFIX = "item-import:preview";
export const ITEM_IMPORT_STATUS_PREFIX = "item-import:status";
export const ITEM_IMPORT_TTL_SECONDS = 3_600;
export const itemImportLockKey = (importId: string): string => `item-import:${importId}`;

// The status holds the type of its import, so a route of the other type answers 404.
// It also holds the mode of the first execute: the mode binds to the import (BR23, S11).
// N8: it holds the supplier read access of the first execute (BR8). The worker checks BR8 with it, and a repeat
// execute keeps it. The job payload does not carry it (J04).
export type StoredItemImportStatus = {
    type: ItemTypeValue;
    mode: ItemImportMode;
    status: ItemImportStatusDTO;
    supplier_access: SupplierReadAccess;
};
// The worker writes the status without the access; the write keeps the stored access (N8).
export type ItemImportStatusWrite = Omit<StoredItemImportStatus, "supplier_access"> & { supplier_access?: SupplierReadAccess };

// I2: the preview cache is parsed with its schema on every read. A value that fails the schema reads as
// an expired session, never as an unchecked cast. `ItemImportCacheSchema` holds the parsed `record` of each
// row, which the shared response schema leaves out.
export const readItemImportPreview = async (importId: string, ownerEmail: string): Promise<ItemImportCache | null> => {
    const raw = await ImportCacheService.get<unknown>(ITEM_IMPORT_PREVIEW_PREFIX, importId, ownerEmail);
    if (raw === null) return null;
    const parsed = ItemImportCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

// L5: the stored access is parsed like the preview. A value that fails the schema reads as no access (fail closed).
const StoredSupplierAccessSchema = z.object({ general: z.boolean(), fragrance: z.boolean() });

export const readItemImportStatus = async (importId: string, ownerEmail: string): Promise<StoredItemImportStatus | null> => {
    const stored = await ImportCacheService.get<StoredItemImportStatus>(ITEM_IMPORT_STATUS_PREFIX, importId, ownerEmail);
    if (!stored) return null;
    const access = StoredSupplierAccessSchema.safeParse(stored.supplier_access);
    return { ...stored, supplier_access: access.success ? access.data : noSupplierAccess };
};

export const writeItemImportStatus = async (
    importId: string,
    ownerEmail: string,
    stored: ItemImportStatusWrite,
): Promise<void> => {
    const access = stored.supplier_access
        ?? (await readItemImportStatus(importId, ownerEmail))?.supplier_access
        ?? noSupplierAccess;
    await ImportCacheService.save(ITEM_IMPORT_STATUS_PREFIX, importId, { ...stored, supplier_access: access }, ownerEmail, ITEM_IMPORT_TTL_SECONDS);
};

// `SET NX`: the first execute of an import creates the status, every repeat finds it (AB5, S11).
// The value has the envelope of `ImportCacheService`, so `readItemImportStatus` reads it.
export const createItemImportStatus = async (
    importId: string,
    ownerEmail: string,
    stored: StoredItemImportStatus,
): Promise<boolean> =>
    (await redisClient.set(
        `${ITEM_IMPORT_STATUS_PREFIX}:${importId}`,
        JSON.stringify({ owner: ownerEmail, data: stored }),
        "EX",
        ITEM_IMPORT_TTL_SECONDS,
        "NX",
    )) === "OK";

export const removeItemImportStatus = (importId: string): Promise<void> =>
    ImportCacheService.remove(ITEM_IMPORT_STATUS_PREFIX, importId);
