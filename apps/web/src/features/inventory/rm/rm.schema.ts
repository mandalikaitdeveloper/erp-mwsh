import { z } from "zod";
import { SupplierSource } from "@erp/shared";

// ── Manual DTO for QueryRMSchema ──────────────────────────────────
// Shared schema uses z.coerce → z.input produces `unknown` in Zod v4.
// Manual type avoids `unknown` leakage into FE consumers that spread/assign.
export type QueryRMDTO = {
    category_slug?: string;
    unit_slug?: string;
    supplier_slug?: string;
    trash?: boolean;
    is_can_forecast?: boolean;
    page?: number;
    take?: number;
    sortBy?: "barcode" | "name" | "updated_at" | "created_at" | "category";
    sortOrder?: "asc" | "desc";
    visibleColumns?: string;
    search?: string;
};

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
