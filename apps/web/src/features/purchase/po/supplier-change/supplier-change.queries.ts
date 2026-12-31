import { queryOptions } from "@tanstack/react-query";
import type { RequestSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import * as supplierChangeService from "./supplier-change.service";

export const SUPPLIER_CHANGE_KEY = "purchase.po.supplier-change";

export const supplierChangeKeys = {
    all: [SUPPLIER_CHANGE_KEY] as const,
    supplierOptions: (slug: string, lineSlugs: readonly string[] | undefined) => [...supplierChangeKeys.all, "supplier-options", slug, lineSlugs ?? null] as const,
    preview: (slug: string, body: RequestSupplierChangePreviewDTO) => [...supplierChangeKeys.all, "preview", slug, body] as const,
};

export const supplierChangeQueries = {
    // The picker of the panel "Ubah Supplier". `lineSlugs` missing = every line of the draft; the request carries one comma list.
    // The links of a supplier change rarely, so the panel keeps the answer while it is open (as the item options of the PO form).
    supplierOptions: (slug: string, lineSlugs: readonly string[] | undefined) =>
        queryOptions({
            queryKey: supplierChangeKeys.supplierOptions(slug, lineSlugs),
            queryFn: () => supplierChangeService.supplierOptions(slug, lineSlugs === undefined ? {} : { line_slugs: lineSlugs.join(",") }),
            staleTime: 30_000,
        }),
    // A read of the whole input (ui.md U9): a changed input is a new key. staleTime 0: an input that was read before is read
    // again, because the draft, the supplier links, and the prices change after any writer.
    preview: (slug: string, body: RequestSupplierChangePreviewDTO) =>
        queryOptions({
            queryKey: supplierChangeKeys.preview(slug, body),
            queryFn: () => supplierChangeService.previewSupplierChange(slug, body),
            staleTime: 0,
        }),
};
