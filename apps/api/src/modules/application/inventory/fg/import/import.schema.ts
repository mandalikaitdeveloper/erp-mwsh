export * from "@erp/shared/inventory/fg/import/import.schema";
import { FG_IMPORT_HEADERS } from "@erp/shared/inventory/fg/import/import.schema";

// ── Sanitizers (BE-internal) ───────────────────────────────────────────────────
const sanitizeString = (val: unknown): unknown => {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed === "" ? undefined : trimmed;
};

const sanitizeNumber = (val: unknown): unknown => {
  if (val === null || val === undefined || val === "") return undefined;
  if (typeof val === "string") {
    const cleaned = val.replace(/[%,\s]/g, "");
    if (cleaned === "") return undefined;
    const num = Number(cleaned);
    return isNaN(num) ? undefined : num;
  }
  return val;
};

const normalizeGender = (val: unknown): unknown => {
  if (typeof val !== "string") return "UNISEX";
  const v = val.toLowerCase().trim();
  if (["women", "woman", "wanita"].includes(v)) return "WOMEN";
  if (["men", "man", "pria"].includes(v)) return "MEN";
  return "UNISEX";
};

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
