export * from "@erp/shared/suppliers/import/import.schema";
import { SUPPLIER_IMPORT_HEADERS } from "@erp/shared/suppliers/import/import.schema";

// ── Sanitizer (BE-internal) ────────────────────────────────────────────────────
const sanitizeString = (val: unknown): unknown => {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  return val;
};

// ── Export constants (BE-internal) ─────────────────────────────────────────────
export const SUPPLIER_EXPORT_DISPLAY_HEADERS = {
  updated_by: "UPDATED BY",
  created_at: "CREATED AT",
  updated_at: "UPDATED AT",
} as const;

export const SUPPLIER_EXPORT_ALL_HEADERS = {
  ...SUPPLIER_IMPORT_HEADERS,
  ...SUPPLIER_EXPORT_DISPLAY_HEADERS,
} as const;

export const SUPPLIER_EXPORT_COLUMN_KEYS = Object.keys(
  SUPPLIER_EXPORT_ALL_HEADERS,
) as Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>;

export const SUPPLIER_EXPORT_MAX_ROWS = 50_000;
