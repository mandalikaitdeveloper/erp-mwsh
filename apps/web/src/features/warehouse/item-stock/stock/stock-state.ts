import { z } from "zod";
import { PeriodMonthSchema, currentPeriodMonth, periodMonthDiff } from "@erp/shared/lib/period-month";
import {
    ITEM_STOCK_SUMMARY_MAX_MONTHS,
    ITEM_STOCK_SUMMARY_SORT_KEYS,
    QueryItemStockSchema,
    QueryItemStockSummarySchema,
    type QueryItemStockDTO,
    type QueryItemStockSummaryDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { parseSearchFieldByField } from "@/lib/search-params";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { ItemStockType } from "./stock.service";

export const ITEM_STOCK_TABS = ["daftar", "ringkasan"] as const;
export type ItemStockTab = (typeof ITEM_STOCK_TABS)[number];

// The URL of the screen: the list query of Daftar, the range of Ringkasan, and the tab (FD04).
// The tab is a UI key, so it extends the shared query. An unknown tab falls back to Daftar.
// The Daftar has no month (BR5): the two months are the Ringkasan range only. They stay unset in a URL that has no
// range, so a Daftar URL stays clean. The default (the current month) comes from `monthRangeOf` at query time.
export const ItemStockRouteSearchSchema = QueryItemStockSchema.extend({
    tab: z.enum(ITEM_STOCK_TABS).catch("daftar"),
    period_month: PeriodMonthSchema.optional(),
    period_month_to: PeriodMonthSchema.optional(),
}).superRefine(checkMonthRangeSearch);
export type ItemStockSearch = z.infer<typeof ItemStockRouteSearchSchema>;

type MonthRangeSearch = { period_month?: string | undefined; period_month_to?: string | undefined };

/**
 * The range rule of a URL. It is the rule of the shared Ringkasan query (the Kartu Stok query has the same rule).
 * An issue lands only on a month that the URL holds, so an invalid month drops alone and the other keys stay (FD04).
 * A URL with one month checks that month alone: the missing end or start comes from `monthRangeOf` at query time.
 */
export function checkMonthRangeSearch(query: MonthRangeSearch, ctx: z.RefinementCtx): void {
    const range = QueryItemStockSummarySchema.safeParse({
        period_month: query.period_month ?? query.period_month_to,
        period_month_to: query.period_month_to ?? query.period_month,
    });
    if (range.success) return;
    for (const issue of range.error.issues) {
        const key = issue.path[0];
        if ((key === "period_month" || key === "period_month_to") && query[key] !== undefined) {
            ctx.addIssue({ code: "custom", path: [key], message: issue.message });
        }
    }
}

// The parent route has no validateSearch, so the router merges its raw search into the child result.
// Every known key is set to undefined here, so an invalid raw value never survives (FD04).
const UNSET_ITEM_STOCK_KEYS = Object.fromEntries(Object.keys(ItemStockRouteSearchSchema.shape).map((key) => [key, undefined]));

// Text fields that may hold digits only: the router reads a number-like value (`30`) as a number.
const TEXT_KEYS = ["search", "location_slug"] as const;

/** The `validateSearch` of the item stock routes. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateItemStockSearch(raw: Record<string, unknown>): ItemStockSearch {
    return { ...UNSET_ITEM_STOCK_KEYS, ...parseSearchFieldByField(ItemStockRouteSearchSchema, raw, { textKeys: TEXT_KEYS }) };
}

/** The page title of the item stock screen and the text of its menu entry and of the Kartu Stok back link (BR20). */
export function stockTitleOf(type: ItemStockType): string {
    return type === "fg" ? "Stok Finish Goods" : "Stok Raw Material";
}

/** The object name of a saved adjust in the messages (DS-W03): "Stok FG item diadjust", "Stok FG item tersimpan." */
export function itemStockObjectOf(type: ItemStockType): string {
    return type === "fg" ? "Stok FG item" : "Stok RM item";
}

/** The key of a row's attempt slot: one per type and item. */
export function itemStockRowKeyOf(type: ItemStockType, itemId: string): string {
    return `${type}:${itemId}`;
}

/** The write key of a type. The Adjust action and the Adjust panel need it; the API stays the authority (FS01). */
export function itemStockWriteKeyOf(type: ItemStockType): PermissionKey {
    return type === "fg" ? PERMISSIONS.warehouse.itemStockFgWrite : PERMISSIONS.warehouse.itemStockRmWrite;
}

export function withoutUndefined<T extends object>(value: T): T {
    // Object.fromEntries keeps the value types of the entries; the filter only drops the undefined ones.
    return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** A URL write: an undefined value removes its key, so a cleared filter leaves no key in the URL. */
export function applyStockSearchPatch(prev: ItemStockSearch, patch: Partial<ItemStockSearch>): ItemStockSearch {
    return withoutUndefined({ ...prev, ...patch });
}

/** The reset of the filter dialog: Lokasi and Kondisi are removed and the page returns to 1 (AC63). */
export function stockFilterResetPatch(): Partial<ItemStockSearch> {
    return { location_slug: undefined, stock_condition: undefined, page: 1 };
}

export function countStockFilters(search: ItemStockSearch): number {
    return [search.location_slug, search.stock_condition].filter((value) => value !== undefined).length;
}

/** A click on a sortable header: a new key sorts ascending, the same key flips the order. Sorting goes to the API (FU06). */
export function sortPatchOf<K extends ItemStockSearch["sortBy"]>(
    keys: readonly K[],
    current: Pick<ItemStockSearch, "sortBy" | "sortOrder">,
    key: string,
): Partial<ItemStockSearch> | undefined {
    const sortBy = keys.find((item) => item === key);
    if (!sortBy) return undefined;
    const sortOrder = current.sortBy === sortBy && current.sortOrder === "asc" ? "desc" : "asc";
    return { sortBy, sortOrder, page: 1 };
}

/** The list query of Daftar. The tab and the Ringkasan range are not part of it. */
export function toDaftarQuery(search: ItemStockSearch): QueryItemStockDTO {
    return withoutUndefined({
        search: search.search,
        location_slug: search.location_slug,
        stock_condition: search.stock_condition,
        page: search.page,
        take: search.take,
        sortBy: search.sortBy,
        sortOrder: search.sortOrder,
    });
}

/** The text of a Ringkasan range over the maximum. It has the full stop that the API text lacks (ui.md → Messages). */
const RANGE_LIMIT_MESSAGE = `Rentang bulan maksimal ${ITEM_STOCK_SUMMARY_MAX_MONTHS} bulan.`;

/** The field message of a Ringkasan pick that makes the range longer than the maximum (DS-M02). No text otherwise. */
export function rangeLimitMessageOf(from: string, to: string): string | undefined {
    return periodMonthDiff(from, to) + 1 > ITEM_STOCK_SUMMARY_MAX_MONTHS ? RANGE_LIMIT_MESSAGE : undefined;
}

/** The end month of Ringkasan. An end before the start, or a range over the maximum, falls back to the start (FD04). */
function rangeEndOf(from: string, to: string | undefined): string {
    if (to === undefined) return from;
    const months = periodMonthDiff(from, to) + 1;
    return months < 1 || months > ITEM_STOCK_SUMMARY_MAX_MONTHS ? from : to;
}

/** The whole month range of a URL: the start defaults to the current month, a missing or invalid end falls back to the start. */
export function monthRangeOf(search: MonthRangeSearch): { period_month: string; period_month_to: string } {
    const period_month = search.period_month ?? currentPeriodMonth();
    return { period_month, period_month_to: rangeEndOf(period_month, search.period_month_to) };
}

/** The query of Ringkasan. Its sort also accepts group; the Daftar total quantity sort falls back to SKU. */
export function toRingkasanQuery(search: ItemStockSearch): QueryItemStockSummaryDTO {
    const sortBy: (typeof ITEM_STOCK_SUMMARY_SORT_KEYS)[number] = search.sortBy === "total_qty" ? "sku" : search.sortBy;
    return withoutUndefined({
        search: search.search,
        ...monthRangeOf(search),
        page: search.page,
        take: search.take,
        sortBy,
        sortOrder: search.sortOrder,
    });
}
