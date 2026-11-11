import { SupplierCurrency } from "@erp/shared";
import { RequestRMBulkForecastSchema } from "@erp/shared/inventory/rm/rm.schema";
import { z } from "zod";

export type { QueryRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export const RMBulkOthersFormSchema = RequestRMBulkForecastSchema.extend({
    is_others: z.enum(["KEEP", "ACTIVE", "INACTIVE"], { message: "Pilih nilai Others." }),
});

// ── FE-only enum helpers (not in shared) ──────────────────────────
export const SUPPLIER_CURRENCY_VALUES = SupplierCurrency;

// ── Export column constants (FE-only) ─────────────────────────────
export const RM_EXPORT_COLUMN_KEYS = [
    "slug",
    "barcode",
    "name",
    "category",
    "unit",
    "moq",
    "minStock",
    "leadTime",
    "supplier",
    "price",
    "currency",
    "priceIdr",
    "updatedBy",
] as const;
export type RMExportColumnKey = (typeof RM_EXPORT_COLUMN_KEYS)[number];

export const RM_EXPORT_COLUMN_LABELS: Record<RMExportColumnKey, string> = {
    slug: "SLUG",
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price: "PRICE",
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
};
