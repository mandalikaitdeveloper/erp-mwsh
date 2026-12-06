import { z } from "zod";
import { withListWindow } from "@erp/shared/lib/boundary";
import { PeriodMonthSchema } from "@erp/shared/lib/period-month";
import { ItemStockSalesImportStatusEnumSchema, StockTransferOutletDirectionEnumSchema } from "@erp/shared/enums";
import { StockBusinessDateSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import {
    QueryItemStockOutletCardSchema,
    QueryItemStockOutletSchema,
    type QueryItemStockOutletCardDTO,
    type QueryItemStockOutletDTO,
    type QueryItemStockOutletReportDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { StockTransferListViewEnumSchema, type QueryStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { parseSearchFieldByField } from "@/lib/search-params";
import { checkMonthRangeSearch, monthRangeOf, withoutUndefined } from "../stock/stock-state";

// The screen of FG item stock in outlets keeps its state in the URL (FD04, ui.md → S7f and S7g deltas). The tabs share the keys
// `outlet`, `page`, and `take`; `search` is shared by Daftar and Transfer. `direction` and `status_group` belong to the tab Transfer;
// `sales_date_from`, `sales_date_to`, and `status` belong to the tab Impor Penjualan.
export const OUTLET_ITEM_STOCK_TABS = ["daftar", "transfer", "sales-import"] as const;

// The list query of the shared contract, the tab, and the filters of the other tabs. An unknown tab falls back to Daftar.
// The sales dates stay `YYYY-MM-DD` text in the URL; `toOutletSalesImportQuery` turns them into the dates of the shared query.
export const OutletItemStockRouteSearchSchema = QueryItemStockOutletSchema.extend({
    tab: z.enum(OUTLET_ITEM_STOCK_TABS).catch("daftar"),
    direction: StockTransferOutletDirectionEnumSchema.optional(),
    status_group: StockTransferListViewEnumSchema.optional(),
    sales_date_from: StockBusinessDateSchema.optional(),
    sales_date_to: StockBusinessDateSchema.optional(),
    status: ItemStockSalesImportStatusEnumSchema.optional(),
});
export type OutletItemStockSearch = z.infer<typeof OutletItemStockRouteSearchSchema>;

// The parent route has no validateSearch, so the router merges its raw search into the child result.
// Every known key is set to undefined here, so an invalid raw value never survives (FD04).
const UNSET_KEYS = Object.fromEntries(Object.keys(OutletItemStockRouteSearchSchema.shape).map((key) => [key, undefined]));

// An outlet slug may hold digits only: the router reads a number-like value (`30`) as a number.
const TEXT_KEYS = ["search", "outlet"] as const;

/** The `validateSearch` of the Stok Item Outlet route. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateOutletItemStockSearch(raw: Record<string, unknown>): OutletItemStockSearch {
    return { ...UNSET_KEYS, ...parseSearchFieldByField(OutletItemStockRouteSearchSchema, raw, { textKeys: TEXT_KEYS }) };
}

/** The search of a typed link to the tab Transfer. The list route types its search by the validated output. */
export const OUTLET_TRANSFER_TAB_SEARCH = validateOutletItemStockSearch({ tab: "transfer" });

/** The search of a typed link to the tab Impor Penjualan. */
export const OUTLET_SALES_IMPORT_TAB_SEARCH = validateOutletItemStockSearch({ tab: "sales-import" });

/** A URL write: an undefined value removes its key, so a cleared filter leaves no key in the URL. */
export function applyOutletSearchPatch(prev: OutletItemStockSearch, patch: Partial<OutletItemStockSearch>): OutletItemStockSearch {
    return withoutUndefined({ ...prev, ...patch });
}

/** The list query of Daftar. The tab is not part of it. */
export function toOutletListQuery(search: OutletItemStockSearch): QueryItemStockOutletDTO {
    return withoutUndefined({ search: search.search, outlet: search.outlet, page: search.page, take: search.take });
}

/** The list query of the tab Transfer: the transfers of the outlet screen. The tab is not part of it. `has_outlet_end` is always set: the tab lists no Gudang-to-Gudang transfer. */
export function toOutletTransferQuery(search: OutletItemStockSearch): Partial<QueryStockTransferDTO> {
    return withoutUndefined({
        search: search.search,
        outlet: search.outlet,
        direction: search.direction,
        status_group: search.status_group,
        page: search.page,
        take: search.take,
        has_outlet_end: true,
    });
}

/** A tab change drops the filters of the other tab: a SKU search is not a document number search. */
export function outletTabPatch(tab: OutletItemStockSearch["tab"]): Partial<OutletItemStockSearch> {
    return { tab, search: undefined, outlet: undefined, direction: undefined, status_group: undefined, sales_date_from: undefined, sales_date_to: undefined, status: undefined, page: 1 };
}

/** The filters of the report: the view without a window (BR36). */
export function outletReportFiltersOf(search: OutletItemStockSearch): Omit<QueryItemStockOutletReportDTO, "format"> {
    return withoutUndefined({ search: search.search, outlet: search.outlet });
}

// ─── Kartu Stok of an outlet ─────────────────────────────────────────────
// The fields come from the shared card query, so their rules stay in one place. The outlet is a search key: the API
// needs it, and a link from the Daftar names it. The two months stay unset in a URL that has no range (`monthRangeOf`).
const cardFields = QueryItemStockOutletCardSchema.shape;

export const OutletCardSearchSchema = withListWindow(z.object({
    outlet: cardFields.outlet.optional(),
    stock_condition: cardFields.stock_condition,
    period_month: PeriodMonthSchema.optional(),
    period_month_to: PeriodMonthSchema.optional(),
    page: cardFields.page,
    take: cardFields.take,
})).superRefine(checkMonthRangeSearch);
export type OutletCardSearch = z.infer<typeof OutletCardSearchSchema>;

const UNSET_CARD_KEYS = Object.fromEntries(Object.keys(OutletCardSearchSchema.shape).map((key) => [key, undefined]));

/** The `validateSearch` of the Kartu Stok route. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateOutletCardSearch(raw: Record<string, unknown>): OutletCardSearch {
    return { ...UNSET_CARD_KEYS, ...parseSearchFieldByField(OutletCardSearchSchema, raw, { textKeys: ["outlet"] }) };
}

/** A URL write of the Kartu Stok. A change returns the page to 1 unless the patch names the page. */
export function applyOutletCardSearchPatch(prev: OutletCardSearch, patch: Partial<OutletCardSearch>): OutletCardSearch {
    return withoutUndefined({ ...prev, page: 1, ...patch });
}

/** The card query of the URL. A URL without an outlet gives "": the read hook stays idle for it. Both months are always sent. */
export function toOutletCardQuery(search: OutletCardSearch): QueryItemStockOutletCardDTO {
    return {
        outlet: search.outlet ?? "",
        stock_condition: search.stock_condition,
        ...monthRangeOf(search),
        page: search.page,
        take: search.take,
    };
}
