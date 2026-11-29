import type { QueryFgItemDTO } from "@erp/shared/item/item.schema";

/**
 * The search params of an item list request. The FG query type holds every list filter (FT02, no local wire shape).
 * The RM query type is assignable to it, because the FG-only fields are optional. The shared `is_others` and
 * `plan_purchase` input types are `unknown` (`zQueryBool` preprocess), so only a boolean value is kept here.
 * `apiFetch` takes primitives only.
 */
export function toItemSearchParams(params: QueryFgItemDTO) {
  const { is_others: isOthers, plan_purchase: planPurchase, ...rest } = params;
  return {
    ...rest,
    ...(typeof isOthers === "boolean" ? { is_others: isOthers } : {}),
    ...(typeof planPurchase === "boolean" ? { plan_purchase: planPurchase } : {}),
  };
}
