import { z } from "zod";
import { SupplierSource } from "@erp/shared";

export type { QueryRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// ── FE-only enum helpers (not in shared) ──────────────────────────
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;
export const SupplierCurrencySchema = z.enum(SUPPLIER_CURRENCY_VALUES);
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencySchema>;

export const SupplierSourceSchema = z.enum(SupplierSource);
export type SupplierSourceDTO = z.infer<typeof SupplierSourceSchema>;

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
