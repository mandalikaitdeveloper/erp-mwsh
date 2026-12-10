import { describe, test, expect } from "bun:test";
import {
    buildForecastItemKeyWhere,
    resettableRmPeriod,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";

describe("resettableRmPeriod", () => {
    test("excludes FINALIZED and only matches periods on/after month,year", () => {
        const where = resettableRmPeriod(6, 2026);
        expect(where.status).toEqual({ not: "FINALIZED" });
        expect(where.OR).toBeDefined();
    });
});

// S3b-2 T11 (L234): replaces "builds an OR clause per (rm_id, month, year) key". The reset reads item keys only (BR3).
describe("buildForecastItemKeyWhere", () => {
    test("builds an OR clause per (item_id, month, year) key", () => {
        const where = buildForecastItemKeyWhere([
            { item_id: "item-1", month: 6, year: 2026 },
        ]);
        expect(where.OR).toEqual([{ item_id: "item-1", month: 6, year: 2026 }]);
    });
});
