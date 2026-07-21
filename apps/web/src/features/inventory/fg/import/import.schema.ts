import type { RequestFGImportDTO } from "@erp/shared/inventory/fg/import/import.schema";

export type { RequestFGImportDTO };

export type ImportMode = "skip" | "update";

// CSV header SSOT — mirrors FG_IMPORT_HEADERS order in the BE import schema.
// Column A = SLUG (identity, round-trips from FG export). Display-only STATUS /
// UPDATED BY columns are ignored by the importer and not listed here.
export const FG_IMPORT_HEADERS = [
  "SLUG",
  "CODE",
  "SAFETY",
  "NAME",
  "CATEGORY",
  "GENDER",
  "SIZE",
  "UOM",
  "DISTRIBUTION",
  "Z VALUE",
  "LEAD TIME",
] as const;

export type FGImportPreviewRow = {
  code: string;
  name: string;
  gender: "UNISEX" | "MEN" | "WOMEN";
  size: number;
  category: string | null;
  uom: string | null;
  distribution_percentage: number;
  safety_percentage: number;
  z_value: number | null;
  lead_time: number | null;
  slug: string | null; // identity round-trip — from export, do not edit manually
  errors: string[]; // Zod failures — row skipped by the worker if non-empty
  warnings: string[]; // non-fatal (create/update/CODE change/restore) — row still processed
};

export type ResponseFGImport = {
  import_id: string;
  total: number;
  valid: number;
  invalid: number;
};

export type ResponseFGImportPreview = ResponseFGImport & {
  rows: FGImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueFGImport = {
  import_id: string;
  jobId: string;
  state: "queued";
};

export type ImportJobState =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "delayed"
  | "waiting-children"
  | "prioritized"
  | "unknown";

export type FGImportJobResult = {
  import_id: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  restored: number;
  warnings: string[];
};

export type ResponseFGImportStatus = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: FGImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};
