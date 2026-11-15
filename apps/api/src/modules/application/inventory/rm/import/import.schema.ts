export * from "@erp/shared/inventory/rm/import/import.schema";
import { z } from "zod";
import { RM_IMPORT_HEADERS, RMImportJobPayloadSchema } from "@erp/shared/inventory/rm/import/import.schema";
import { ImportActorKeysSchema } from "../../shared/item-import.shared.js";

// ── Worker payload (BE-internal, J04): the shared payload plus the actor's role keys at execute ──
export const RMImportWorkerPayloadSchema = RMImportJobPayloadSchema.extend({ actor_keys: ImportActorKeysSchema });
export type RMImportWorkerPayloadDTO = z.input<typeof RMImportWorkerPayloadSchema>;
export type RMImportWorkerPayload = RMImportWorkerPayloadDTO;

// ── Sanitizers (BE-internal) ───────────────────────────────────────────────────
const sanitizeNumber = (val: unknown): unknown => {
  if (val === "" || val === null || val === undefined) return 0;
  if (typeof val === "string") {
    const cleaned = val.replace(/[%,\s]/g, "");
    const n = Number(cleaned);
    return isNaN(n) ? 0 : n;
  }
  return val;
};

const sanitizeString = (val: unknown): unknown => {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  return val;
};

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

export const RM_EXPORT_MAX_ROWS = 50_000;
