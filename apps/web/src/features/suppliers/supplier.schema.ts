import { z } from "zod";
import { SupplierSource } from "@erp/shared";

import {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
    RequestSupplierSchema,
    type RequestSupplierDTO,
    ResponseSupplierSchema,
    type ResponseSupplierDTO,
    QuerySupplierSchema,
} from "@erp/shared/suppliers/supplier.schema";

// DTOs — FE needs output types (z.infer), but shared exports z.input for query
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;

export {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
    RequestSupplierSchema,
    type RequestSupplierDTO,
    ResponseSupplierSchema,
    type ResponseSupplierDTO,
    QuerySupplierSchema,
};

export const SUPPLIER_SOURCE_VALUES = SupplierSource;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;

export const SUPPLIER_EXPORT_COLUMN_KEYS = [
    "slug",
    "code",
    "name",
    "country",
    "phone",
    "currency",
    "source",
    "addresses",
    "updated_by",
    "created_at",
    "updated_at",
] as const;
export type SupplierExportColumnKey = (typeof SUPPLIER_EXPORT_COLUMN_KEYS)[number];

export const SUPPLIER_EXPORT_COLUMN_LABELS: Record<SupplierExportColumnKey, string> = {
    slug: "SLUG",
    code: "CODE",
    name: "NAME",
    country: "COUNTRY",
    phone: "PHONE",
    currency: "CURRENCY",
    source: "SOURCE",
    addresses: "ADDRESS",
    updated_by: "UPDATED BY",
    created_at: "CREATED AT",
    updated_at: "UPDATED AT",
};
