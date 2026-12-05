import { ITEM_STOCK_CONDITION_ATTACHMENT_MAX_BYTES, ITEM_STOCK_CONDITION_ATTACHMENT_MIME_TYPES } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";

/** The attachment rules of the item stock documents: condition moves, outlet return receipts, and disposals share them. */
export const ITEM_STOCK_FILE_ACCEPT = ITEM_STOCK_CONDITION_ATTACHMENT_MIME_TYPES.join(",");
export function validateItemStockFile(file: File): string | null {
    if (file.size === 0) return "File kosong.";
    if (file.size > ITEM_STOCK_CONDITION_ATTACHMENT_MAX_BYTES) return "File terlalu besar. Maksimal 50 MB.";
    if (!(ITEM_STOCK_CONDITION_ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)) return "File harus PDF, JPEG, PNG, atau WebP.";
    return null;
}
