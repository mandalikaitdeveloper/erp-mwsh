import {
  ResponseItemIssuanceImportPreviewSchema,
  ResponseItemIssuanceImportStatusSchema,
} from "@erp/shared/item/issuance/import/import.schema";

export const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

type RowResult = "write" | "unchanged" | "locked" | "error";
export interface PreviewRowSpec {
  source_row: number;
  sku: string;
  channel_code?: string;
  qty?: number | null;
  result: RowResult;
  errors?: string[];
}

/** A preview built through the shared response schema, so the fake matches the wire shape. */
export function previewOf(rows: PreviewRowSpec[], overrides: Record<string, unknown> = {}) {
  const count = (result: RowResult) => rows.filter((row) => row.result === result).length;
  return ResponseItemIssuanceImportPreviewSchema.parse({
    import_id: IMPORT_ID,
    mode: "single",
    year: 2026,
    month: 10,
    channel_code: "SHOPEE",
    channels: [],
    total: rows.length,
    write: count("write"),
    unchanged: count("unchanged"),
    locked: count("locked"),
    invalid: count("error"),
    source_rows: rows.length,
    empty_cells: 0,
    rows: rows.map((row) => ({
      source_row: row.source_row,
      sku: row.sku,
      channel_code: row.channel_code ?? "SHOPEE",
      qty: row.qty === undefined ? 1 : row.qty,
      result: row.result,
      errors: row.errors ?? [],
    })),
    ...overrides,
  });
}

export function statusOf(overrides: Record<string, unknown> = {}) {
  return ResponseItemIssuanceImportStatusSchema.parse({
    import_id: IMPORT_ID,
    state: "running",
    total: 5,
    processed: 3,
    written: 2,
    unchanged: 1,
    skipped_locked: 0,
    failed: 0,
    warnings: [],
    failed_reason: null,
    ...overrides,
  });
}
