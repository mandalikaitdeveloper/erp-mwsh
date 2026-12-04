import type {
  ResponseItemStockImportPreviewRowDTO,
  ResponseItemStockImportStatusDTO,
  ResponseItemStockImportStatusRowDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";

type State = ResponseItemStockImportStatusDTO["state"];
type PreviewResult = ResponseItemStockImportPreviewRowDTO["result"];
type StatusRowResult = ResponseItemStockImportStatusRowDTO["result"];

/** The state of the import job (step 3). */
export const ITEM_STOCK_IMPORT_STATE_LABEL: Record<State, string> = {
  QUEUED: "Menunggu",
  RUNNING: "Berjalan",
  DONE: "Selesai",
  FAILED: "Gagal",
};

/** The result of a row in the preview table (step 2). */
export const ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL: Record<PreviewResult, string> = {
  VALID: "Valid",
  SKIPPED: "Dilewati",
  ERROR: "Error",
};

/** The result of a row that did not post, in the list of step 4. */
export const ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL: Record<StatusRowResult, string> = {
  SKIPPED: "Dilewati",
  FAILED: "Gagal",
};
