import { QueryFgItemSchema } from "@erp/shared/item/item.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

// Every list filter key, set to undefined. A parent route without validateSearch merges its raw search
// into the child result, so an invalid key must be present here to override the raw value (A16).
const UNSET_FILTERS = Object.fromEntries(
  Object.keys(QueryFgItemSchema.shape).map((key) => [key, undefined]),
) as Partial<Record<keyof typeof QueryFgItemSchema.shape, undefined>>;

/**
 * The `validateSearch` of the item list routes. The router passes URL values as parsed JSON,
 * so a number-like search text (`123`) arrives as a number; it is read back as text here.
 * Each field falls back to its default when its value is invalid (BR27, AC29). Unknown keys are dropped.
 * An invalid or missing filter is undefined, never the raw value (A16).
 */
export function validateItemListSearch(raw: Record<string, unknown>) {
  // QueryFgItemSchema holds every list filter. The RM list leaves the FG-only fields out of its request (item-list-state).
  return {
    ...UNSET_FILTERS,
    ...parseSearchFieldByField(QueryFgItemSchema, raw, { textKeys: ["search", "supplier_slug"] }),
  };
}

export type ItemListSearch = ReturnType<typeof validateItemListSearch>;
