import { z } from "zod";
import {
    ParamItemStockSalesImportRunSchema,
    QueryItemStockSalesImportLineSchema,
    QueryItemStockSalesImportSchema,
    type QueryItemStockSalesImportDTO,
    type QueryItemStockSalesImportLineDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { parseSearchFieldByField } from "@/lib/search-params";
import type { OutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { withoutUndefined } from "@/features/warehouse/item-stock/stock/stock-state";

// ─── Tab "Impor Penjualan" (the filters live in the search of Stok Item Outlet) ─
/**
 * The list query of the tab Impor Penjualan. The dates of the URL are `YYYY-MM-DD` text; the shared query reads them as dates.
 * A reversed range in a hand-edited URL would fail the shared check, so the range is dropped and the other filters stay.
 */
export function toOutletSalesImportQuery(search: OutletItemStockSearch): QueryItemStockSalesImportDTO {
    const base = withoutUndefined({ outlet: search.outlet, status: search.status, page: search.page, take: search.take });
    const withDates = QueryItemStockSalesImportSchema.safeParse(withoutUndefined({ ...base, sales_date_from: search.sales_date_from, sales_date_to: search.sales_date_to }));
    return withDates.success ? withDates.data : QueryItemStockSalesImportSchema.parse(base);
}

// ─── Wizard (the URL state of `/outlet/item-stock/sales-import/new`) ─────
export type OutletSalesImportSearch = { import_id?: string | undefined };

/** The `validateSearch` of the wizard: the import id of the preview stays in the URL, so a reload reads the preview again (AC174). */
export function validateOutletSalesImportSearch(raw: Record<string, unknown>): OutletSalesImportSearch {
    const parsed = ParamItemStockSalesImportRunSchema.safeParse({ import_id: raw.import_id });
    return { import_id: parsed.success ? parsed.data.import_id : undefined };
}

// ─── Import page, section "Baris" (the URL state of `/outlet/item-stock/sales-import/$slug`) ─
export type OutletSalesLinesSearch = z.infer<typeof QueryItemStockSalesImportLineSchema>;

// A parent route may merge its raw search into the child result: every known key is set to undefined here (FD04).
const UNSET_LINES_KEYS = Object.fromEntries(Object.keys(QueryItemStockSalesImportLineSchema.shape).map((key) => [key, undefined]));

/** The `validateSearch` of the import page. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateOutletSalesLinesSearch(raw: Record<string, unknown>): OutletSalesLinesSearch {
    // An outlet slug may hold digits only: the router reads a number-like value as a number.
    return { ...UNSET_LINES_KEYS, ...parseSearchFieldByField(QueryItemStockSalesImportLineSchema, raw, { textKeys: ["search", "outlet"] }) };
}

/** A URL write of the lines: an undefined value removes its key. */
export function applyOutletSalesLinesPatch(prev: OutletSalesLinesSearch, patch: Partial<OutletSalesLinesSearch>): OutletSalesLinesSearch {
    return withoutUndefined({ ...prev, ...patch });
}

/** The lines query of the URL. */
export function toOutletSalesLinesQuery(search: OutletSalesLinesSearch): QueryItemStockSalesImportLineDTO {
    return withoutUndefined({ search: search.search, outlet: search.outlet, page: search.page, take: search.take });
}
