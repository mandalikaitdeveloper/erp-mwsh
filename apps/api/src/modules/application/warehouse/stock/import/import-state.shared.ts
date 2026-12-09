import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ITEM_STOCK_IMPORT_TTL_SECONDS } from "./import-preview.shared.js";
import { ItemStockImportStatusCacheSchema, type ItemStockImportStatusCacheDTO } from "./import.schema.js";

// The Redis state of the item stock import besides the preview: the status and the lock (docs/modules/warehouse/
// item-stock/data.md → Import state). The preview stays in `import-preview.shared.ts`. This file never touches the
// database: the effect of an import lives in the movement rows (J10).
export const ITEM_STOCK_IMPORT_STATUS_PREFIX = "item-stock-import:status";
export const ITEM_STOCK_IMPORT_LOCK_PREFIX = "item-stock-import:lock";
export const ITEM_STOCK_IMPORT_LOCK_TTL_SECONDS = 900;

export const itemStockImportLockKey = (type: "FG" | "RM", warehouseId: string): string =>
    `${ITEM_STOCK_IMPORT_LOCK_PREFIX}:${type}:${warehouseId}`;

// A plain `DEL` could free the key of another import that took it after ours expired (L364). The script deletes the
// key only while it still holds the value this caller wrote.
const DELETE_IF_VALUE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  end
  return 0
`;

/** Compare-and-delete: true when the key held `value` and was deleted. */
export const deleteItemStockImportKeyIfValue = async (key: string, value: string): Promise<boolean> =>
    (await redisClient.eval(DELETE_IF_VALUE_SCRIPT, 1, key, value)) === 1;

export type ItemStockImportLockResult =
    | "TAKEN"      // this call set the lock
    | "CONTINUED"  // the lock already holds this import id (an earlier execute of the same import)
    | "HELD";      // the lock holds another import id (BR45)

/**
 * Takes the lock of one Warehouse and type with `SET NX EX` (BR45). The value is the import id, so a repeat of the same
 * import continues. A lock that expired between the failed `SET` and the read gets one more try.
 */
export const takeItemStockImportLock = async (key: string, importId: string): Promise<ItemStockImportLockResult> => {
    for (let attempt = 0; attempt < 2; attempt++) {
        if ((await redisClient.set(key, importId, "EX", ITEM_STOCK_IMPORT_LOCK_TTL_SECONDS, "NX")) === "OK") return "TAKEN";
        const holder = await redisClient.get(key);
        if (holder === importId) return "CONTINUED";
        if (holder !== null) return "HELD";
    }
    return "HELD";
};

// Compare-and-expire: only the holder renews the lock. A lock that expired and went to another import stays theirs.
const EXPIRE_IF_VALUE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("expire", KEYS[1], ARGV[2])
  end
  return 0
`;

/** Renews the lock for another full TTL while it still holds `importId`. True when it renewed. */
export const renewItemStockImportLock = async (key: string, importId: string): Promise<boolean> =>
    (await redisClient.eval(EXPIRE_IF_VALUE_SCRIPT, 1, key, importId, String(ITEM_STOCK_IMPORT_LOCK_TTL_SECONDS))) === 1;

const statusKey = (importId: string): string => `${ITEM_STOCK_IMPORT_STATUS_PREFIX}:${importId}`;

/** Writes the status of a running import for its owner and sets its TTL again (data.md → Import state). The worker is the only caller. */
export const writeItemStockImportStatus = (importId: string, ownerEmail: string, data: ItemStockImportStatusCacheDTO): Promise<void> =>
    ImportCacheService.save(ITEM_STOCK_IMPORT_STATUS_PREFIX, importId, data, ownerEmail, ITEM_STOCK_IMPORT_TTL_SECONDS);

// An envelope that is not JSON, or fails its schema, is a missing status (the issuance precedent). Another owner reads null (S05).
export const readItemStockImportStatus = async (importId: string, ownerEmail: string): Promise<ItemStockImportStatusCacheDTO | null> => {
    let raw: unknown;
    try {
        raw = await ImportCacheService.get<unknown>(ITEM_STOCK_IMPORT_STATUS_PREFIX, importId, ownerEmail);
    } catch {
        return null;
    }
    const parsed = ItemStockImportStatusCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

/**
 * Creates the status with `SET NX` (S11): a lost `NX` means another execute of the same import won. The result holds the
 * exact text this call wrote, so a failed add can free it by compare-and-delete.
 */
export const createItemStockImportStatus = async (
    importId: string,
    ownerEmail: string,
    data: ItemStockImportStatusCacheDTO,
): Promise<{ created: true; written: string } | { created: false }> => {
    const written = JSON.stringify({ owner: ownerEmail, data });
    const result = await redisClient.set(statusKey(importId), written, "EX", ITEM_STOCK_IMPORT_TTL_SECONDS, "NX");
    return result === "OK" ? { created: true, written } : { created: false };
};

/** True while a status key exists for the import, in any state (QUEUED, RUNNING, DONE, FAILED). */
export const hasItemStockImportStatus = async (importId: string): Promise<boolean> =>
    (await redisClient.exists(statusKey(importId))) === 1;

export const deleteItemStockImportStatusIfWritten = (importId: string, written: string): Promise<boolean> =>
    deleteItemStockImportKeyIfValue(statusKey(importId), written);
