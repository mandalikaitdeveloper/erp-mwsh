import type {
    ItemStockSalesImportLineKindDTO,
    ItemStockSalesImportStateDTO,
    ItemStockSalesImportStatusDTO,
} from "@erp/shared/enums";
import type { ResponseItemStockSalesImportPreviewRowDTO } from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import { OUTLET_SALES_INTEGRATION_MANAGED } from "./outlet-sales-wizard";

/** The status of a posted import (ui.md S7g: "Diposting", "Dibatalkan"). */
export const OUTLET_SALES_STATUS_LABEL: Record<ItemStockSalesImportStatusDTO, string> = {
    POSTED: "Diposting",
    CANCELLED: "Dibatalkan",
};

/** The kind of a row: a positive QTY is a sale, a negative QTY is a customer return (BR90). */
export const OUTLET_SALES_KIND_LABEL: Record<ItemStockSalesImportLineKindDTO, string> = {
    SALE: "Penjualan",
    CUSTOMER_RETURN: "Retur Pelanggan",
};

/** The state of the import job (step 3). */
export const OUTLET_SALES_STATE_LABEL: Record<ItemStockSalesImportStateDTO, string> = {
    QUEUED: "Menunggu",
    RUNNING: "Berjalan",
    DONE: "Selesai",
    FAILED: "Gagal",
};

/** The result of a row in the preview table (step 2). */
export const OUTLET_SALES_PREVIEW_RESULT_LABEL: Record<ResponseItemStockSalesImportPreviewRowDTO["result"], string> = {
    VALID: "Valid",
    SKIPPED: "Dilewati",
    ERROR: "Error",
};

export const OUTLET_SALES_TEMPLATE_FILE_NAME = "template-impor-penjualan-outlet.csv";
export const OUTLET_SALES_TEMPLATE_FAILED_MESSAGE = "Template gagal diunduh. Coba lagi.";

/** The pill classes of the status of an import (DS-C08: success for posted, destructive for cancelled). */
export const OUTLET_SALES_STATUS_CLASSES: Record<ItemStockSalesImportStatusDTO, string> = {
    POSTED: "border-success/30 bg-success/10 text-success",
    CANCELLED: "border-destructive/30 bg-destructive/10 text-destructive",
};

// ─── Cancel (BR93; ui.md S7g, Messages) ───────────────────────────────────
export const OUTLET_SALES_CANCEL_SAVED = "Impor dibatalkan";
export const OUTLET_SALES_CANCEL_EXPLANATION =
    "Semua stok dari impor ini dikembalikan: Good outlet bertambah sebesar penjualan, Penyimpanan Return berkurang sebesar retur pelanggan.";
export const OUTLET_SALES_CANCEL_FAILED = "Impor belum dibatalkan. Coba lagi.";
// The code of the error body picks the text. A code with no entry (STOCK_INSUFFICIENT) is built from the error details (`outletSalesCancelRefusalText`); the server message is the fallback.
export const OUTLET_SALES_CANCEL_MESSAGES: Record<string, string> = {
    STALE_VERSION: "Impor berubah. Muat ulang.",
    SALES_IMPORT_CANCELLED: "Impor ini sudah dibatalkan. Muat ulang.",
    STOCK_LOCATION_INTEGRATION_MANAGED: OUTLET_SALES_INTEGRATION_MANAGED,
};
