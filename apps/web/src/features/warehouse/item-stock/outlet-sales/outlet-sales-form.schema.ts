import { z } from "zod";
import {
    RequestCancelItemStockSalesImportSchema,
    type RequestCancelItemStockSalesImportDTO,
    type RequestPreviewItemStockSalesImportDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { StockBusinessDateSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { OUTLET_SALES_DATE_AFTER_TODAY } from "./outlet-sales-wizard";

/** The business date of today in Asia/Jakarta, `YYYY-MM-DD`: the upper limit of "Tanggal Penjualan" (BR88). */
export const jakartaBusinessDate = (now: Date = new Date()): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

// The date has no default (ui.md S7g, Step 1). The server stays the authority: it refuses a date after today in Asia/Jakarta (STOCK_DATE_INVALID).
export const createOutletSalesPreviewFormSchema = (today: string) =>
    z.object({
        sales_date: z
            .string()
            .min(1, "Tanggal penjualan wajib diisi")
            .pipe(StockBusinessDateSchema)
            .refine((value) => value <= today, OUTLET_SALES_DATE_AFTER_TODAY),
    });
export type OutletSalesPreviewFormValues = z.input<ReturnType<typeof createOutletSalesPreviewFormSchema>>;

// The file is not a form field: "Pilih File" starts the upload with the date of the form.
export const toOutletSalesPreviewRequest = (values: OutletSalesPreviewFormValues): RequestPreviewItemStockSalesImportDTO => ({ sales_date: values.sales_date });

// The form has no key and no version field: the hook owns the key of the dialog (FS10), the page passes the version it loaded.
export const OutletSalesCancelFormSchema = RequestCancelItemStockSalesImportSchema.pick({ reason: true });
export type OutletSalesCancelFormValues = z.input<typeof OutletSalesCancelFormSchema>;

export const toOutletSalesCancelCommand = (values: OutletSalesCancelFormValues, expectedVersion: number): Omit<RequestCancelItemStockSalesImportDTO, "idempotency_key"> => ({
    reason: values.reason,
    expected_version: expectedVersion,
});
