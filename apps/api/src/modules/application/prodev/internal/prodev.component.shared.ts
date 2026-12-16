import { Prisma } from "@prisma/client";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";

/**
 * The component items that the item RM Recommendation plans (S9a ID5): an RM item, or an FG item with "Rencanakan
 * Pembelian", and not an excluded SKU. The Prodev Recommendation list, the corrections, and the Work Orders share it, so a row
 * that the list shows is a row that the writers accept. The SQL alias of the items table is `i`.
 */
export const PLANNED_COMPONENT_SQL = Prisma.sql`(i.type = 'RM' OR i.plan_purchase = TRUE) AND i.sku NOT IN (${Prisma.join([...EXCLUDED_FORECAST_SKUS])})`;
