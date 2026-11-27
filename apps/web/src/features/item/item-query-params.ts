import type { QueryItemDTO } from "@erp/shared/item/item.schema";

/**
 * The search params of an item list request. The shared `is_others` input type is `unknown`
 * (`zQueryBool` preprocess), so only a boolean value is kept here. `apiFetch` takes primitives only.
 */
export function toItemSearchParams(params: QueryItemDTO) {
  const { is_others: isOthers, ...rest } = params;
  return typeof isOthers === "boolean" ? { ...rest, is_others: isOthers } : rest;
}
