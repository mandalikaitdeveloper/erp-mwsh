import { FORECAST_RECIPES_KEY } from "@/features/forecast/recipe-bom-cache";
import { INVENTORY_RM_KEY } from "@/features/inventory/rm/rm.queries";
import { SUPPLIER_KEY } from "@/features/suppliers/supplier.queries";
import { INVENTORY_FG_KEY } from "../fg.queries";

// The builder writes across four domains, so a successful submit must
// invalidate all four caches — a stale RM list after creating a paired RM is
// the bug this prevents.
export const FG_BUILDER_INVALIDATE_KEYS = [
  [INVENTORY_FG_KEY],
  [INVENTORY_RM_KEY],
  [FORECAST_RECIPES_KEY],
  [SUPPLIER_KEY],
] as const;
