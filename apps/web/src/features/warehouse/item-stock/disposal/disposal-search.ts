import { QueryItemStockDisposalSchema, type QueryItemStockDisposalDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

const UNSET_DISPOSAL_KEYS = Object.fromEntries(Object.keys(QueryItemStockDisposalSchema.shape).map((key) => [key, undefined]));

export function validateDisposalSearch(raw: Record<string, unknown>): QueryItemStockDisposalDTO {
    return { ...UNSET_DISPOSAL_KEYS, ...parseSearchFieldByField(QueryItemStockDisposalSchema, raw, { textKeys: ["search"] }) };
}

// A search, a status, or a page size change goes back to page 1 (FD04).
const PAGE_RESET_KEYS = ["search", "status", "take"];

export function applyDisposalSearchPatch(prev: QueryItemStockDisposalDTO, patch: Partial<QueryItemStockDisposalDTO>): QueryItemStockDisposalDTO {
    return { ...prev, ...patch, ...(PAGE_RESET_KEYS.some((key) => Object.hasOwn(patch, key)) ? { page: 1 } : {}) };
}
