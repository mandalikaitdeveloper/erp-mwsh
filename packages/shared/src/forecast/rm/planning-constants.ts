// SKU rules of RM Recommendation on items (S3b-1). One named place for both lists.

/** Default z value (service level) of the RM safety stock. Moved from `inventory/rm/rm.schema.ts` (S12b T6). */
export const DEFAULT_RM_Z_VALUE = 1.65;

/**
 * Kertas Tester (TESTER) SKU prefixes (BR11). An FG item with the prefix `KT` and "Rencanakan Pembelian",
 * and an RM item with the prefix `KA-`, plan as TESTER. TESTER wins over the supplier group.
 */
export const KERTAS_TESTER_SKU_PREFIXES = { FG: "KT", RM: "KA-" } as const;

/** SKUs that the RM Recommendation never plans (BR17). The check compares the item SKU. */
export const EXCLUDED_FORECAST_SKUS = ["FO-ALK"] as const;
