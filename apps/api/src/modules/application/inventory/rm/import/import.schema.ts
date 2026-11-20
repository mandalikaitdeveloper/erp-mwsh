export * from "@erp/shared/inventory/rm/import/import.schema";
import { RM_IMPORT_HEADERS } from "@erp/shared/inventory/rm/import/import.schema";

// ── Export constants (BE-internal) ──────────────────────────────────────────────
export const RM_EXPORT_DISPLAY_HEADERS = {
  currency: "CURRENCY",
  priceIdr: "PRICE IDR",
  updatedBy: "UPDATED BY",
} as const;

export const RM_EXPORT_ALL_HEADERS = {
  ...RM_IMPORT_HEADERS,
  ...RM_EXPORT_DISPLAY_HEADERS,
} as const;

export const RM_EXPORT_COLUMN_KEYS = Object.keys(RM_EXPORT_ALL_HEADERS) as Array<keyof typeof RM_EXPORT_ALL_HEADERS>;

