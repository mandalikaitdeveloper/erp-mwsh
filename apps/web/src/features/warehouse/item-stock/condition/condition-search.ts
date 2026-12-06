import { QueryItemStockConditionSchema, type QueryItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

const UNSET_CONDITION_KEYS = Object.fromEntries(Object.keys(QueryItemStockConditionSchema.shape).map((key) => [key, undefined]));

export function validateConditionSearch(raw: Record<string, unknown>): QueryItemStockConditionDTO {
    return { ...UNSET_CONDITION_KEYS, ...parseSearchFieldByField(QueryItemStockConditionSchema, raw, { textKeys: ["search"] }) };
}

// A search, a move, a sort, or a page size change goes back to page 1 (FD04).
const PAGE_RESET_KEYS = ["search", "move", "sortBy", "sortOrder", "take"];

export function applyConditionSearchPatch(prev: QueryItemStockConditionDTO, patch: Partial<QueryItemStockConditionDTO>): QueryItemStockConditionDTO {
    return { ...prev, ...patch, ...(PAGE_RESET_KEYS.some((key) => Object.hasOwn(patch, key)) ? { page: 1 } : {}) };
}
