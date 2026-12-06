import type {
    ItemStockSalesImportLineKindDTO,
    ItemStockSalesImportStateDTO,
    ItemStockSalesImportStatusDTO,
} from "@erp/shared/enums";
import type { ResponseItemStockSalesImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";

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
