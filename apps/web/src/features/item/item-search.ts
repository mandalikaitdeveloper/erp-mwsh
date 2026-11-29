import { QueryFgItemSchema } from "@erp/shared/item/item.schema";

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
  // Text fields that may hold digits only: a number-like value comes back as a number from the URL.
  const asText = (value: unknown) => (typeof value === "number" ? String(value) : value);
  return {
    ...UNSET_FILTERS,
    ...parseFieldByField({ ...raw, search: asText(raw.search), supplier_slug: asText(raw.supplier_slug) }),
  };
}

// QueryFgItemSchema holds every list filter. The RM list leaves the FG-only fields out of its request (item-list-state).
// A field that fails is removed, and the schema then applies its default to that field.
function parseFieldByField(raw: Record<string, unknown>) {
  const known = Object.keys(QueryFgItemSchema.shape);
  let candidate = Object.fromEntries(Object.entries(raw).filter(([key]) => known.includes(key)));
  for (;;) {
    const parsed = QueryFgItemSchema.safeParse(candidate);
    if (parsed.success) return parsed.data;
    const invalid = parsed.error.issues.flatMap((issue) => {
      const key = issue.path[0];
      return typeof key === "string" && key in candidate ? [key] : [];
    });
    if (invalid.length === 0) return QueryFgItemSchema.parse({});
    candidate = Object.fromEntries(Object.entries(candidate).filter(([key]) => !invalid.includes(key)));
  }
}

export type ItemListSearch = ReturnType<typeof validateItemListSearch>;
