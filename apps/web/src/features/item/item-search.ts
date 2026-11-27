import { QueryItemSchema } from "@erp/shared/item/item.schema";

/**
 * The `validateSearch` of the item list routes. The router passes URL values as parsed JSON,
 * so a number-like search text (`123`) arrives as a number; it is read back as text here.
 */
export function validateItemListSearch(raw: Record<string, unknown>) {
  const search = typeof raw.search === "number" ? String(raw.search) : raw.search;
  return QueryItemSchema.parse({ ...raw, search });
}

export type ItemListSearch = ReturnType<typeof validateItemListSearch>;
