import type { QueryItemDTO } from "@erp/shared/item/item.schema";

type ItemSearchInput = QueryItemDTO & { supplier_slug?: string; plan_purchase?: unknown };

/**
 * The search params of an item list request. The shared `is_others` and `plan_purchase` input types are `unknown`
 * (`zQueryBool` preprocess), so only a boolean value is kept here. `apiFetch` takes primitives only.
 */
export function toItemSearchParams(params: ItemSearchInput) {
  const { is_others: isOthers, plan_purchase: planPurchase, ...rest } = params;
  return {
    ...rest,
    ...(typeof isOthers === "boolean" ? { is_others: isOthers } : {}),
    ...(typeof planPurchase === "boolean" ? { plan_purchase: planPurchase } : {}),
  };
}
