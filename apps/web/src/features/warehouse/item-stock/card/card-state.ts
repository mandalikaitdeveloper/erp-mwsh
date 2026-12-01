import { z } from "zod";
import { withListWindow } from "@erp/shared/lib/boundary";
import { PeriodMonthSchema } from "@erp/shared/lib/period-month";
import {
    ParamItemStockCardSchema,
    QueryItemStockCardSchema,
    type QueryItemStockCardDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { parseSearchFieldByField } from "@/lib/search-params";
import { checkMonthRangeSearch, monthRangeOf, withoutUndefined } from "../stock/stock-state";

// The URL of the Kartu Stok page (FD04, ui.md → List state in the URL): the Warehouse, the condition, the month range,
// and the pager. The fields come from the shared Kartu Stok query, so their rules stay in one place. The route keeps
// the item id as a path param. The two months stay unset in a URL that has no range: the default (the current month)
// comes from `monthRangeOf` at query time, so a saved link does not carry a stale month.
const cardFields = QueryItemStockCardSchema.shape;

export const ItemStockCardSearchSchema = withListWindow(z.object({
    location_slug: cardFields.location_slug,
    stock_condition: cardFields.stock_condition,
    period_month: PeriodMonthSchema.optional(),
    period_month_to: PeriodMonthSchema.optional(),
    page: cardFields.page,
    take: cardFields.take,
})).superRefine(checkMonthRangeSearch);
export type ItemStockCardSearch = z.infer<typeof ItemStockCardSearchSchema>;

// Every known key is set to undefined here, so an invalid raw value never survives a parent route merge (FD04).
const UNSET_CARD_KEYS = Object.fromEntries(Object.keys(ItemStockCardSearchSchema.shape).map((key) => [key, undefined]));

// A Warehouse slug may hold digits only: the router reads a number-like value (`30`) as a number.
const TEXT_KEYS = ["location_slug"] as const;

/** The `validateSearch` of the Kartu Stok routes. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateItemStockCardSearch(raw: Record<string, unknown>): ItemStockCardSearch {
    return { ...UNSET_CARD_KEYS, ...parseSearchFieldByField(ItemStockCardSearchSchema, raw, { textKeys: TEXT_KEYS }) };
}

/**
 * A URL write. An undefined value removes its key. A change returns the page to 1 unless the patch names the page,
 * so a filter, a range, or a take change never leaves the user on a page that no longer exists.
 */
export function applyCardSearchPatch(prev: ItemStockCardSearch, patch: Partial<ItemStockCardSearch>): ItemStockCardSearch {
    return withoutUndefined({ ...prev, page: 1, ...patch });
}

/**
 * The route `$itemId` passes the shared param rule of the API before any read (FA02, FS11). A typed or pasted link with a
 * bad id never reaches the API: the page shows its "Item tidak ditemukan." state without a request.
 */
export function isItemStockCardItemId(itemId: string): boolean {
    return ParamItemStockCardSchema.safeParse({ itemId }).success;
}

/** The Kartu Stok query of the URL. Without a Warehouse the server picks the default one (BR16). Both months are always sent. */
export function toCardQuery(search: ItemStockCardSearch): QueryItemStockCardDTO {
    return withoutUndefined({
        location_slug: search.location_slug,
        stock_condition: search.stock_condition,
        ...monthRangeOf(search),
        page: search.page,
        take: search.take,
    });
}
