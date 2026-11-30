import { z } from "zod";
import {
    ITEM_STOCK_SUMMARY_SORT_KEYS,
    QueryItemStockSchema,
    QueryItemStockSummarySchema,
    type QueryItemStockDTO,
    type QueryItemStockSummaryDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { ItemStockType } from "../stock.service";

export const ITEM_STOCK_TABS = ["daftar", "ringkasan"] as const;
export type ItemStockTab = (typeof ITEM_STOCK_TABS)[number];

// The URL of the screen: the list query of Daftar, the range of Ringkasan, and the tab (FD04).
// The tab is a UI key, so it extends the shared query. An unknown tab falls back to Daftar.
export const ItemStockRouteSearchSchema = QueryItemStockSchema.extend({
    tab: z.enum(ITEM_STOCK_TABS).catch("daftar"),
    period_month_to: QueryItemStockSummarySchema.shape.period_month_to,
});
export type ItemStockSearch = z.infer<typeof ItemStockRouteSearchSchema>;

// The parent route has no validateSearch, so the router merges its raw search into the child result.
// Every known key is set to undefined here, so an invalid raw value never survives (FD04).
const UNSET_ITEM_STOCK_KEYS = Object.fromEntries(Object.keys(ItemStockRouteSearchSchema.shape).map((key) => [key, undefined]));

// Text fields that may hold digits only: the router reads a number-like value (`30`) as a number.
const TEXT_KEYS = ["search", "location_slug"] as const;

function withTextValues(raw: Record<string, unknown>): Record<string, unknown> {
    const next = { ...raw };
    for (const key of TEXT_KEYS) {
        if (typeof next[key] === "number") next[key] = String(next[key]);
    }
    return next;
}

// A field that fails is removed, so the schema default applies to it and its valid siblings stay (FD04).
function parseFieldByField(raw: Record<string, unknown>): ItemStockSearch {
    const known = Object.keys(ItemStockRouteSearchSchema.shape);
    let candidate = Object.fromEntries(Object.entries(withTextValues(raw)).filter(([key]) => known.includes(key)));
    for (;;) {
        const parsed = ItemStockRouteSearchSchema.safeParse(candidate);
        if (parsed.success) return parsed.data;
        const invalid = parsed.error.issues.flatMap((issue) => {
            const key = issue.path[0];
            return typeof key === "string" && key in candidate ? [key] : [];
        });
        if (invalid.length === 0) return ItemStockRouteSearchSchema.parse({});
        candidate = Object.fromEntries(Object.entries(candidate).filter(([key]) => !invalid.includes(key)));
    }
}

/** The `validateSearch` of the item stock routes. Each field falls back to its default when invalid; unknown keys are dropped. */
export function validateItemStockSearch(raw: Record<string, unknown>): ItemStockSearch {
    return { ...UNSET_ITEM_STOCK_KEYS, ...parseFieldByField(raw) };
}

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

export function stockTitleOf(type: ItemStockType): string {
    return type === "fg" ? "Stok FG Item" : "Stok RM Item";
}

/** The write key of a type. The Adjust action and the Adjust panel need it; the API stays the authority (FS01). */
export function itemStockWriteKeyOf(type: ItemStockType): PermissionKey {
    return type === "fg" ? PERMISSIONS.warehouse.itemStockFgWrite : PERMISSIONS.warehouse.itemStockRmWrite;
}

function withoutUndefined<T extends object>(value: T): T {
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

/** The current month of Asia/Jakarta, as `YYYY-MM`. The server uses the same month (BR7). */
export function currentPeriodMonth(now: Date = new Date()): string {
    const jakarta = new Date(now.getTime() + JAKARTA_OFFSET_MS);
    return `${jakarta.getUTCFullYear()}-${String(jakarta.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthIndexOf(period: string): number {
    const [year, month] = period.split("-").map(Number);
    return year * 12 + (month - 1);
}

function periodOfIndex(index: number): string {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    return `${year}-${String(month).padStart(2, "0")}`;
}

/** Every month from `from` to `to`, both included. A start after the end gives the end month only. */
export function monthsInRange(from: string, to: string): string[] {
    const start = monthIndexOf(from);
    const end = monthIndexOf(to);
    if (end < start) return [to];
    const months: string[] = [];
    for (let index = start; index <= end; index += 1) months.push(periodOfIndex(index));
    return months;
}

/** The column head of one month: `Okt 2026`. */
export function periodMonthLabel(period: string): string {
    const [year, month] = period.split("-").map(Number);
    return `${MONTH_SHORT_ID[month - 1]} ${year}`;
}

/** The list query of Daftar. The tab and the Ringkasan range are not part of it. */
export function toDaftarQuery(search: ItemStockSearch): QueryItemStockDTO {
    return withoutUndefined({
        search: search.search,
        period_month: search.period_month,
        location_slug: search.location_slug,
        stock_condition: search.stock_condition,
        page: search.page,
        take: search.take,
        sortBy: search.sortBy,
        sortOrder: search.sortOrder,
    });
}

/** The query of Ringkasan. Its sort has SKU and name only, so another sort key falls back to SKU. */
export function toRingkasanQuery(search: ItemStockSearch): QueryItemStockSummaryDTO {
    const period_month = search.period_month ?? currentPeriodMonth();
    const sortBy: (typeof ITEM_STOCK_SUMMARY_SORT_KEYS)[number] = search.sortBy === "name" ? "name" : "sku";
    return withoutUndefined({
        search: search.search,
        period_month,
        period_month_to: search.period_month_to ?? period_month,
        page: search.page,
        take: search.take,
        sortBy,
        sortOrder: search.sortOrder,
    });
}
