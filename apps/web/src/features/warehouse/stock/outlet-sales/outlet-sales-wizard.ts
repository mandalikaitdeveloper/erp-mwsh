import type { ResponseItemStockSalesImportDTO, ResponseItemStockSalesImportPreviewDTO } from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

// The texts of the wizard "Impor Penjualan Outlet" (ui.md S7g → Messages). The 429 text is the S7d text.
type Counts = ResponseItemStockSalesImportPreviewDTO["counts"];

export const OUTLET_SALES_DATE_AFTER_TODAY = "Tanggal penjualan tidak boleh setelah hari ini";
export const OUTLET_SALES_NO_ROWS_TEXT = "Tidak ada baris untuk diposting: semua jumlah 0.";
export const OUTLET_SALES_PREVIEW_MISSING_TEXT = "Pratinjau tidak ditemukan. Unggah file lagi.";
export const OUTLET_SALES_FORMAT_HELP = "Kolom: OUTLET, SKU, QTY. QTY bilangan bulat; negatif = retur pelanggan; 0 dilewati.";
const UPLOAD_FAILED_MESSAGE = "File gagal diunggah. Coba lagi.";
const EXECUTE_FAILED_MESSAGE = "Impor gagal dijalankan. Coba lagi.";
const GENERIC_FAILED_REASON = "Impor gagal diproses.";

/** The summary line of step 2. The three counts cover every data row of the file. */
export const outletSalesPreviewSummary = (counts: Counts): string => `${counts.valid} baris valid, ${counts.skipped} dilewati (QTY 0), ${counts.error} error`;

/**
 * The Alert above the preview table. An error row (also a shortage, BR91) refuses the file (BR89). A file with no valid row and
 * no error has nothing to post (A43). Either way the primary action stays closed; `null` means the file can run.
 */
export function outletSalesPreviewNotice(counts: Counts): { variant: "destructive" | "warning"; text: string } | null {
    if (counts.error > 0) return { variant: "destructive", text: `File tidak bisa diimpor: perbaiki ${counts.error} baris error lalu unggah lagi.` };
    if (counts.valid === 0) return { variant: "warning", text: OUTLET_SALES_NO_ROWS_TEXT };
    return null;
}

/** The result sentence of step 4. The numbers come from the posted import. */
export const outletSalesResultMessage = (posted: Pick<ResponseItemStockSalesImportDTO, "document_number" | "line_count" | "outlet_count">): string =>
    `Impor ${posted.document_number} diposting: ${posted.line_count} baris, ${posted.outlet_count} outlet.`;

/** The refusal of the post or the cancel at an outlet set on an integration client (BR16). */
export const OUTLET_SALES_INTEGRATION_MANAGED = "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.";

const FAILED_REASON_TEXT: Record<string, string> = {
    STOCK_LOCATION_INTEGRATION_MANAGED: OUTLET_SALES_INTEGRATION_MANAGED,
    STOCK_INSUFFICIENT: "Stok Good outlet tidak cukup untuk baris di bawah.",
    SALES_IMPORT_DUPLICATE: "Outlet di file ini sudah diimpor untuk tanggal yang sama.",
    STOCK_LOCATION_INVALID: "Outlet tidak ditemukan atau sudah ada di Trash.",
    ITEM_INVALID: "SKU tidak ditemukan, bukan item FG, atau sudah ada di Trash.",
};

/** The status carries a code in `failed_reason`. The user reads a fixed text, never the code (E04). A text with spaces is already a sentence. */
export function outletSalesFailedReasonText(reason: string): string {
    return FAILED_REASON_TEXT[reason] ?? (reason.includes(" ") ? reason : GENERIC_FAILED_REASON);
}

/** The Alert text of a refused upload (not the 429 toast). A 4xx keeps the server text: it names the cause and the fix. */
export function outletSalesUploadErrorMessage(error: unknown): string {
    if (!(error instanceof ApiClientError) || error.status >= 500) return UPLOAD_FAILED_MESSAGE;
    if (apiErrorCode(error) === "STOCK_DATE_INVALID") return OUTLET_SALES_DATE_AFTER_TODAY;
    if (error.status === 413) return "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris.";
    return error.message;
}

/** The Alert text of a refused execute (not the 429 toast). The preview check runs again on the server. */
export function outletSalesExecuteErrorMessage(error: unknown): string {
    const code = apiErrorCode(error);
    if (code === "SALES_IMPORT_HAS_ERRORS") return "File tidak bisa diimpor: perbaiki baris error lalu unggah lagi.";
    if (code === "SALES_IMPORT_EMPTY") return OUTLET_SALES_NO_ROWS_TEXT;
    if (error instanceof ApiClientError && error.status === 404) return OUTLET_SALES_PREVIEW_MISSING_TEXT;
    return EXECUTE_FAILED_MESSAGE;
}
