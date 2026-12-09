import { Prisma } from "@prisma/client";
import { redisClient } from "../../../../../config/redis.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ItemStockImportPreviewCacheSchema, type ItemStockImportPreviewCacheDTO } from "./import.schema.js";

// The stored preview of the item stock import (docs/modules/warehouse/item-stock/data.md → Import state). The preview
// stays in Redis for one hour with its owner. It holds no month and no date (BR44, A21).
export const ITEM_STOCK_IMPORT_PREVIEW_PREFIX = "item-stock-import:preview";
export const ITEM_STOCK_IMPORT_TTL_SECONDS = 3_600;

export type ItemStockImportFingerprintEntry = {
    item_id: string | null;
    qty: number | null;
    result: "VALID" | "SKIPPED" | "ERROR";
};

// A plain code-point comparison, never a database collation (flow.md → Request hash).
const byCodePoint = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * The content fingerprint of a preview: the SHA-256 hex of the JSON array of the tuples `[item_id, qty text]` of
 * every VALID row, sorted by item id. The qty text is `qty.toFixed(2)` for both item types. A tuple is a JSON array,
 * never a text with a delimiter, so no value can imitate another (L267). The worker rebuilds it at each attempt.
 */
export const buildItemStockImportFingerprint = (entries: readonly ItemStockImportFingerprintEntry[]): string => {
    const tuples = entries
        .filter((entry): entry is { item_id: string; qty: number; result: "VALID" } =>
            entry.result === "VALID" && entry.item_id !== null && entry.qty !== null)
        .map((entry): [string, string] => [entry.item_id, new Prisma.Decimal(entry.qty).toFixed(2)])
        .sort((left, right) => byCodePoint(left[0], right[0]));
    return hashRequest(tuples);
};

// Any client that runs a raw read: the module client (the preview) or a transaction client (the worker chunk).
type RawReader = Pick<Prisma.TransactionClient, "$queryRaw">;

/**
 * BR43: the items with a balance row, or any movement, at this Warehouse in any condition have stock. One query (D09).
 * The preview asks it without a lock. The worker asks it again under the Warehouse and item locks.
 */
export const findItemIdsWithStock = async (client: RawReader, warehouseId: string, itemIds: string[]): Promise<Set<string>> => {
    if (itemIds.length === 0) return new Set();
    const rows = await client.$queryRaw<Array<{ item_id: string }>>`
        SELECT item_id FROM item_stock_balances WHERE warehouse_id = ${warehouseId} AND item_id = ANY(${itemIds}::text[])
        UNION
        SELECT item_id FROM item_stock_movements WHERE warehouse_id = ${warehouseId} AND item_id = ANY(${itemIds}::text[])`;
    return new Set(rows.map((row) => row.item_id));
};

// The pointer to the latest preview of one owner and item type, next to the preview with the same TTL (S22).
export const ITEM_STOCK_IMPORT_LATEST_PREFIX = "item-stock-import:latest";
export const itemStockImportLatestKey = (type: "FG" | "RM", ownerEmail: string): string =>
    `${ITEM_STOCK_IMPORT_LATEST_PREFIX}:${type}:${ownerEmail}`;

/**
 * Stores the preview and moves the pointer of its owner and type to it. It returns the import id of the preview that the
 * pointer held before, or null. The caller decides whether that older preview may go (S22: one live preview per owner and type).
 */
export const saveItemStockImportPreview = async (cache: ItemStockImportPreviewCacheDTO, ownerEmail: string): Promise<string | null> => {
    await ImportCacheService.save(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, cache.import_id, cache, ownerEmail, ITEM_STOCK_IMPORT_TTL_SECONDS);
    // One atomic command: `SET ... GET` swaps the pointer and returns the old value.
    const previous = await redisClient.set(itemStockImportLatestKey(cache.type, ownerEmail), cache.import_id, "EX", ITEM_STOCK_IMPORT_TTL_SECONDS, "GET");
    return previous !== null && previous !== cache.import_id ? previous : null;
};

export const removeItemStockImportPreview = (importId: string): Promise<void> =>
    ImportCacheService.remove(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, importId);

// A value that is not JSON, or fails its schema, reads as a missing preview, never as an unchecked cast (E05).
// Another owner reads null (S05).
export const readItemStockImportPreview = async (importId: string, ownerEmail: string): Promise<ItemStockImportPreviewCacheDTO | null> => {
    let raw: unknown;
    try {
        raw = await ImportCacheService.get<unknown>(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, importId, ownerEmail);
    } catch {
        return null;
    }
    if (raw === null) return null;
    const parsed = ItemStockImportPreviewCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};
