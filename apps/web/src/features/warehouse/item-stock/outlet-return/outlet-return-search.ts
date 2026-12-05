import { QueryItemStockOutletReturnSchema, type QueryItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

const UNSET_OUTLET_RETURN_KEYS = Object.fromEntries(Object.keys(QueryItemStockOutletReturnSchema.shape).map((key) => [key, undefined]));

export function validateOutletReturnSearch(raw: Record<string, unknown>): QueryItemStockOutletReturnDTO {
    return { ...UNSET_OUTLET_RETURN_KEYS, ...parseSearchFieldByField(QueryItemStockOutletReturnSchema, raw, { textKeys: ["search"] }) };
}

// A search or a page size change goes back to page 1 (FD04).
const PAGE_RESET_KEYS = ["search", "take"];

export function applyOutletReturnSearchPatch(prev: QueryItemStockOutletReturnDTO, patch: Partial<QueryItemStockOutletReturnDTO>): QueryItemStockOutletReturnDTO {
    return { ...prev, ...patch, ...(PAGE_RESET_KEYS.some((key) => Object.hasOwn(patch, key)) ? { page: 1 } : {}) };
}
