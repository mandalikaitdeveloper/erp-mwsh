export * from "@erp/shared/inventory/fg/import/import.schema";
import { FG_IMPORT_HEADERS } from "@erp/shared/inventory/fg/import/import.schema";

// ── Export constants (BE-internal) ──────────────────────────────────────────────
export const EXPORT_DISPLAY_HEADERS = {
  status: "STATUS",
  updatedBy: "UPDATED BY",
} as const;

export const EXPORT_ALL_HEADERS = {
  ...FG_IMPORT_HEADERS,
  ...EXPORT_DISPLAY_HEADERS,
} as const;

export const EXPORT_COLUMN_KEYS = Object.keys(EXPORT_ALL_HEADERS) as Array<keyof typeof EXPORT_ALL_HEADERS>;
