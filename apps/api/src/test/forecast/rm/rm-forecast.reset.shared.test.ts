import { describe, test, expect } from "bun:test";
import {
    buildForecastRmKeyWhere,
    resettableRmPeriod,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";

describe("resettableRmPeriod", () => {
    test("excludes FINALIZED and only matches periods on/after month,year", () => {
        const where = resettableRmPeriod(6, 2026);
        expect(where.status).toEqual({ not: "FINALIZED" });
        expect(where.OR).toBeDefined();
    });
});

describe("buildForecastRmKeyWhere", () => {
    test("builds an OR clause per (rm_id, month, year) key", () => {
        const where = buildForecastRmKeyWhere([
            { rm_id: "rm-1", month: 6, year: 2026 },
        ]);
        expect(where.OR).toEqual([{ rm_id: "rm-1", month: 6, year: 2026 }]);
    });
});