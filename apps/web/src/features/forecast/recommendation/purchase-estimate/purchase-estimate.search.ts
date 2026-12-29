import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import {
    QueryRecommendationPurchaseEstimateSchema,
    type QueryRecommendationPurchaseEstimateDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { parseListSearch } from "@/lib/list-search";

/** The URL search of `/forecast/purchase-estimate` (ui.md → List state in the URL, FD04). */
export type PurchaseEstimateSearch = QueryRecommendationPurchaseEstimateDTO;

const DEFAULT_UNIT = { kind: "RM_GROUP", key: "FFO" } as const;

/**
 * Reads the search with the lenient helper (AB2 client): an invalid value falls back to its default. The defaults are the
 * current month in WIB and the first unit (BR2, AC3). `kind` and `key` fall back together, because a key fits only its kind.
 */
export function parsePurchaseEstimateSearch(search: Record<string, unknown>, now: Date = new Date()): PurchaseEstimateSearch {
    const [year, month] = currentPeriodMonth(now).split("-").map(Number);
    const unitFits = QueryRecommendationPurchaseEstimateSchema.safeParse({ ...DEFAULT_UNIT, ...search, month: 1, year: 2000 }).success;
    const { kind: _kind, key: _key, ...rest } = search;
    return parseListSearch(QueryRecommendationPurchaseEstimateSchema, unitFits ? search : rest, {
        defaults: { ...DEFAULT_UNIT, month, year },
        textKeys: ["key"],
    });
}
