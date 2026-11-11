import { SupplierCurrency } from "@erp/shared";
import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import type { RequestSupplierMaterialDTO, ResponseSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";

export type { QueryRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// ── FE-only enum helpers (not in shared) ──────────────────────────
export const SUPPLIER_CURRENCY_VALUES = SupplierCurrency;

// ── Supplier link currency (BR10, BR11) ───────────────────────────
// `currency` is optional in the response until the contract tightens (plan N6, T15);
// every reader of the link currency goes through this one helper.
export function supplierLinkCurrency(
    link: Pick<ResponseSupplierMaterialDTO, "supplier_currency"> & { currency?: SupplierCurrencyDTO },
): SupplierCurrencyDTO {
    return link.currency ?? link.supplier_currency;
}

// Loads a stored link into the RM form: the row opens with its own currency (BR11).
export function toRMSupplierFormRow(link: ResponseSupplierMaterialDTO): RequestSupplierMaterialDTO {
    return {
        supplier_slug: link.supplier_slug,
        currency: supplierLinkCurrency(link),
        unit_price: link.unit_price,
        min_buy: link.min_buy ?? null,
        lead_time: link.lead_time ?? null,
        is_preferred: link.is_preferred,
    };
}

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
