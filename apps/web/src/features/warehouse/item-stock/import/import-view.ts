import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

/** The text of the import rate limit (429). The limiter answers in English, so the web maps it (ui.md → Messages). */
export const IMPORT_RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";

const UPLOAD_FAILED_MESSAGE = "File gagal diunggah. Coba lagi.";
const FILE_INVALID_MESSAGE =
  'File CSV tidak valid. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". '
  + "Atau simpan file dengan pemisah titik koma.";

/** The template file name, fixed per item type (api.md → template). */
export const itemStockImportTemplateFileName = (type: "fg" | "rm"): string => `template-saldo-awal-${type}.csv`;

/** The share of processed rows in percent, rounded. An empty file shows 0. */
export function importProgressPercent(processed: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((processed / total) * 100);
}

/** The result sentence of step 4. The three counts cover every data row (AC65). */
export function importResultMessage(status: ResponseItemStockImportStatusDTO): string {
  return `Saldo awal selesai. ${status.posted} diposting, ${status.skipped} dilewati, ${status.failed} gagal.`;
}

/**
 * The text of the Alert in step 1 for a refused upload (not the 429 toast). A 4xx keeps the server text: it names
 * the cause and the fix (header, delimiter, size). A 5xx or an unknown error shows a fixed text (DS-W03, FS06).
 */
export function importUploadErrorMessage(error: unknown): string {
  if (!(error instanceof ApiClientError) || error.status >= 500) return UPLOAD_FAILED_MESSAGE;
  if (error.status === 413) return "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris.";
  if (apiErrorCode(error) === "IMPORT_FILE_INVALID") return FILE_INVALID_MESSAGE;
  return error.message;
}
