import { redisClient } from "../../../../../config/redis.js";

// The Redis state of the S7g sales import besides the preview (docs/modules/warehouse/item-stock/data.md → S7g): the status. The preview
// stays in `outlet-sales-preview.shared.ts`. The prefix is its own: it never meets the S7d keys `item-stock-import:*`.
export const ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX = "item-stock-sales-import:status";

const statusKey = (importId: string): string => `${ITEM_STOCK_SALES_IMPORT_STATUS_PREFIX}:${importId}`;

/** True while a status key exists for the import, in any state (QUEUED, RUNNING, DONE, FAILED). */
export const hasItemStockSalesImportStatus = async (importId: string): Promise<boolean> =>
    (await redisClient.exists(statusKey(importId))) === 1;
