import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ITEM_STOCK_SALES_IMPORT_TTL_SECONDS } from "./outlet-sales-preview.shared.js";
import { ItemStockSalesImportStatusCacheSchema, type ItemStockSalesImportStatusCacheDTO } from "./outlet-sales.schema.js";

// The Redis state of the S7g sales import besides the preview (docs/modules/warehouse/item-stock/data.md → S7g): the status. The preview
// stays in `outlet-sales-preview.shared.ts`. The prefix is its own: it never meets the S7d keys `item-stock-import:*`. This file never touches
// the database: the effect of an import lives in the document and the movements (J10). There is no lock key: the partial unique index
// of the outlet and the sales date is the guard (BR92), and the queue runs one job at a time.
export const ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX = "item-stock-sales-import:status";

const statusKey = (importId: string): string => `${ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX}:${importId}`;

/** True while a status key exists for the import, in any state (QUEUED, RUNNING, DONE, FAILED). */
export const hasItemStockSalesImportStatus = async (importId: string): Promise<boolean> =>
    (await redisClient.exists(statusKey(importId))) === 1;

// A plain `DEL` could free a status that another execute wrote after ours was replaced. The script deletes the key only while it holds the text this caller wrote (L364).
const DELETE_IF_VALUE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  end
  return 0
`;

export const deleteItemStockSalesImportStatusIfWritten = async (importId: string, written: string): Promise<boolean> =>
    (await redisClient.eval(DELETE_IF_VALUE_SCRIPT, 1, statusKey(importId), written)) === 1;

/** Writes the status of an import for its owner and sets its TTL again. The worker is the only caller. */
export const writeItemStockSalesImportStatus = (importId: string, ownerEmail: string, data: ItemStockSalesImportStatusCacheDTO): Promise<void> =>
    ImportCacheService.save(ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX, importId, data, ownerEmail, ITEM_STOCK_SALES_IMPORT_TTL_SECONDS);

// A FAILED write never replaces a DONE status: a second processor of one import (a BullMQ stalled-job restart) or a late `failed` handler
// could otherwise hide a posted import. The script reads and writes in one step, so no write lands between the check and the set.
const WRITE_UNLESS_DONE_SCRIPT = `
  local current = redis.call("get", KEYS[1])
  if current then
    local ok, parsed = pcall(cjson.decode, current)
    if ok and type(parsed) == "table" and type(parsed["data"]) == "table" and parsed["data"]["state"] == "DONE" then
      return 0
    end
  end
  redis.call("setex", KEYS[1], tonumber(ARGV[2]), ARGV[1])
  return 1
`;

/** Writes a status that is not DONE. It keeps a stored DONE and answers false in that case. */
export const writeItemStockSalesImportStatusUnlessDone = async (importId: string, ownerEmail: string, data: ItemStockSalesImportStatusCacheDTO): Promise<boolean> =>
    (await redisClient.eval(WRITE_UNLESS_DONE_SCRIPT, 1, statusKey(importId), JSON.stringify({ owner: ownerEmail, data }), ITEM_STOCK_SALES_IMPORT_TTL_SECONDS)) === 1;

// An envelope that is not JSON, or fails its schema, is a missing status (E05). Another owner reads null (S05).
export const readItemStockSalesImportStatus = async (importId: string, ownerEmail: string): Promise<ItemStockSalesImportStatusCacheDTO | null> => {
    let raw: unknown;
    try {
        raw = await ImportCacheService.get<unknown>(ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX, importId, ownerEmail);
    } catch {
        return null;
    }
    const parsed = ItemStockSalesImportStatusCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

/**
 * Creates the status with `SET NX` (S11): a lost `NX` means another execute of the same import won. The result holds the exact text
 * this call wrote, so a failed add can free it by compare-and-delete.
 */
export const createItemStockSalesImportStatus = async (
    importId: string,
    ownerEmail: string,
    data: ItemStockSalesImportStatusCacheDTO,
): Promise<{ created: true; written: string } | { created: false }> => {
    const written = JSON.stringify({ owner: ownerEmail, data });
    const result = await redisClient.set(statusKey(importId), written, "EX", ITEM_STOCK_SALES_IMPORT_TTL_SECONDS, "NX");
    return result === "OK" ? { created: true, written } : { created: false };
};
