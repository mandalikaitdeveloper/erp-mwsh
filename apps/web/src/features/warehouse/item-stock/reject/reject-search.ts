import { QueryItemStockRejectSchema, type QueryItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

const UNSET_REJECT_KEYS = Object.fromEntries(Object.keys(QueryItemStockRejectSchema.shape).map((key) => [key, undefined]));

export function validateRejectSearch(raw: Record<string, unknown>): QueryItemStockRejectDTO {
    return { ...UNSET_REJECT_KEYS, ...parseSearchFieldByField(QueryItemStockRejectSchema, raw, { textKeys: ["search"] }) };
}

export function applyRejectSearchPatch(prev: QueryItemStockRejectDTO, patch: Partial<QueryItemStockRejectDTO>): QueryItemStockRejectDTO {
    return { ...prev, ...patch, ...(["search", "sortBy", "sortOrder", "take"].some((key) => Object.hasOwn(patch, key)) ? { page: 1 } : {}) };
}
