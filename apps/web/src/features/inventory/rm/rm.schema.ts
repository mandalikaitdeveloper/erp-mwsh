import { SupplierCurrency } from "@erp/shared";
import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import {
    MAX_RM_SUPPLIERS,
    RequestRMBulkForecastSchema,
    RequestRMSchema,
    RequestSupplierMaterialSchema,
    type RequestRMDTO,
    type RequestSupplierMaterialDTO,
    type ResponseSupplierMaterialDTO,
} from "@erp/shared/inventory/rm/rm.schema";
import { z } from "zod";

export type { QueryRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export const RMBulkOthersFormSchema = RequestRMBulkForecastSchema.extend({
    is_others: z.enum(["KEEP", "ACTIVE", "INACTIVE"], { message: "Pilih nilai Others." }),
});

// ── FE-only enum helpers (not in shared) ──────────────────────────
export const SUPPLIER_CURRENCY_VALUES = SupplierCurrency;

// react-hook-form calls `setValueAs` with the stored value too (`null` after `reset`), not only with the
// input text. `Number(null)` is 0, so an empty optional number must map both "" and null to null.
export function optionalNumber(value: unknown): number | null {
    return value === "" || value == null ? null : Number(value);
}

// ── Supplier row in a form (BR3, BR11, FF02) ──────────────────────
// A new row has no currency until a supplier is picked, so the form type lets it stay empty.
// The request DTO always carries it: `toRMRequest` and `toSupplierMaterialRequest` refuse a row without it.
export const CURRENCY_REQUIRED_MESSAGE = "Mata uang wajib diisi";

export type SupplierRowFormValues = Omit<RequestSupplierMaterialDTO, "currency"> & {
    currency?: SupplierCurrencyDTO | "";
};

export interface FormIssue {
    path: string;
    message: string;
}

export type FormConversion<T> = { ok: true; body: T } | { ok: false; issues: FormIssue[] };

// The shared row schema is refined, so Zod 4 cannot overwrite `currency` with `.extend()`.
// The shape is reused and the shared "supplier_slug or supplier" refinement is repeated.
const RMSupplierFormRowSchema = z.object({
    ...RequestSupplierMaterialSchema.shape,
    currency: z.union([z.enum(SupplierCurrency), z.literal("")]).optional(),
}).refine((row) => row.supplier_slug != null || row.supplier != null, {
    message: "Supplier wajib dipilih.",
    path: ["supplier_slug"],
    when: (payload) => typeof payload.value === "object" && payload.value !== null,
});

export const RMFormSchema = RequestRMSchema.extend({
    suppliers: z.array(RMSupplierFormRowSchema).refine(
        (suppliers) => suppliers.filter((supplier) => supplier.is_preferred).length <= 1,
        { message: "Hanya satu supplier yang boleh preferred" },
    ).optional(),
});
export type RMFormValues = z.input<typeof RMFormSchema>;

export function toSupplierMaterialRequest(row: SupplierRowFormValues): RequestSupplierMaterialDTO | null {
    const { currency, ...rest } = row;
    return currency ? { ...rest, currency } : null;
}

// Converts form rows; one issue per row without currency, with the path of that row's currency field.
export function toSupplierRequests(rows: readonly SupplierRowFormValues[], basePath: string): FormConversion<RequestSupplierMaterialDTO[]> {
    const issues: FormIssue[] = [];
    const body: RequestSupplierMaterialDTO[] = [];
    rows.forEach((row, index) => {
        const request = toSupplierMaterialRequest(row);
        if (request) body.push(request);
        else issues.push({ path: `${basePath}.${index}.currency`, message: CURRENCY_REQUIRED_MESSAGE });
    });
    return issues.length > 0 ? { ok: false, issues } : { ok: true, body };
}

export function toRMRequest(values: RMFormValues): FormConversion<RequestRMDTO> {
    const { suppliers, ...rest } = values;
    if (suppliers === undefined) return { ok: true, body: rest };
    const rows = toSupplierRequests(suppliers, "suppliers");
    return rows.ok ? { ok: true, body: { ...rest, suppliers: rows.body } } : rows;
}

// Loads a stored link into the RM form: the row opens with its own currency (BR11).
export function toRMSupplierFormRow(link: ResponseSupplierMaterialDTO): RequestSupplierMaterialDTO {
    return {
        supplier_slug: link.supplier_slug,
        currency: link.currency,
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

// rm-supplier-limit BR5, BR6: an RM that loads with more than 5 links keeps them; it cannot grow.
// `loadedLinkCount` is the number of links the form loaded (0 for a new RM). The server is the authority.
export function supplierRowLimit(loadedLinkCount: number): number {
    return Math.max(MAX_RM_SUPPLIERS, loadedLinkCount);
}

export function supplierLimitText(loadedLinkCount: number): string {
    return loadedLinkCount > MAX_RM_SUPPLIERS
        ? `Bahan baku ini punya ${loadedLinkCount} supplier. Maksimal ${MAX_RM_SUPPLIERS}: hapus supplier untuk menambah yang lain.`
        : `Maksimal ${MAX_RM_SUPPLIERS} supplier per bahan baku.`;
}
