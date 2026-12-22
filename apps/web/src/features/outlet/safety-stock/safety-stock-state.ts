import { QueryOutletSafetyStockSchema, type QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { currentPeriod, dropInvalidTake } from "../view/view-state";
import { DEFAULT_SAFETY_STOCK_PREFS, type SafetyStockPrefs } from "./safety-stock-preferences";

// One serializer for both the URL and the wire request, so the two can never disagree about list formatting.
export const toSearchStrings = (query: QueryOutletSafetyStockDTO): Record<string, string> => {
    const entries: Array<[string, string | undefined]> = [
        ["month", String(query.month)],
        ["year", String(query.year)],
        ["service_level", String(query.service_level)],
        ["status", query.status.join(",")],
        ["category_slug", query.category_slug?.join(",")],
        ["include_others", String(query.include_others)],
        ["outlet_code", query.outlet_code],
        ["product_code", query.product_code],
        ["search", query.search],
        ["page", String(query.page)],
        ["take", String(query.take)],
        ["sortBy", query.sortBy],
        ["order", query.order],
    ];
    return Object.fromEntries(entries.filter((entry): entry is [string, string] => entry[1] !== undefined));
};

// URL wins over stored preferences field by field; storage only fills what the URL omits.
export const normalizeSafetyStockSearch = (search: Record<string, unknown>, prefs: SafetyStockPrefs, now = new Date()): QueryOutletSafetyStockDTO => {
    const period = currentPeriod(now);
    const fromPrefs: Record<string, string> = {
        service_level: String(prefs.service_level),
        status: prefs.status.join(","),
        include_others: String(prefs.include_others),
        ...(prefs.category_slug ? { category_slug: prefs.category_slug.join(",") } : {}),
    };
    const fromUrl: Record<string, string> = {};
    for (const [key, value] of Object.entries(dropInvalidTake(search))) {
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") fromUrl[key] = String(value);
    }
    return QueryOutletSafetyStockSchema.parse({
        ...fromPrefs,
        ...fromUrl,
        month: fromUrl.month ?? String(period.month),
        year: fromUrl.year ?? String(period.year),
    });
};

// Any filter change returns to page 1. The result is already in URL-string form for navigation.
export const changeSafetyStockQuery = (query: QueryOutletSafetyStockDTO, patch: Partial<QueryOutletSafetyStockDTO>): Record<string, string> =>
    toSearchStrings({ ...query, ...patch, page: patch.page ?? 1 });

export const prefsFromQuery = (query: QueryOutletSafetyStockDTO): SafetyStockPrefs => ({
    service_level: query.service_level,
    status: query.status,
    category_slug: query.category_slug,
    include_others: query.include_others,
});

export const resetSafetyStockQuery = (query: QueryOutletSafetyStockDTO): Record<string, string> =>
    toSearchStrings(normalizeSafetyStockSearch({ month: query.month, year: query.year, take: query.take }, DEFAULT_SAFETY_STOCK_PREFS));
