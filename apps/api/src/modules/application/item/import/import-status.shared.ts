import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import type { ItemTypeValue } from "../shared/item.shared.js";
import type { ItemImportMode, ItemImportStatusDTO } from "./import.schema.js";

// Redis keys of one import. The preview and the status stay one hour (flow.md → Import).
export const ITEM_IMPORT_PREVIEW_PREFIX = "item-import:preview";
export const ITEM_IMPORT_STATUS_PREFIX = "item-import:status";
export const ITEM_IMPORT_TTL_SECONDS = 3_600;
export const itemImportLockKey = (importId: string): string => `item-import:${importId}`;

// The status holds the type of its import, so a route of the other type answers 404.
// It also holds the mode of the first execute: the mode binds to the import (BR23, S11).
export type StoredItemImportStatus = { type: ItemTypeValue; mode: ItemImportMode; status: ItemImportStatusDTO };

export const readItemImportStatus = (importId: string, ownerEmail: string): Promise<StoredItemImportStatus | null> =>
    ImportCacheService.get<StoredItemImportStatus>(ITEM_IMPORT_STATUS_PREFIX, importId, ownerEmail);

export const writeItemImportStatus = (importId: string, ownerEmail: string, stored: StoredItemImportStatus): Promise<void> =>
    ImportCacheService.save(ITEM_IMPORT_STATUS_PREFIX, importId, stored, ownerEmail, ITEM_IMPORT_TTL_SECONDS);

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
