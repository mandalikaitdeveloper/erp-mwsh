import { QueryItemStockRejectSchema, type QueryItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

export function validateRejectSearch(raw: Record<string, unknown>): QueryItemStockRejectDTO {
    return parseSearchFieldByField(QueryItemStockRejectSchema, raw, { textKeys: ["search"] });
}

export function applyRejectSearchPatch(prev: QueryItemStockRejectDTO, patch: Partial<QueryItemStockRejectDTO>): QueryItemStockRejectDTO {
    return { ...prev, ...patch, ...(Object.hasOwn(patch, "search") ? { page: 1 } : {}) };
}
