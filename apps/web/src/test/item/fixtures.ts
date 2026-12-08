import { createElement } from "react";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { vi } from "vitest";
import { ResponseItemSchema, type ResponseItemDTO } from "@erp/shared/item/item.schema";
import { ResponseItemSupplierSchema, type ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import type { PaginatedResponse } from "@erp/shared/types";

export const GOR_ID = "5f3c1a2e-9b7d-4c1e-8a2b-0d9e8f7a6b51";
export const GOR_NAME = "GORGEOUS TUBEROSE 30ML";
export const BTL_ID = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** Builds a row through the shared response schema, so every fake matches the wire shape. */
export function itemRow(overrides: Partial<ResponseItemDTO> = {}): ResponseItemDTO {
  return ResponseItemSchema.parse({
    id: GOR_ID,
    sku: "GOR-30",
    type: "FG",
    name: GOR_NAME,
    category: { id: 1, slug: "parfum", name: "Parfum" },
    unit: "PCS",
    status: "ACTIVE",
    description: null,
    size: 30,
    gender: "WOMEN",
    min_stock: null,
    is_others: false,
    version: 1,
    updated_by: null,
    created_at: "2026-11-01T00:00:00.000Z",
    updated_at: "2026-11-20T03:00:00.000Z",
    deleted_at: null,
    ...overrides,
  });
}

export function pageOf(items: ResponseItemDTO[], total = items.length, page = 1, take = 25): PaginatedResponse<ResponseItemDTO> {
  return { items, total, page, take, query: {} };
}

/** A react-query result with the fields the list reads. */
export function queryStub<T>(data: T | undefined, extra: { isLoading?: boolean; isError?: boolean } = {}) {
  return {
    data,
    isLoading: extra.isLoading ?? false,
    isError: extra.isError ?? false,
    isFetching: false,
    refetch: vi.fn(),
  };
}

/** A mutation result with the fields the screen reads. */
export function mutationStub<Args extends unknown[], R>(mutateAsync: (...args: Args) => Promise<R>) {
  return { mutateAsync, isPending: false };
}

export const CATEGORIES = [
  { id: 1, slug: "parfum", name: "Parfum" },
  { id: 2, slug: "botol", name: "Botol" },
];

/** A stored supplier row of an item, parsed through the shared response schema (BR12). */
export function supplierLink(overrides: Partial<ResponseItemSupplierDTO> = {}): ResponseItemSupplierDTO {
  return ResponseItemSupplierSchema.parse({
    supplier_slug: "pt-kaca-jaya",
    supplier_name: "PT Kaca Jaya",
    supplier_country: "Indonesia",
    supplier_source: "LOCAL",
    supplier_currency: "IDR",
    currency: "IDR",
    unit_price: 85000,
    min_buy: 1000,
    lead_time: 14,
    is_preferred: true,
    ...overrides,
  });
}

/** The readable supplier list of the picker and filter (`useReadableSupplierOptions`). */
export const READABLE_SUPPLIERS = [
  { slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" },
  { slug: "aroma-prima", name: "Aroma Prima", currency: "IDR", country: "Indonesia" },
] as const;

// The conversion field has its own UI tests; older item tests isolate the new queries.
export const itemUnitConversionFieldStub = {
  ItemUnitConversionField: () => createElement("label", null, "Konversi"),
  ItemUnitField: EnhancedCreatableCombobox,
  ItemUnitConversionSummary: () => createElement("span", null, "Tanpa konversi"),
};

/**
 * The forecast settings hooks of the FG Builder (S8). Tests that do not use the step "Forecast" read no group, so they
 * need no query client. A test of the step mocks the module itself.
 */
export const forecastSettingsStub = {
  useGroup: () => ({ data: undefined, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useGroups: () => ({ data: undefined, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
};
